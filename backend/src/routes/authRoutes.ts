import { Router } from 'express'
import { login, me, requestPasswordChangeOtp, verifyOtpAndPasswordChange } from '../controllers/authController.js'
import { authenticate, requireRole } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rateLimit.js'
import { UserRole } from '../models/enums.js'

const router = Router()

// Backstop rate limits (behind the per-challenge cooldown / attempt caps),
// keyed by the authenticated admin account.
const otpRequestLimit = rateLimit({
  windowMs: 60_000,
  max: 30,
  keyFn: (req) => req.user?.sub || req.ip || 'unknown',
  message: 'Too many requests. Please try again shortly.',
})
const otpVerifyLimit = rateLimit({
  windowMs: 60_000,
  max: 30,
  keyFn: (req) => req.user?.sub || req.ip || 'unknown',
  message: 'Too many requests. Please try again shortly.',
})

router.post('/login', login)
router.get('/me', authenticate, me)

// Two-step, ADMIN-only password change with email OTP verification.
// Neither endpoint can change a password by itself.
router.post(
  '/change-password/request-otp',
  authenticate,
  requireRole(UserRole.ADMIN),
  otpRequestLimit,
  requestPasswordChangeOtp,
)
router.post(
  '/change-password/verify-otp',
  authenticate,
  requireRole(UserRole.ADMIN),
  otpVerifyLimit,
  verifyOtpAndPasswordChange,
)

export default router
