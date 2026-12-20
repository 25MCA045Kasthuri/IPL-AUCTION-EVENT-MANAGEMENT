import { User } from '../models/User.js'
import bcrypt from 'bcryptjs'
import { signToken } from '../utils/token.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { AppError } from '../utils/errors.js'
import { changePasswordSchema } from '../validators/index.js'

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

// ADMIN-only: verify the current password, re-hash the new one with bcrypt,
// and bump tokenVersion so every previously issued token is revoked.
export const changePassword = asyncHandler(async (req, res) => {
  const input = changePasswordSchema.parse(req.body)
  const userId = req.user?.sub
  if (!userId) throw new AppError('Authentication required', 401)

  const user = await User.findById(userId)
  if (!user) throw new AppError('Invalid or expired token', 401)

  const ok = await bcrypt.compare(input.currentPassword, user.passwordHash)
  if (!ok) throw new AppError('Current password is incorrect', 401)

  user.passwordHash = await bcrypt.hash(input.newPassword, 10)
  user.tokenVersion = (user.tokenVersion ?? 0) + 1
  await user.save()

  // Never return password material — just an acknowledgement.
  res.json({ success: true, message: 'Password updated successfully. Please log in again.' })
})
