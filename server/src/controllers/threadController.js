import { z } from 'zod';
import { asyncHandler } from '../utils/errors.js';
import {
  assertThreadAccess,
  createThread,
  deleteThread,
  joinThread,
  leaveThread,
  listChannelThreads,
  updateThread,
} from '../services/threadService.js';
import { createRichMessage, listThreadMessages } from '../services/chatRichService.js';

const uuid = z.string().uuid('Invalid UUID.');
const autoArchiveEnum = z
  .union([z.literal(60), z.literal(1440), z.literal(4320), z.literal(10080)])
  .optional()
  .default(1440);

const createThreadSchema = z.object({
  title: z.string().trim().min(1).max(180),
  parentMessageId: uuid.nullable().optional(),
  isPrivate: z.boolean().optional().default(false),
  autoArchiveMinutes: autoArchiveEnum,
  tags: z.array(z.string().trim().max(40)).max(10).optional().default([]),
  memberIds: z.array(uuid).max(50).optional().default([]),
  initialContent: z.string().trim().max(4000).optional(),
});

const updateThreadSchema = z.object({
  title: z.string().trim().min(1).max(180).optional(),
  isLocked: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  autoArchiveMinutes: z
    .union([z.literal(60), z.literal(1440), z.literal(4320), z.literal(10080)])
    .optional(),
  tags: z.array(z.string().trim().max(40)).max(10).optional(),
});

export const getChannelThreads = asyncHandler(async (req, res) => {
  const channelId = uuid.parse(req.params.channelId);
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const tag = typeof req.query.tag === 'string' ? req.query.tag : '';
  const archived =
    req.query.archived === 'true' || req.query.archived === 'all'
      ? req.query.archived
      : 'false';
  const sort = req.query.sort === 'newest' ? 'newest' : 'active';

  const result = await listChannelThreads(req.user.id, channelId, {
    q,
    tag,
    archived,
    sort,
  });
  res.json(result);
});

export const postCreateThread = asyncHandler(async (req, res) => {
  const channelId = uuid.parse(req.params.channelId);
  const payload = createThreadSchema.parse(req.body);
  const thread = await createThread(req.user.id, channelId, payload);

  let initialMessage = null;
  if (payload.initialContent) {
    const msgOutcome = await createRichMessage(req.user.id, {
      threadId: thread.id,
      content: payload.initialContent,
    });
    initialMessage = msgOutcome.message;
  }

  req.app
    .get('io')
    ?.to(`channel:${channelId}`)
    .emit('thread:created', { thread, initialMessage });

  res.status(201).json({ thread, initialMessage });
});

export const getThread = asyncHandler(async (req, res) => {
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

export const patchThread = asyncHandler(async (req, res) => {
  const threadId = uuid.parse(req.params.threadId);
  const updates = updateThreadSchema.parse(req.body);
  const thread = await updateThread(req.user.id, threadId, updates);
  const io = req.app.get('io');
  io?.to(`thread:${threadId}`).emit('thread:updated', { thread });
  io?.to(`channel:${thread.channelId}`).emit('thread:updated', { thread });
  res.json({ thread });
});

export const removeThread = asyncHandler(async (req, res) => {
  const threadId = uuid.parse(req.params.threadId);
  const result = await deleteThread(req.user.id, threadId);
  const io = req.app.get('io');
  io?.to(`thread:${threadId}`).emit('thread:deleted', result);
  io?.to(`channel:${result.channelId}`).emit('thread:deleted', result);
  res.json(result);
});

export const postJoinThread = asyncHandler(async (req, res) => {
  const threadId = uuid.parse(req.params.threadId);
  const { notificationPref } = z
    .object({
      notificationPref: z
        .enum(['all', 'mentions', 'mute'])
        .optional()
        .default('all'),
    })
    .parse(req.body || {});
  const membership = await joinThread(req.user.id, threadId, notificationPref);
  res.json({ membership });
});

export const deleteLeaveThread = asyncHandler(async (req, res) => {
  const threadId = uuid.parse(req.params.threadId);
  const result = await leaveThread(req.user.id, threadId);
  res.json(result);
});

export const getThreadMeta = asyncHandler(async (req, res) => {
  const threadId = uuid.parse(req.params.threadId);
  const { thread } = await assertThreadAccess(req.user.id, threadId);
  res.json({ thread });
});
