import { Router } from 'express';
import {
  deleteLeaveCircle,
  getCircles,
  postCreateCircle,
  postJoinCircle,
} from '../controllers/circleController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, getCircles);
router.post('/', requireAuth, postCreateCircle);
router.post('/:id/join', requireAuth, postJoinCircle);
router.delete('/:id/leave', requireAuth, deleteLeaveCircle);

export default router;
