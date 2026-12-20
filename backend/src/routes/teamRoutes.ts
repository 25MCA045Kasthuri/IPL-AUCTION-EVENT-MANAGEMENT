import { Router } from 'express'
import { listTeams, teamSummaries, squadValidation, updateTeam } from '../controllers/teamController.js'
import { authenticate, requireRole } from '../middleware/auth.js'
import { UserRole } from '../models/enums.js'

const router = Router()

router.use(authenticate)
router.get('/', listTeams)
router.get('/summaries', teamSummaries)
router.get('/squad-validation', squadValidation)
router.put('/:id', requireRole(UserRole.ADMIN), updateTeam)

export default router
