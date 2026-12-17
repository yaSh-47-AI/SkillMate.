import { z } from 'zod';
import { asyncHandler } from '../utils/errors.js';
import {
  generateLiveKitCallToken,
  getDmCallHistory,
} from '../services/callService.js';

const tokenSchema = z.object({
  dmRoomId: z.string().uuid('Invalid dmRoomId'),
  roomName: z
    .string({ required_error: 'roomName is required' })
    .trim()
    .min(3, 'roomName is required')
    .max(160),
});

const historyParamsSchema = z.object({
  dmRoomId: z.string().uuid('Invalid dmRoomId'),
});

const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(30),
});

export const postCallToken = asyncHandler(async (req, res) => {
  const { dmRoomId, roomName } = tokenSchema.parse(req.body);
  const result = await generateLiveKitCallToken({
    userId: req.user.id,
    dmRoomId,
    roomName,
  });
  res.json(result);
});

export const getCallHistory = asyncHandler(async (req, res) => {
  const { dmRoomId } = historyParamsSchema.parse(req.params);
  const { limit } = historyQuerySchema.parse(req.query);
  const calls = await getDmCallHistory(req.user.id, dmRoomId, limit);
  res.json({ calls });
});
