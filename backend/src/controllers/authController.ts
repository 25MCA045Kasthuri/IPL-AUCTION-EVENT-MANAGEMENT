import { User } from '../models/User.js'
import { OtpChallenge } from '../models/OtpChallenge.js'
import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import { signToken } from '../utils/token.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { AppError } from '../utils/errors.js'
import { requestOtpSchema, verifyOtpChangeSchema } from '../validators/index.js'
import { sendOtpEmail } from '../services/emailService.js'

// OTP policy (per spec): 5-minute expiry, single use, 5 verification
// attempts, 60-second resend cooldown, limited sends per window.
const OTP_TTL_MS = 5 * 60 * 1000
const RESEND_COOLDOWN_MS = 60 * 1000
const MAX_VERIFY_ATTEMPTS = 5
const SEND_WINDOW_MS = 10 * 60 * 1000
const MAX_SENDS_PER_WINDOW = 5

// Cryptographically secure 6-digit code (never a fixed/preset value).
function generateOtp(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0')
}

// k***@gmail.com — never reveals the full address to other sessions.
function maskEmail(email: string): string {
  const at = email.indexOf('@')
  if (at < 1) return '***'
  return `${email[0]}***${email.slice(at)}`
}

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body
  const user = await User.findOne({ email: email.toLowerCase() })
  if (!user) throw new AppError('Invalid email or password', 401)
  const ok = await bcrypt.compare(password, user.passwordHash)
  if (!ok) throw new AppError('Invalid email or password', 401)
  const token = signToken({
    sub: String(user._id),
    email: user.email,
    role: user.role,
    name: user.name,
    tv: user.tokenVersion ?? 0,
  })
  res.json({
    success: true,
    data: {
      token,
      user: { id: String(user._id), name: user.name, email: user.email, role: user.role },
    },
  })
})

export const me = asyncHandler(async (req, res) => {
  res.json({ success: true, data: req.user })
})

// Step 2: verify the current password, then email a fresh 6-digit OTP to the
// admin's registered address. Only a bcrypt hash of the OTP is persisted.
export const requestPasswordChangeOtp = asyncHandler(async (req, res) => {
  const input = requestOtpSchema.parse(req.body)
  const userId = req.user?.sub
  if (!userId) throw new AppError('Authentication required', 401)

  const user = await User.findById(userId)
  if (!user) throw new AppError('Invalid or expired token', 401)

  const ok = await bcrypt.compare(input.currentPassword, user.passwordHash)
  if (!ok) throw new AppError('Current password is incorrect', 401)

  const now = Date.now()

  // One active challenge per admin: enforce resend cooldown and send window.
  let existing = await OtpChallenge.findOne({ userId: user._id })
  if (existing) {
    const sinceLast = now - existing.lastSentAt.getTime()
    if (sinceLast < RESEND_COOLDOWN_MS) {
      const wait = Math.ceil((RESEND_COOLDOWN_MS - sinceLast) / 1000)
      throw new AppError(`Please wait ${wait} seconds before requesting another OTP.`, 429)
    }
    const windowExpired = now - existing.sendWindowStart.getTime() >= SEND_WINDOW_MS
    if (!windowExpired && existing.sendCount >= MAX_SENDS_PER_WINDOW) {
      throw new AppError('Too many OTP requests. Please try again later.', 429)
    }
  }

  const otp = generateOtp()
  const otpHash = await bcrypt.hash(otp, 10)

  if (existing) {
    const windowExpired = now - existing.sendWindowStart.getTime() >= SEND_WINDOW_MS
    const updated = await OtpChallenge.updateOne(
      { userId: user._id },
      {
        $set: {
          otpHash,
          attempts: 0,
          expiresAt: new Date(now + OTP_TTL_MS),
          lastSentAt: new Date(now),
          ...(windowExpired
            ? { sendWindowStart: new Date(now), sendCount: 1 }
            : { sendCount: existing.sendCount + 1 }),
        },
      },
    )
    // The TTL index may have removed the challenge between read and write —
    // fall through to create so we never email an OTP without a stored hash.
    if (updated.matchedCount === 0) existing = null
  }
  if (!existing) {
    try {
      await OtpChallenge.create({
        userId: user._id,
        purpose: 'password-change',
        otpHash,
        attempts: 0,
        expiresAt: new Date(now + OTP_TTL_MS),
        lastSentAt: new Date(now),
        sendWindowStart: new Date(now),
        sendCount: 1,
      })
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        throw new AppError('Too many OTP requests. Please try again later.', 429)
      }
      throw err
    }
  }

  try {
    await sendOtpEmail(user.email, otp)
  } catch (err) {
    // Roll back only this challenge so a failed send never leaves a usable OTP.
    await OtpChallenge.deleteOne({ userId: user._id, otpHash })
    throw err
  }

  res.json({
    success: true,
    message: `OTP sent to ${maskEmail(user.email)}`,
    data: {
      maskedEmail: maskEmail(user.email),
      expiresInMinutes: OTP_TTL_MS / 60000,
      resendCooldownSeconds: RESEND_COOLDOWN_MS / 1000,
    },
  })
})

// Step 3: verify the OTP (bound to this admin's challenge) and only then
// apply the password change, revoke all sessions, and discard the OTP.
export const verifyOtpAndPasswordChange = asyncHandler(async (req, res) => {
  const input = verifyOtpChangeSchema.parse(req.body)
  const userId = req.user?.sub
  if (!userId) throw new AppError('Authentication required', 401)

  const user = await User.findById(userId)
  if (!user) throw new AppError('Invalid or expired token', 401)

  // The challenge belongs to this authenticated account only — another
  // admin's OTP can never authorize this account's password change.
  const challenge = await OtpChallenge.findOne({ userId: user._id, purpose: 'password-change' })
  if (!challenge) {
    throw new AppError('No active OTP request. Please send a new OTP.', 400)
  }
  if (challenge.expiresAt.getTime() <= Date.now()) {
    await OtpChallenge.deleteOne({ _id: challenge._id })
    throw new AppError('OTP expired. Please request a new one.', 400)
  }
  if (challenge.attempts >= MAX_VERIFY_ATTEMPTS) {
    await OtpChallenge.deleteOne({ _id: challenge._id })
    throw new AppError('Too many incorrect attempts. Please request a new OTP.', 429)
  }

  const otpOk = await bcrypt.compare(input.otp, challenge.otpHash)
  if (!otpOk) {
    const attempts = challenge.attempts + 1
    if (attempts >= MAX_VERIFY_ATTEMPTS) {
      // Lock out after the 5th wrong attempt — a new OTP is required.
      await OtpChallenge.deleteOne({ _id: challenge._id })
      throw new AppError('Too many incorrect attempts. Please request a new OTP.', 429)
    }
    await OtpChallenge.updateOne({ _id: challenge._id }, { $set: { attempts } })
    const left = MAX_VERIFY_ATTEMPTS - attempts
    throw new AppError(`Incorrect OTP. ${left} attempt${left === 1 ? '' : 's'} remaining.`, 400)
  }

  // Single use: consume the OTP before applying the change.
  await OtpChallenge.deleteOne({ _id: challenge._id })

  user.passwordHash = await bcrypt.hash(input.newPassword, 10)
  user.tokenVersion = (user.tokenVersion ?? 0) + 1
  await user.save()

  // Never return password or OTP material — just an acknowledgement.
  res.json({ success: true, message: 'Password updated successfully. Please log in again.' })
})
