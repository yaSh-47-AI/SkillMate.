import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { handleChatAttachmentUpload } from '../utils/storage.js';
import {
  deletePinMessage,
  deleteReaction,
  getBookmarks,
  getPoll,
  getReactions,
  getStickers,
  patchMessage,
  postBookmark,
  postCheckReminders,
  postCreatePoll,
  postPinMessage,
  postReaction,
  postUploadAttachments,
  postVotePoll,
  removeBookmark,
  removeMessage,
} from '../controllers/chatRichController.js';

const router = Router();
router.use(requireAuth);

// Uploads (images, videos, PDFs, voice clips)
router.post('/uploads', handleChatAttachmentUpload, postUploadAttachments);

// Message moderation, edit, pins, reactions
router.patch('/messages/:messageId', patchMessage);
router.delete('/messages/:messageId', removeMessage);
router.post('/messages/:messageId/pins', postPinMessage);
router.delete('/messages/:messageId/pins', deletePinMessage);
router.get('/messages/:messageId/reactions', getReactions);
router.post('/messages/:messageId/reactions', postReaction);
router.delete('/messages/:messageId/reactions', deleteReaction);

// Personal Bookmarks & Reminders
router.get('/bookmarks', getBookmarks);
router.post('/bookmarks', postBookmark);
router.post('/bookmarks/check-reminders', postCheckReminders);
router.delete('/bookmarks/:id', removeBookmark);

// Stickers
router.get('/stickers', getStickers);

// Polls
router.post('/polls', postCreatePoll);
router.get('/polls/:pollId', getPoll);
router.post('/polls/:pollId/vote', postVotePoll);

export default router;
