import { z } from 'zod';
import { asyncHandler, AppError } from '../utils/errors.js';
import { storeChatAttachment } from '../utils/storage.js';
import { resolveChannelAccess } from '../middleware/permissions.js';
import { getVoiceRoomParticipants } from '../sockets/voiceState.js';
import {
  addReaction,
  createPollMessage,
  createRichMessage,
  createServerSticker,
  deleteBookmark,
  deleteRichMessage,
  deleteServerSticker,
  editRichMessage,
  getMessageReactions,
  getPollById,
  listBookmarks,
  listChannelMessages,
  listPinnedMessages,
  listStickers,
  listThreadMessages,
  processDueBookmarkReminders,
  removeReaction,
  searchMessages,
  setMessagePinState,
  summarizeChannelMessages,
  upsertBookmark,
  votePoll,
} from '../services/chatRichService.js';

const uuid = z.string().uuid('Invalid UUID.');

const attachmentSchema = z.object({
  url: z.string().trim().min(1),
  name: z.string().trim().min(1).max(200),
  mime_type: z.string().trim().min(1).max(120),
  size_bytes: z.number().int().nonnegative().optional().default(0),
  duration_sec: z.number().nonnegative().optional(),
});

function parseBooleanFlag(val, fallback = false) {
  if (typeof val === 'boolean') return val;
  if (val === 'true' || val === '1') return true;
  if (val === 'false' || val === '0') return false;
  return fallback;
}

async function parseMessagePayload(req) {
  const rawBody = req.body || {};
  const content = typeof rawBody.content === 'string'
    ? rawBody.content
    : typeof rawBody.body === 'string'
    ? rawBody.body
    : '';
  const isTts = parseBooleanFlag(rawBody.isTts ?? rawBody.is_tts, false);
  const suppressEmbeds = parseBooleanFlag(
    rawBody.suppressEmbeds ?? rawBody.suppress_embeds,
    false
  );
  const stickerId = rawBody.stickerId || rawBody.sticker_id
    ? uuid.parse(rawBody.stickerId || rawBody.sticker_id)
    : null;

  let parsedAttachments = [];
  if (rawBody.attachments) {
    const arr =
      typeof rawBody.attachments === 'string'
        ? JSON.parse(rawBody.attachments)
        : rawBody.attachments;
    parsedAttachments = z.array(attachmentSchema).max(5).parse(arr);
  }

  if (Array.isArray(req.files) && req.files.length > 0) {
    const duration = rawBody.durationSec ?? rawBody.duration_sec ?? null;
    for (const file of req.files) {
      const uploaded = await storeChatAttachment(file, req.user.id, duration);
      parsedAttachments.push(uploaded);
    }
  }

  return {
    content,
    isTts,
    suppressEmbeds,
    attachments: parsedAttachments,
    stickerId,
  };
}

// -----------------------------------------------------------------------------
// Uploads
// -----------------------------------------------------------------------------

export const postUploadAttachments = asyncHandler(async (req, res) => {
  if (!Array.isArray(req.files) || req.files.length === 0) {
    throw new AppError('At least one file is required.', 400, 'FILE_REQUIRED');
  }
  const duration = req.body?.durationSec ?? req.body?.duration_sec ?? null;
  const attachments = [];
  for (const file of req.files) {
    attachments.push(await storeChatAttachment(file, req.user.id, duration));
  }
  res.status(201).json({ attachments });
});

// -----------------------------------------------------------------------------
// Channel / Thread / DM Rich Messages
// -----------------------------------------------------------------------------

export const getChannelMessages = asyncHandler(async (req, res) => {
  const channelId = uuid.parse(req.params.channelId);
  const { before, limit } = z
    .object({
      before: z.string().datetime().optional(),
      limit: z.coerce.number().int().min(1).max(100).optional().default(50),
    })
    .parse(req.query);
  const data = await listChannelMessages(req.user.id, channelId, { before, limit });
  res.json(data);
});

export const postChannelMessage = asyncHandler(async (req, res) => {
  const channelId = uuid.parse(req.params.channelId);
  const payload = await parseMessagePayload(req);
  const outcome = await createRichMessage(req.user.id, {
    channelId,
    ...payload,
  });

  const io = req.app.get('io');
  if (io) {
    io.to(`channel:${channelId}`).emit('channel:message:new', {
      message: outcome.message,
    });
    for (const cpMsg of outcome.crossPosted) {
      io.to(`channel:${cpMsg.channelId}`).emit('channel:message:new', {
        message: cpMsg,
      });
    }
  }

  res.status(201).json({
    message: outcome.message,
    crossPostedCount: outcome.crossPosted.length,
  });
});

export const getThreadMessages = asyncHandler(async (req, res) => {
  const threadId = uuid.parse(req.params.threadId);
  const { before, limit } = z
    .object({
      before: z.string().datetime().optional(),
      limit: z.coerce.number().int().min(1).max(100).optional().default(50),
    })
    .parse(req.query);
  const data = await listThreadMessages(req.user.id, threadId, { before, limit });
  res.json(data);
});

export const postThreadMessage = asyncHandler(async (req, res) => {
  const threadId = uuid.parse(req.params.threadId);
  const payload = await parseMessagePayload(req);
  const outcome = await createRichMessage(req.user.id, {
    threadId,
    ...payload,
  });

  req.app.get('io')?.to(`thread:${threadId}`).emit('thread:message:new', {
    message: outcome.message,
  });

  res.status(201).json({ message: outcome.message });
});

export const postConversationRichMessage = asyncHandler(async (req, res) => {
  const conversationId = uuid.parse(req.params.id);
  const payload = await parseMessagePayload(req);
  const outcome = await createRichMessage(req.user.id, {
    conversationId,
    ...payload,
  });

  req.app.get('io')?.to(`conversation:${conversationId}`).emit('message:new', {
    message: outcome.message,
  });

  res.status(201).json({ message: outcome.message });
});

export const patchMessage = asyncHandler(async (req, res) => {
  const messageId = uuid.parse(req.params.messageId);
  const { content, suppressEmbeds } = z
    .object({
      content: z.string().trim().min(1).max(4000).optional(),
      suppressEmbeds: z.boolean().optional(),
    })
    .parse(req.body);
  const { message, roomName } = await editRichMessage(req.user.id, messageId, {
    content,
    suppressEmbeds,
  });
  req.app.get('io')?.to(roomName).emit('message:updated', { message });
  res.json({ message });
});

export const removeMessage = asyncHandler(async (req, res) => {
  const messageId = uuid.parse(req.params.messageId);
  const result = await deleteRichMessage(req.user.id, messageId);
  req.app.get('io')?.to(result.roomName).emit('message:deleted', result);
  res.json(result);
});

// -----------------------------------------------------------------------------
// Pins
// -----------------------------------------------------------------------------

export const getChannelPins = asyncHandler(async (req, res) => {
  const channelId = uuid.parse(req.params.channelId);
  const pins = await listPinnedMessages(req.user.id, { channelId });
  res.json({ pins });
});

export const getThreadPins = asyncHandler(async (req, res) => {
  const threadId = uuid.parse(req.params.threadId);
  const pins = await listPinnedMessages(req.user.id, { threadId });
  res.json({ pins });
});

export const getConversationPins = asyncHandler(async (req, res) => {
  const conversationId = uuid.parse(req.params.id);
  const pins = await listPinnedMessages(req.user.id, { conversationId });
  res.json({ pins });
});

export const postPinMessage = asyncHandler(async (req, res) => {
  const messageId = uuid.parse(req.params.messageId);
  const { message, roomName } = await setMessagePinState(req.user.id, messageId, true);
  req.app.get('io')?.to(roomName).emit('message:pinned', { message });
  res.json({ message });
});

export const deletePinMessage = asyncHandler(async (req, res) => {
  const messageId = uuid.parse(req.params.messageId);
  const { message, roomName } = await setMessagePinState(req.user.id, messageId, false);
  req.app.get('io')?.to(roomName).emit('message:unpinned', { message });
  res.json({ message });
});

// -----------------------------------------------------------------------------
// Reactions & Super Reactions
// -----------------------------------------------------------------------------

export const getReactions = asyncHandler(async (req, res) => {
  const messageId = uuid.parse(req.params.messageId);
  const reactions = await getMessageReactions(req.user.id, messageId);
  res.json({ reactions });
});

export const postReaction = asyncHandler(async (req, res) => {
  const messageId = uuid.parse(req.params.messageId);
  const { emoji, isSuper } = z
    .object({
      emoji: z.string().trim().min(1).max(64),
      isSuper: z.boolean().optional().default(false),
    })
    .parse(req.body);
  const result = await addReaction(req.user.id, messageId, { emoji, isSuper });
  req.app.get('io')?.to(result.roomName).emit('reaction:updated', {
    messageId: result.messageId,
    reactions: result.reactions,
  });
  res.status(201).json({ messageId: result.messageId, reactions: result.reactions });
});

export const deleteReaction = asyncHandler(async (req, res) => {
  const messageId = uuid.parse(req.params.messageId);
  const source = { ...(req.query || {}), ...(req.body || {}) };
  const { emoji, isSuper, targetUserId } = z
    .object({
      emoji: z.string().trim().min(1).max(64),
      isSuper: z
        .union([z.boolean(), z.enum(['true', 'false'])])
        .optional()
        .default(false)
        .transform((v) => v === true || v === 'true'),
      targetUserId: uuid.optional(),
    })
    .parse(source);

  const result = await removeReaction(req.user.id, messageId, {
    emoji,
    isSuper,
    targetUserId,
  });
  req.app.get('io')?.to(result.roomName).emit('reaction:updated', {
    messageId: result.messageId,
    reactions: result.reactions,
  });
  res.json({ messageId: result.messageId, reactions: result.reactions });
});

// -----------------------------------------------------------------------------
// Bookmarks & Reminders
// -----------------------------------------------------------------------------

export const getBookmarks = asyncHandler(async (req, res) => {
  const bookmarks = await listBookmarks(req.user.id);
  res.json({ bookmarks });
});

export const postBookmark = asyncHandler(async (req, res) => {
  const { messageId, reminderAt, note } = z
    .object({
      messageId: uuid,
      reminderAt: z.string().datetime().nullable().optional(),
      note: z.string().trim().max(500).optional().default(''),
    })
    .parse(req.body);
  const bookmark = await upsertBookmark(req.user.id, messageId, {
    reminderAt,
    note,
  });
  res.status(201).json({ bookmark });
});

export const removeBookmark = asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const result = await deleteBookmark(req.user.id, id);
  res.json(result);
});

export const postCheckReminders = asyncHandler(async (req, res) => {
  const due = await processDueBookmarkReminders(req.app.get('io'), req.user.id);
  res.json({ triggered: due });
});

// -----------------------------------------------------------------------------
// Stickers
// -----------------------------------------------------------------------------

export const getStickers = asyncHandler(async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const serverId = req.params.serverId
    ? uuid.parse(req.params.serverId)
    : req.query.serverId
    ? uuid.parse(req.query.serverId)
    : null;
  const stickers = await listStickers(req.user.id, { serverId, q });
  res.json({ stickers });
});

export const postServerSticker = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const { name, keywords, imageUrl } = z
    .object({
      name: z.string().trim().min(1).max(80),
      keywords: z.array(z.string().trim().max(40)).max(20).optional().default([]),
      imageUrl: z.string().trim().min(1).max(2000),
    })
    .parse(req.body);
  const sticker = await createServerSticker(req.user.id, serverId, {
    name,
    keywords,
    imageUrl,
  });
  res.status(201).json({ sticker });
});

export const removeServerSticker = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const stickerId = uuid.parse(req.params.stickerId);
  const result = await deleteServerSticker(req.user.id, serverId, stickerId);
  res.json(result);
});

// -----------------------------------------------------------------------------
// Polls
// -----------------------------------------------------------------------------

export const postCreatePoll = asyncHandler(async (req, res) => {
  const payload = z
    .object({
      channelId: uuid.optional(),
      threadId: uuid.optional(),
      conversationId: uuid.optional(),
      question: z.string().trim().min(1).max(300),
      options: z
        .array(
          z.object({
            emoji: z.string().trim().max(32).nullable().optional(),
            label: z.string().trim().min(1).max(120),
          })
        )
        .min(2, 'Polls require at least 2 options.')
        .max(10, 'Polls support up to 10 options.'),
      allowMultiselect: z.boolean().optional().default(false),
      expiresInHours: z.number().int().min(1).max(168).optional().default(24),
    })
    .parse(req.body);

  const { message, roomName } = await createPollMessage(req.user.id, payload);
  const io = req.app.get('io');
  if (io && roomName) {
    const eventName = roomName.startsWith('channel:')
      ? 'channel:message:new'
      : roomName.startsWith('thread:')
      ? 'thread:message:new'
      : 'message:new';
    io.to(roomName).emit(eventName, { message });
  }

  res.status(201).json({ message, poll: message.poll });
});

export const getPoll = asyncHandler(async (req, res) => {
  const pollId = uuid.parse(req.params.pollId);
  const poll = await getPollById(req.user.id, pollId);
  res.json({ poll });
});

export const postVotePoll = asyncHandler(async (req, res) => {
  const pollId = uuid.parse(req.params.pollId);
  const { optionIds } = z
    .object({
      optionIds: z.array(uuid).max(10).default([]),
    })
    .parse(req.body);

  const outcome = await votePoll(req.user.id, pollId, optionIds);
  req.app.get('io')?.to(outcome.roomName).emit('poll:updated', {
    messageId: outcome.messageId,
    poll: outcome.poll,
  });
  res.json({ poll: outcome.poll });
});

// -----------------------------------------------------------------------------
// Search, Summary & Voice Presence
// -----------------------------------------------------------------------------

const searchQuerySchema = z.object({
  q: z.string().trim().max(200).optional().default(''),
  senderId: uuid.optional(),
  hasFile: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  channelId: uuid.optional(),
  threadId: uuid.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(30),
  offset: z.coerce.number().int().min(0).max(5000).optional().default(0),
});

export const getServerSearch = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const filters = searchQuerySchema.parse(req.query);
  const data = await searchMessages(req.user.id, { serverId, ...filters });
  res.json(data);
});

export const getChannelSearch = asyncHandler(async (req, res) => {
  const channelId = uuid.parse(req.params.channelId);
  const filters = searchQuerySchema.parse(req.query);
  const data = await searchMessages(req.user.id, { ...filters, channelId });
  res.json(data);
});

export const getThreadSearch = asyncHandler(async (req, res) => {
  const threadId = uuid.parse(req.params.threadId);
  const filters = searchQuerySchema.parse(req.query);
  const data = await searchMessages(req.user.id, { ...filters, threadId });
  res.json(data);
});

export const getConversationSearch = asyncHandler(async (req, res) => {
  const conversationId = uuid.parse(req.params.id);
  const filters = searchQuerySchema.parse(req.query);
  const data = await searchMessages(req.user.id, { ...filters, conversationId });
  res.json(data);
});

export const getChannelSummary = asyncHandler(async (req, res) => {
  const channelId = uuid.parse(req.params.channelId);
  const { limit } = z
    .object({
      limit: z.coerce.number().int().min(10).max(100).optional().default(80),
    })
    .parse(req.query);
  const summary = await summarizeChannelMessages(req.user.id, channelId, limit);
  res.json(summary);
});

export const getChannelVoiceState = asyncHandler(async (req, res) => {
  const channelId = uuid.parse(req.params.channelId);
  await resolveChannelAccess(req.user.id, channelId);
  res.json({
    channelId,
    participants: getVoiceRoomParticipants(channelId),
  });
});
