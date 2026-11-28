import { Router } from 'express';
import { listDiscoverPeers } from '../controllers/discoverController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, listDiscoverPeers);

export default router;
