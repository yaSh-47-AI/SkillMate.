import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getCallHistory, postCallToken } from '../controllers/callController.js';

const router = Router();
router.use(requireAuth);

router.post('/token', postCallToken);
router.get('/history/:dmRoomId', getCallHistory);

export default router;
