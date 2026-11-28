import { z } from 'zod';
import { asyncHandler } from '../utils/errors.js';
import {
  createCircle,
  joinCircle,
  leaveCircle,
  listCircles,
} from '../services/circleService.js';

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional().default(''),
  topic: z.string().trim().max(80).optional().default(''),
});

const createCircleSchema = z.object({
  name: z
    .string({ required_error: 'Circle name is required' })
    .trim()
    .min(3, 'Circle name must be at least 3 characters')
    .max(100),
  topic: z
    .string({ required_error: 'Topic is required' })
    .trim()
    .min(2, 'Topic must be at least 2 characters')
    .max(80),
  description: z
    .string({ required_error: 'Description is required' })
    .trim()
    .min(10, 'Please add a short description (min 10 characters)')
    .max(360),
  isPrivate: z.boolean().optional().default(false),
});

const idParamSchema = z.object({
  id: z.string().uuid('Invalid circle ID'),
});

export const getCircles = asyncHandler(async (req, res) => {
  const params = listQuerySchema.parse(req.query);
  const data = await listCircles(req.user.id, params);
  res.json(data);
});

export const postCreateCircle = asyncHandler(async (req, res) => {
  const payload = createCircleSchema.parse(req.body);
  const circle = await createCircle(req.user.id, payload);
  res.status(201).json({ circle });
});

export const postJoinCircle = asyncHandler(async (req, res) => {
  const { id } = idParamSchema.parse(req.params);
  const circle = await joinCircle(req.user.id, id);
  res.json({ circle });
});

export const deleteLeaveCircle = asyncHandler(async (req, res) => {
  const { id } = idParamSchema.parse(req.params);
  const result = await leaveCircle(req.user.id, id);
  res.json(result);
});
