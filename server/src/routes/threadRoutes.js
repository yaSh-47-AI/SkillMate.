import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { handleChatAttachmentUpload } from '../utils/storage.js';
import {
  deleteLeaveThread,
  getThread,
  patchThread,
  postJoinThread,
  removeThread,
} from '../controllers/threadController.js';
import {
  getThreadMessages,
  getThreadPins,
  getThreadSearch,
  postThreadMessage,
} from '../controllers/chatRichController.js';

const router = Router();
router.use(requireAuth);

router.get('/:threadId', getThread);
router.patch('/:threadId', patchThread);
router.delete('/:threadId', removeThread);
router.post('/:threadId/join', postJoinThread);
router.delete('/:threadId/leave', deleteLeaveThread);

router.get('/:threadId/messages', getThreadMessages);
router.post('/:threadId/messages', handleChatAttachmentUpload, postThreadMessage);
router.get('/:threadId/pins', getThreadPins);
router.get('/:threadId/search', getThreadSearch);

export default router;
