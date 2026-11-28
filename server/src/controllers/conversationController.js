import { z } from 'zod';
import { asyncHandler } from '../utils/errors.js';
import {
  createMessage,
  getConversationMessages,
  getOrCreateCircleConversation,
  getOrCreateDmConversation,
  listUserConversations,
  markConversationRead,
} from '../services/messageService.js';

const uuidParam = z.object({
  id: z.string().uuid('Invalid conversation ID'),
});

const messagesQuerySchema = z.object({
  before: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(40),
});

const sendMessageSchema = z.object({
  body: z
    .string({ required_error: 'Message text is required' })
    .trim()
    .min(1, 'Message cannot be empty')
    .max(2000, 'Message must be 2000 characters or fewer'),
});

const createDmSchema = z.object({
  peerId: z.string().uuid('Invalid peer user ID'),
});

const createCircleConvSchema = z.object({
  circleId: z.string().uuid('Invalid circle ID'),
});

export const getConversations = asyncHandler(async (req, res) => {
  const conversations = await listUserConversations(req.user.id);
  res.json({ conversations });
});

export const postOrGetDm = asyncHandler(async (req, res) => {
  const { peerId } = createDmSchema.parse(req.body);
  const conversation = await getOrCreateDmConversation(req.user.id, peerId);
  res.json({ conversation });
});

export const postOrGetCircleConversation = asyncHandler(async (req, res) => {
  const { circleId } = createCircleConvSchema.parse(req.body);
  const conversation = await getOrCreateCircleConversation(req.user.id, circleId);
  res.json({ conversation });
});

export const getMessages = asyncHandler(async (req, res) => {
  const { id } = uuidParam.parse(req.params);
  const { before, limit } = messagesQuerySchema.parse(req.query);
  const result = await getConversationMessages(id, req.user.id, { before, limit });
  res.json(result);
});

export const postMessage = asyncHandler(async (req, res) => {
  const { id } = uuidParam.parse(req.params);
  const { body } = sendMessageSchema.parse(req.body);
  const { message, participantIds } = await createMessage(id, req.user.id, body);

  const io = req.app.get('io');
  if (io) {
    io.to(`conversation:${id}`).emit('message:new', { message });
    for (const pid of participantIds) {
      io.to(`user:${pid}`).emit('inbox:update', {
        conversationId: id,
        message,
      });
    }
  }

  res.status(201).json({ message });
});

export const postMarkRead = asyncHandler(async (req, res) => {
  const { id } = uuidParam.parse(req.params);
  const result = await markConversationRead(id, req.user.id);
  res.json(result);
});
