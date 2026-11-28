import { Router } from 'express';
import {
  createConnectionRequest,
  updateConnectionStatus,
} from '../controllers/discoverController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.post('/request', requireAuth, createConnectionRequest);
router.patch('/:id', requireAuth, updateConnectionStatus);

export default router;
