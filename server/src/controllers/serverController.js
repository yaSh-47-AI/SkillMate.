import { z } from 'zod';
import { asyncHandler } from '../utils/errors.js';
import {
  addMemberToServer,
  assignMemberRole,
  createAutomodRule,
  createChannel,
  createServer,
  createServerRole,
  deleteAutomodRule,
  deleteChannel,
  deleteServer,
  deleteServerRole,
  followAnnouncementChannel,
  getServerDetail,
  joinServer,
  leaveServer,
  listAutomodRules,
  listChannelFollowers,
  listDiscoverableServers,
  listServerChannels,
  listUserServers,
  unfollowAnnouncementChannel,
  updateAutomodRule,
  updateChannel,
  updateServer,
  updateServerRole,
} from '../services/serverService.js';

const uuid = z.string().uuid('Invalid UUID.');

const permissionMapSchema = z
  .object({
    manage_channels: z.boolean().optional(),
    manage_messages: z.boolean().optional(),
    manage_threads: z.boolean().optional(),
    send_messages: z.boolean().optional(),
    pin_messages: z.boolean().optional(),
    create_announcements: z.boolean().optional(),
    automod_bypass: z.boolean().optional(),
  })
  .partial();

const createServerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional().default(''),
  iconUrl: z.string().trim().url().nullable().optional(),
  isDiscoverable: z.boolean().optional().default(false),
});

const updateServerSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  iconUrl: z.string().trim().url().nullable().optional(),
  isDiscoverable: z.boolean().optional(),
});

const roleSchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().trim().max(20).nullable().optional(),
  position: z.number().int().min(0).max(1000).optional().default(1),
  permissions: permissionMapSchema.optional().default({}),
});

const updateRoleSchema = roleSchema.partial();

const assignRoleSchema = z.object({
  roleId: uuid.nullable().optional(),
  roleIds: z.array(uuid).optional(),
  nickname: z.string().trim().max(60).nullable().optional(),
});

const channelSchema = z.object({
  name: z.string().trim().min(1).max(100),
  topic: z.string().trim().max(500).optional().default(''),
  type: z
    .enum(['text', 'voice', 'stage', 'forum', 'announcement'])
    .optional()
    .default('text'),
  permissionOverrides: z.record(z.any()).optional().default({}),
  guidelines: z.string().trim().max(2000).optional().default(''),
  defaultReactionEmoji: z.string().trim().max(32).nullable().optional(),
  forumLayout: z.enum(['list', 'gallery']).optional().default('list'),
  isDiscoverable: z.boolean().optional().default(false),
  position: z.number().int().min(0).max(10000).optional(),
});

const updateChannelSchema = channelSchema.partial();

const automodRuleSchema = z.object({
  name: z.string().trim().min(1).max(100).optional().default('AutoMod Rule'),
  blockedKeywords: z.array(z.string().trim().max(80)).max(200).optional().default([]),
  blockSpamRate: z.number().int().min(0).max(100).optional().default(0),
  action: z.enum(['block', 'flag', 'delete']).optional().default('block'),
  enabled: z.boolean().optional().default(true),
});

const updateAutomodRuleSchema = automodRuleSchema.partial();

export const getDiscoverableServers = asyncHandler(async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const data = await listDiscoverableServers(req.user.id, { q });
  res.json(data);
});

export const getMyServers = asyncHandler(async (req, res) => {
  const servers = await listUserServers(req.user.id);
  res.json({ servers });
});

export const postCreateServer = asyncHandler(async (req, res) => {
  const payload = createServerSchema.parse(req.body);
  const result = await createServer(req.user.id, payload);
  res.status(201).json(result);
});

export const getServer = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const detail = await getServerDetail(req.user.id, serverId);
  res.json(detail);
});

export const patchServer = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const updates = updateServerSchema.parse(req.body);
  const server = await updateServer(req.user.id, serverId, updates);
  res.json({ server });
});

export const removeServer = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const result = await deleteServer(req.user.id, serverId);
  res.json(result);
});

export const postJoinServer = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const detail = await joinServer(req.user.id, serverId);
  res.json(detail);
});

export const deleteLeaveServer = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const result = await leaveServer(req.user.id, serverId);
  res.json(result);
});

export const postAddServerMember = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const { userId } = z.object({ userId: uuid }).parse(req.body);
  const result = await addMemberToServer(req.user.id, serverId, userId);
  res.status(201).json(result);
});

export const patchServerMember = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const targetUserId = uuid.parse(req.params.userId);
  const payload = assignRoleSchema.parse(req.body);
  const member = await assignMemberRole(req.user.id, serverId, targetUserId, payload);
  res.json({ member });
});

export const postCreateRole = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const payload = roleSchema.parse(req.body);
  const role = await createServerRole(req.user.id, serverId, payload);
  res.status(201).json({ role });
});

export const patchRole = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const roleId = uuid.parse(req.params.roleId);
  const updates = updateRoleSchema.parse(req.body);
  const role = await updateServerRole(req.user.id, serverId, roleId, updates);
  res.json({ role });
});

export const removeRole = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const roleId = uuid.parse(req.params.roleId);
  const result = await deleteServerRole(req.user.id, serverId, roleId);
  res.json(result);
});

export const getChannels = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const channels = await listServerChannels(req.user.id, serverId);
  res.json({ channels });
});

export const postCreateChannel = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const payload = channelSchema.parse(req.body);
  const channel = await createChannel(req.user.id, serverId, payload);
  req.app.get('io')?.to(`server:${serverId}`).emit('channel:created', { channel });
  res.status(201).json({ channel });
});

export const patchChannel = asyncHandler(async (req, res) => {
  const channelId = uuid.parse(req.params.channelId);
  const updates = updateChannelSchema.parse(req.body);
  const channel = await updateChannel(req.user.id, channelId, updates);
  req.app.get('io')?.to(`server:${channel.serverId}`).emit('channel:updated', { channel });
  res.json({ channel });
});

export const removeChannel = asyncHandler(async (req, res) => {
  const channelId = uuid.parse(req.params.channelId);
  const result = await deleteChannel(req.user.id, channelId);
  req.app.get('io')?.to(`channel:${channelId}`).emit('channel:deleted', result);
  res.json(result);
});

export const postFollowChannel = asyncHandler(async (req, res) => {
  const sourceChannelId = uuid.parse(req.params.channelId);
  const { targetChannelId } = z.object({ targetChannelId: uuid }).parse(req.body);
  const follower = await followAnnouncementChannel(
    req.user.id,
    sourceChannelId,
    targetChannelId
  );
  res.status(201).json({ follower });
});

export const deleteFollowChannel = asyncHandler(async (req, res) => {
  const sourceChannelId = uuid.parse(req.params.channelId);
  const rawTarget = req.body?.targetChannelId || req.query.targetChannelId;
  const targetChannelId = uuid.parse(rawTarget);
  const result = await unfollowAnnouncementChannel(
    req.user.id,
    sourceChannelId,
    targetChannelId
  );
  res.json(result);
});

export const getChannelFollowers = asyncHandler(async (req, res) => {
  const channelId = uuid.parse(req.params.channelId);
  const followers = await listChannelFollowers(req.user.id, channelId);
  res.json({ followers });
});

export const getAutomodRules = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const rules = await listAutomodRules(req.user.id, serverId);
  res.json({ rules });
});

export const postAutomodRule = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const payload = automodRuleSchema.parse(req.body);
  const rule = await createAutomodRule(req.user.id, serverId, payload);
  res.status(201).json({ rule });
});

export const patchAutomodRule = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const ruleId = uuid.parse(req.params.ruleId);
  const updates = updateAutomodRuleSchema.parse(req.body);
  const rule = await updateAutomodRule(req.user.id, serverId, ruleId, updates);
  res.json({ rule });
});

export const removeAutomodRule = asyncHandler(async (req, res) => {
  const serverId = uuid.parse(req.params.serverId);
  const ruleId = uuid.parse(req.params.ruleId);
  const result = await deleteAutomodRule(req.user.id, serverId, ruleId);
  res.json(result);
});
