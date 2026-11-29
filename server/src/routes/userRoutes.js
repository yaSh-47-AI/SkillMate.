import { Router } from 'express';
import {
  completeOnboarding,
  getMyProfile,
  getPublicProfile,
  patchMyProfile,
  toggleFollow,
} from '../controllers/userController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/me', requireAuth, getMyProfile);
router.patch('/me', requireAuth, patchMyProfile);
router.post('/onboarding', requireAuth, completeOnboarding);
router.post('/:id/follow', requireAuth, toggleFollow);
router.get('/:username', requireAuth, getPublicProfile);

export default router;
