import { Router } from 'express'
import { login, me, changePassword } from '../controllers/authController.js'
import { authenticate, requireRole } from '../middleware/auth.js'
import { UserRole } from '../models/enums.js'

const router = Router()

router.post('/login', login)
router.get('/me', authenticate, me)
router.post('/change-password', authenticate, requireRole(UserRole.ADMIN), changePassword)

export default router
