import { Router } from 'express';
import { listDiscoverPeers } from '../controllers/discoverController.js';
import { getDiscoverableServers } from '../controllers/serverController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, listDiscoverPeers);
router.get('/servers', requireAuth, getDiscoverableServers);

export default router;
