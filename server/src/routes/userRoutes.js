import { Router } from 'express';
import {
  completeOnboarding,
  getMyProfile,
  patchMyProfile,
} from '../controllers/userController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/me', requireAuth, getMyProfile);
router.patch('/me', requireAuth, patchMyProfile);
router.post('/onboarding', requireAuth, completeOnboarding);

export default router;
