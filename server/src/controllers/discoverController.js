import { z } from 'zod';
import { asyncHandler } from '../utils/errors.js';
import {
  getDiscoverFeed,
  requestConnection,
  respondToConnection,
} from '../services/discoverService.js';

const discoverQuerySchema = z.object({
  q: z.string().trim().max(120).optional().default(''),
  filter: z.enum(['top', 'online', 'swaps', 'nearby']).optional().default('top'),
  skill: z.string().trim().max(90).optional().default(''),
});

const requestConnectionSchema = z.object({
  recipientId: z.string().uuid('Invalid peer user ID'),
  introNote: z.string().trim().max(240).optional().default(''),
});

const respondConnectionSchema = z.object({
  action: z.enum(['accept', 'decline', 'cancel']),
});

export const listDiscoverPeers = asyncHandler(async (req, res) => {
  const params = discoverQuerySchema.parse(req.query);
  const data = await getDiscoverFeed(req.user.id, params);
  res.json(data);
});

export const createConnectionRequest = asyncHandler(async (req, res) => {
  const { recipientId, introNote } = requestConnectionSchema.parse(req.body);
  const result = await requestConnection(req.user.id, recipientId, introNote);
  res.status(result.connectionState === 'sent' ? 201 : 200).json(result);
});

export const updateConnectionStatus = asyncHandler(async (req, res) => {
  const { id } = z.object({ id: z.string().uuid('Invalid connection ID') }).parse(req.params);
  const { action } = respondConnectionSchema.parse(req.body);
  const result = await respondToConnection(id, req.user.id, action);
  res.json(result);
});
