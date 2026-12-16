import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { handleChatAttachmentUpload } from '../utils/storage.js';
import {
  deleteFollowChannel,
  getChannelFollowers,
  patchChannel,
  postFollowChannel,
  removeChannel,
} from '../controllers/serverController.js';
import {
  getChannelThreads,
  postCreateThread,
} from '../controllers/threadController.js';
import {
  getChannelMessages,
  getChannelPins,
  getChannelSearch,
  getChannelSummary,
  getChannelVoiceState,
  postChannelMessage,
} from '../controllers/chatRichController.js';

const router = Router();
router.use(requireAuth);

router.patch('/:channelId', patchChannel);
router.delete('/:channelId', removeChannel);

router.post('/:channelId/follow', postFollowChannel);
router.delete('/:channelId/follow', deleteFollowChannel);
router.get('/:channelId/followers', getChannelFollowers);

router.get('/:channelId/messages', getChannelMessages);
router.post('/:channelId/messages', handleChatAttachmentUpload, postChannelMessage);
router.get('/:channelId/pins', getChannelPins);
router.get('/:channelId/search', getChannelSearch);
router.get('/:channelId/summary', getChannelSummary);
router.get('/:channelId/voice-state', getChannelVoiceState);

router.get('/:channelId/threads', getChannelThreads);
router.post('/:channelId/threads', postCreateThread);

export default router;
