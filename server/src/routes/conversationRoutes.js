import { Router } from 'express';
import {
  getConversations,
  getMessages,
  postMarkRead,
  postMessage,
  postOrGetCircleConversation,
  postOrGetDm,
} from '../controllers/conversationController.js';
import {
  getConversationPins,
  getConversationSearch,
  postConversationRichMessage,
} from '../controllers/chatRichController.js';
import { handleChatAttachmentUpload } from '../utils/storage.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, getConversations);
router.post('/dm', requireAuth, postOrGetDm);
router.post('/circle', requireAuth, postOrGetCircleConversation);
router.get('/:id/messages', requireAuth, getMessages);
router.post('/:id/messages', requireAuth, postMessage);
router.post('/:id/rich-messages', requireAuth, handleChatAttachmentUpload, postConversationRichMessage);
router.get('/:id/pins', requireAuth, getConversationPins);
router.get('/:id/search', requireAuth, getConversationSearch);
router.post('/:id/read', requireAuth, postMarkRead);

export default router;
