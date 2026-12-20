import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import request from 'supertest'
import { connect, disconnect, cleanDB, buildApp, createUser } from './helpers.js'
import { UserRole } from '../src/models/enums.js'
import { OtpChallenge } from '../src/models/OtpChallenge.js'
import { AppError } from '../src/utils/errors.js'

// Email delivery is mocked: tests capture the OTP the same way an inbox
// would, without any real SMTP traffic.
vi.mock('../src/services/emailService.js', () => ({
  sendOtpEmail: vi.fn(async () => {}),
}))
import { sendOtpEmail } from '../src/services/emailService.js'
const mockedSend = vi.mocked(sendOtpEmail)

let app: ReturnType<typeof buildApp>

const ADMIN_EMAIL = 'admin@test.com'
const ADMIN_PASS = 'OldPass1!'
const NEW_PASS = 'NewPass1!'

beforeAll(async () => {
  await connect()
  app = buildApp()
})

afterAll(async () => {
  await disconnect()
})

beforeEach(async () => {
  await cleanDB()
  mockedSend.mockReset()
  mockedSend.mockResolvedValue(undefined)
})

afterEach(async () => {
  await cleanDB()
})

async function adminLogin(password: string) {
  return request(app).post('/api/auth/login').send({ email: ADMIN_EMAIL, password })
}

async function makeAdminWithToken() {
  await createUser(UserRole.ADMIN, ADMIN_EMAIL, ADMIN_PASS)
  const login = await adminLogin(ADMIN_PASS)
  expect(login.status).toBe(200)
  return login.body.data.token as string
}

function lastOtp(): string {
  const calls = mockedSend.mock.calls
  expect(calls.length).toBeGreaterThan(0)
  return calls[calls.length - 1][1]
}

function wrongOtpFor(otp: string): string {
  return otp === '999999' ? '000000' : '999999'
}

async function requestOtp(token: string, currentPassword = ADMIN_PASS) {
  return request(app)
    .post('/api/auth/change-password/request-otp')
    .set('Authorization', `Bearer ${token}`)
    .send({ currentPassword })
}

async function verifyOtp(
  token: string,
  body: { otp: string; newPassword?: string; confirmPassword?: string },
) {
  return request(app)
    .post('/api/auth/change-password/verify-otp')
    .set('Authorization', `Bearer ${token}`)
    .send({
      otp: body.otp,
      newPassword: body.newPassword ?? NEW_PASS,
      confirmPassword: body.confirmPassword ?? NEW_PASS,
    })
}

describe('Admin password change with email OTP', () => {
  it('1. succeeds with correct current password and correct OTP, then requires a fresh login', async () => {
    const token = await makeAdminWithToken()

    // Step 2: OTP request
    const otpRes = await requestOtp(token)
    expect(otpRes.status).toBe(200)
    expect(otpRes.body.data.maskedEmail).toBe('a***@test.com')
    expect(JSON.stringify(otpRes.body)).not.toContain('admin@')

    const otp = lastOtp()
    expect(otp).toMatch(/^\d{6}$/)
    // OTP never exposed through the API response
    expect(JSON.stringify(otpRes.body)).not.toContain(otp)

    // Only a secure hash of the OTP is stored — never the plain value.
    const challenge = await OtpChallenge.findOne({})
    expect(challenge).toBeTruthy()
    expect(challenge!.otpHash).not.toBe(otp)
    expect(challenge!.otpHash).toMatch(/^\$2[aby]\$/)

    // Step 3: verify OTP and change the password
    const changeRes = await verifyOtp(token, { otp })
    expect(changeRes.status).toBe(200)
    expect(JSON.stringify(changeRes.body)).not.toContain(otp)
    expect(JSON.stringify(changeRes.body)).not.toMatch(/passwordHash|\$2[aby]\$/)

    // Old password no longer works; new password does.
    expect((await adminLogin(ADMIN_PASS)).status).toBe(401)
    const fresh = await adminLogin(NEW_PASS)
    expect(fresh.status).toBe(200)
    expect(fresh.body.data.user.role).toBe('ADMIN')

    // Old session revoked; fresh session works.
    expect((await request(app).get('/api/players').set('Authorization', `Bearer ${token}`)).status).toBe(401)
    expect(
      (await request(app).get('/api/players').set('Authorization', `Bearer ${fresh.body.data.token}`)).status,
    ).toBe(200)

    // OTP consumed and invalidated after the password change.
    expect(await OtpChallenge.findOne({})).toBeNull()
  })

  it('2. rejects an incorrect current password and sends no OTP', async () => {
    const token = await makeAdminWithToken()

    const res = await requestOtp(token, 'WrongPass!')
    expect(res.status).toBe(401)
    expect(res.body.message).toBe('Current password is incorrect')
    expect(mockedSend).not.toHaveBeenCalled()
    expect(await OtpChallenge.findOne({})).toBeNull()

    // Password untouched.
    expect((await adminLogin(ADMIN_PASS)).status).toBe(200)
  })

  it('3. rejects an incorrect OTP and keeps the password unchanged', async () => {
    const token = await makeAdminWithToken()
    await requestOtp(token)
    const otp = lastOtp()

    const res = await verifyOtp(token, { otp: wrongOtpFor(otp) })
    expect(res.status).toBe(400)
    expect(res.body.message).toContain('Incorrect OTP')
    expect(res.body.message).toContain('remaining')

    // Password unchanged and challenge still active with one attempt used.
    expect((await adminLogin(ADMIN_PASS)).status).toBe(200)
    const challenge = await OtpChallenge.findOne({})
    expect(challenge!.attempts).toBe(1)
  })

  it('4. rejects an expired OTP', async () => {
    const token = await makeAdminWithToken()
    await requestOtp(token)
    const otp = lastOtp()

    await OtpChallenge.updateOne({}, { $set: { expiresAt: new Date(Date.now() - 1000) } })

    const res = await verifyOtp(token, { otp })
    expect(res.status).toBe(400)
    expect(res.body.message).toContain('expired')
    expect(await OtpChallenge.findOne({})).toBeNull()

    // Password unchanged.
    expect((await adminLogin(ADMIN_PASS)).status).toBe(200)
  })

  it('5. a consumed OTP cannot be reused', async () => {
    const token = await makeAdminWithToken()
    await requestOtp(token)
    const otp = lastOtp()

    expect((await verifyOtp(token, { otp })).status).toBe(200)

    // Log in with the new password and try to reuse the same OTP.
    const fresh = await adminLogin(NEW_PASS)
    const reuse = await verifyOtp(fresh.body.data.token, { otp })
    expect(reuse.status).toBe(400)
    expect(reuse.body.message).toContain('No active OTP')

    // Password remains the one set by the first (valid) verification.
    expect((await adminLogin(NEW_PASS)).status).toBe(200)
    expect(await OtpChallenge.findOne({})).toBeNull()
  })

  it('6. locks out after 5 incorrect OTP attempts', async () => {
    const token = await makeAdminWithToken()
    await requestOtp(token)
    const otp = lastOtp()

    // Attempts 1-4: rejected with remaining-attempt feedback.
    for (let i = 4; i >= 1; i--) {
      const res = await verifyOtp(token, { otp: wrongOtpFor(otp) })
      expect(res.status).toBe(400)
      expect(res.body.message).toContain(`${i} attempt${i === 1 ? '' : 's'} remaining`)
    }

    // Attempt 5: challenge is destroyed.
    const fifth = await verifyOtp(token, { otp: wrongOtpFor(otp) })
    expect(fifth.status).toBe(429)
    expect(fifth.body.message).toContain('Too many incorrect attempts')
    expect(await OtpChallenge.findOne({})).toBeNull()

    // Even the correct OTP is rejected until a new one is requested.
    const afterLockout = await verifyOtp(token, { otp })
    expect(afterLockout.status).toBe(400)
    expect(afterLockout.body.message).toContain('No active OTP')
    expect((await adminLogin(ADMIN_PASS)).status).toBe(200)

    // A fresh OTP works again (previous challenge was deleted, so no cooldown).
    const resend = await requestOtp(token)
    expect(resend.status).toBe(200)
    const freshOtp = lastOtp()
    expect(freshOtp).not.toBe(otp)
    expect((await verifyOtp(token, { otp: freshOtp })).status).toBe(200)
    expect((await adminLogin(NEW_PASS)).status).toBe(200)
  })

  it('7. enforces a 60-second resend cooldown and replaces the previous OTP', async () => {
    const token = await makeAdminWithToken()
    expect((await requestOtp(token)).status).toBe(200)
    const otp1 = lastOtp()

    // Immediate resend is blocked.
    const tooSoon = await requestOtp(token)
    expect(tooSoon.status).toBe(429)
    expect(tooSoon.body.message).toContain('wait')
    expect(mockedSend).toHaveBeenCalledTimes(1)

    // Only one challenge exists at a time (no simultaneous challenges).
    expect(await OtpChallenge.countDocuments({})).toBe(1)

    // After the cooldown the resend succeeds with a different OTP.
    await OtpChallenge.updateOne({}, { $set: { lastSentAt: new Date(Date.now() - 61_000) } })
    expect((await requestOtp(token)).status).toBe(200)
    const otp2 = lastOtp()
    expect(otp2).toMatch(/^\d{6}$/)
    expect(otp2).not.toBe(otp1)

    // The replaced OTP no longer verifies; the new one does.
    expect((await verifyOtp(token, { otp: otp1 })).status).toBe(400)
    expect((await verifyOtp(token, { otp: otp2 })).status).toBe(200)
  })

  it('8. shows a clear error and stores no OTP when email delivery fails', async () => {
    const token = await makeAdminWithToken()
    mockedSend.mockRejectedValueOnce(
      new AppError('Could not send OTP email. Please try again later.', 502),
    )

    const res = await requestOtp(token)
    expect(res.status).toBe(502)
    expect(res.body.success).toBe(false)
    expect(res.body.message).toContain('Could not send OTP email')

    // Challenge rolled back — nothing usable was stored, nothing can be verified.
    expect(await OtpChallenge.findOne({})).toBeNull()
    const verify = await verifyOtp(token, { otp: '123456' })
    expect(verify.status).toBe(400)
    expect(verify.body.message).toContain('No active OTP')
    expect((await adminLogin(ADMIN_PASS)).status).toBe(200)
  })

  it('limits repeated OTP requests inside the send window', async () => {
    const token = await makeAdminWithToken()
    expect((await requestOtp(token)).status).toBe(200)

    // Past the cooldown but at the window cap.
    await OtpChallenge.updateOne(
      {},
      { $set: { lastSentAt: new Date(Date.now() - 61_000), sendCount: 5 } },
    )
    const res = await requestOtp(token)
    expect(res.status).toBe(429)
    expect(res.body.message).toContain('Too many OTP requests')
    expect(mockedSend).toHaveBeenCalledTimes(1)
  })

  it('does not let a conductor use either endpoint and never touches conductor auth', async () => {
    await createUser(UserRole.ADMIN, ADMIN_EMAIL, ADMIN_PASS)
    await createUser(UserRole.CONDUCTOR, 'cond@test.com', 'CondPass1!')
    const condLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cond@test.com', password: 'CondPass1!' })
    const condToken = condLogin.body.data.token as string

    const otpReq = await requestOtp(condToken)
    expect(otpReq.status).toBe(403)
    const otpVerify = await verifyOtp(condToken, { otp: '123456' })
    expect(otpVerify.status).toBe(403)
    expect(mockedSend).not.toHaveBeenCalled()

    // Conductor password untouched.
    const again = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cond@test.com', password: 'CondPass1!' })
    expect(again.status).toBe(200)
  })

  it('requires authentication on both endpoints and removed the old unprotected-style route', async () => {
    expect((await request(app).post('/api/auth/change-password/request-otp').send({ currentPassword: 'x' })).status).toBe(401)
    expect(
      (await request(app).post('/api/auth/change-password/verify-otp').send({ otp: '123456', newPassword: 'a', confirmPassword: 'a' })).status,
    ).toBe(401)
    // The old single-step endpoint no longer exists.
    expect(
      (await request(app).post('/api/auth/change-password').send({ currentPassword: 'x', newPassword: 'y', confirmPassword: 'y' })).status,
    ).toBe(404)
  })

  it('validates OTP format and password confirmation', async () => {
    const token = await makeAdminWithToken()
    await requestOtp(token)

    const badFormat = await verifyOtp(token, { otp: '12345' })
    expect(badFormat.status).toBe(400)

    const mismatch = await verifyOtp(token, { otp: lastOtp(), confirmPassword: 'Different1!' })
    expect(mismatch.status).toBe(400)
    expect(mismatch.body.message).toBe('Validation failed')

    // Neither attempt consumed the OTP — the correct code still works.
    expect((await verifyOtp(token, { otp: lastOtp() })).status).toBe(200)
  })
})
