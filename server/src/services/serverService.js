import { query, withTransaction } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import {
  DEFAULT_PERMISSIONS,
  assertPermission,
  resolveChannelAccess,
  resolveServerMembership,
} from '../middleware/permissions.js';

function formatServerRow(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    iconUrl: row.icon_url ?? null,
    ownerId: row.owner_id,
    isDiscoverable: Boolean(row.is_discoverable),
    memberCount: row.member_count != null ? Number(row.member_count) : undefined,
    channelCount: row.channel_count != null ? Number(row.channel_count) : undefined,
    createdAt: row.created_at,
  };
}

function formatChannelRow(row) {
  return {
    id: row.id,
    serverId: row.server_id,
    name: row.name,
    topic: row.topic ?? '',
    type: row.type,
    permissionOverrides: row.permission_overrides ?? {},
    guidelines: row.guidelines ?? '',
    defaultReactionEmoji: row.default_reaction_emoji ?? null,
    forumLayout: row.forum_layout ?? 'list',
    isDiscoverable: Boolean(row.is_discoverable),
    position: Number(row.position ?? 0),
    createdAt: row.created_at,
  };
}

export async function listUserServers(userId) {
  const res = await query(
    `SELECT s.id, s.name, s.description, s.icon_url, s.owner_id, s.is_discoverable, s.created_at,
            (SELECT COUNT(*)::int FROM server_members sm2 WHERE sm2.server_id = s.id) AS member_count,
            (SELECT COUNT(*)::int FROM channels ch WHERE ch.server_id = s.id) AS channel_count
     FROM servers s
     WHERE s.owner_id = $1
        OR EXISTS (
          SELECT 1 FROM server_members sm WHERE sm.server_id = s.id AND sm.user_id = $1
        )
     ORDER BY s.created_at ASC`,
    [userId]
  );
  return res.rows.map(formatServerRow);
}

export async function getUserServerIds(userId) {
  const res = await query(
    `SELECT s.id
     FROM servers s
     WHERE s.owner_id = $1
        OR EXISTS (
          SELECT 1 FROM server_members sm WHERE sm.server_id = s.id AND sm.user_id = $1
        )`,
    [userId]
  );
  return res.rows.map((r) => r.id);
}

export async function createServer(
  userId,
  { name, description = '', iconUrl = null, isDiscoverable = false }
) {
  return withTransaction(async (client) => {
    const serverRes = await client.query(
      `INSERT INTO servers (name, description, icon_url, owner_id, is_discoverable)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, description, icon_url, owner_id, is_discoverable, created_at`,
      [name.trim(), description.trim(), iconUrl, userId, Boolean(isDiscoverable)]
    );
    const server = serverRes.rows[0];

    const everyoneRoleRes = await client.query(
      `INSERT INTO server_roles (server_id, name, position, is_default, permissions)
       VALUES ($1, '@everyone', 0, TRUE, $2::jsonb)
       RETURNING id`,
      [server.id, JSON.stringify(DEFAULT_PERMISSIONS)]
    );

    const modPerms = {
      ...DEFAULT_PERMISSIONS,
      manage_messages: true,
      manage_threads: true,
      pin_messages: true,
      create_announcements: true,
      automod_bypass: true,
    };
    const modRoleRes = await client.query(
      `INSERT INTO server_roles (server_id, name, color, position, is_default, permissions)
       VALUES ($1, 'Moderator', '#6366F1', 10, FALSE, $2::jsonb)
       RETURNING id`,
      [server.id, JSON.stringify(modPerms)]
    );

    await client.query(
      `INSERT INTO server_members (server_id, user_id, role_id, role_ids)
       VALUES ($1, $2, $3, $4::uuid[])
       ON CONFLICT (server_id, user_id) DO NOTHING`,
      [
        server.id,
        userId,
        modRoleRes.rows[0].id,
        [everyoneRoleRes.rows[0].id, modRoleRes.rows[0].id],
      ]
    );

    const generalRes = await client.query(
      `INSERT INTO channels (server_id, name, topic, type, is_discoverable, position)
       VALUES ($1, 'general', 'General discussion', 'text', $2, 0)
       RETURNING id, server_id, name, topic, type, permission_overrides, guidelines,
                 default_reaction_emoji, forum_layout, is_discoverable, position, created_at`,
      [server.id, Boolean(isDiscoverable)]
    );

    return {
      server: formatServerRow({ ...server, member_count: 1, channel_count: 1 }),
      defaultChannel: formatChannelRow(generalRes.rows[0]),
    };
  });
}

export async function getServerDetail(userId, serverId) {
  const access = await resolveServerMembership(userId, serverId);
  if (!access.isMember && !access.server.is_discoverable) {
    throw new AppError('You are not a member of this server.', 403, 'NOT_SERVER_MEMBER');
  }

  const channelQuery = access.isMember
    ? `SELECT id, server_id, name, topic, type, permission_overrides, guidelines,
              default_reaction_emoji, forum_layout, is_discoverable, position, created_at
       FROM channels
       WHERE server_id = $1
       ORDER BY position ASC, created_at ASC`
    : `SELECT id, server_id, name, topic, type, permission_overrides, guidelines,
              default_reaction_emoji, forum_layout, is_discoverable, position, created_at
       FROM channels
       WHERE server_id = $1 AND is_discoverable = TRUE
       ORDER BY position ASC, created_at ASC`;

  const [channelsRes, rolesRes, membersRes] = await Promise.all([
    query(channelQuery, [serverId]),
    query(
      `SELECT id, server_id, name, color, position, is_default, permissions, created_at
       FROM server_roles
       WHERE server_id = $1
       ORDER BY position DESC, created_at ASC`,
      [serverId]
    ),
    access.isMember
      ? query(
          `SELECT sm.user_id, sm.role_id, sm.role_ids, sm.nickname, sm.joined_at,
                  u.full_name, u.username, u.avatar_url, u.is_online
           FROM server_members sm
           JOIN users u ON u.id = sm.user_id
           WHERE sm.server_id = $1
           ORDER BY sm.joined_at ASC`,
          [serverId]
        )
      : Promise.resolve({ rows: [] }),
  ]);

  return {
    server: formatServerRow(access.server),
    isMember: access.isMember,
    isOwner: access.isOwner,
    permissions: access.permissions,
    channels: channelsRes.rows.map(formatChannelRow),
    roles: rolesRes.rows,
    members: membersRes.rows.map((m) => ({
      userId: m.user_id,
      fullName: m.full_name,
      username: m.username,
      avatarUrl: m.avatar_url,
      isOnline: Boolean(m.is_online),
      roleId: m.role_id,
      roleIds: m.role_ids || [],
      nickname: m.nickname || null,
      joinedAt: m.joined_at,
    })),
  };
}

export async function updateServer(userId, serverId, updates) {
  const access = await resolveServerMembership(userId, serverId);
  if (!access.isMember) {
    throw new AppError('Not a member of this server.', 403, 'NOT_SERVER_MEMBER');
  }
  assertPermission(access.permissions, 'manage_channels', access.isOwner);

  const cur = access.server;
  const res = await query(
    `UPDATE servers
     SET name = $2,
         description = $3,
         icon_url = $4,
         is_discoverable = $5,
         updated_at = NOW()
     WHERE id = $1
     RETURNING id, name, description, icon_url, owner_id, is_discoverable, created_at`,
    [
      serverId,
      updates.name !== undefined ? updates.name.trim() : cur.name,
      updates.description !== undefined ? updates.description.trim() : cur.description,
      updates.iconUrl !== undefined ? updates.iconUrl : cur.icon_url,
      updates.isDiscoverable !== undefined
        ? Boolean(updates.isDiscoverable)
        : cur.is_discoverable,
    ]
  );
  return formatServerRow(res.rows[0]);
}

export async function deleteServer(userId, serverId) {
  const access = await resolveServerMembership(userId, serverId);
  if (!access.isOwner) {
    throw new AppError('Only the server owner can delete this server.', 403, 'FORBIDDEN');
  }
  await query(`DELETE FROM servers WHERE id = $1`, [serverId]);
  return { deleted: true, serverId };
}

export async function joinServer(userId, serverId) {
  return withTransaction(async (client) => {
    const serverRes = await client.query(
      `SELECT id, is_discoverable, owner_id FROM servers WHERE id = $1`,
      [serverId]
    );
    if (serverRes.rowCount === 0) {
      throw new AppError('Server not found.', 404, 'SERVER_NOT_FOUND');
    }
    const server = serverRes.rows[0];
    const existing = await client.query(
      `SELECT 1 FROM server_members WHERE server_id = $1 AND user_id = $2`,
      [serverId, userId]
    );
    if (existing.rowCount === 0 && !server.is_discoverable && server.owner_id !== userId) {
      throw new AppError('This server is invite-only.', 403, 'SERVER_PRIVATE');
    }

    const defaultRole = await client.query(
      `SELECT id FROM server_roles WHERE server_id = $1 AND is_default = TRUE LIMIT 1`,
      [serverId]
    );
    const defaultRoleId = defaultRole.rows[0]?.id || null;

    await client.query(
      `INSERT INTO server_members (server_id, user_id, role_id, role_ids)
       VALUES ($1, $2, $3, $4::uuid[])
       ON CONFLICT (server_id, user_id) DO NOTHING`,
      [serverId, userId, defaultRoleId, defaultRoleId ? [defaultRoleId] : []]
    );

    return getServerDetail(userId, serverId);
  });
}

export async function addMemberToServer(actorId, serverId, targetUserId) {
  const access = await resolveServerMembership(actorId, serverId);
  if (!access.isMember) {
    throw new AppError('Not a member of this server.', 403, 'NOT_SERVER_MEMBER');
  }
  assertPermission(access.permissions, 'manage_channels', access.isOwner);

  const userCheck = await query(`SELECT id FROM users WHERE id = $1`, [targetUserId]);
  if (userCheck.rowCount === 0) {
    throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
  }

  const defaultRole = await query(
    `SELECT id FROM server_roles WHERE server_id = $1 AND is_default = TRUE LIMIT 1`,
    [serverId]
  );
  const defaultRoleId = defaultRole.rows[0]?.id || null;

  await query(
    `INSERT INTO server_members (server_id, user_id, role_id, role_ids)
     VALUES ($1, $2, $3, $4::uuid[])
     ON CONFLICT (server_id, user_id) DO NOTHING`,
    [serverId, targetUserId, defaultRoleId, defaultRoleId ? [defaultRoleId] : []]
  );

  return { added: true, serverId, userId: targetUserId };
}

export async function leaveServer(userId, serverId) {
  const access = await resolveServerMembership(userId, serverId);
  if (access.isOwner) {
    throw new AppError(
      'Server owner cannot leave without deleting the server.',
      400,
      'OWNER_CANNOT_LEAVE'
    );
  }
  await query(
    `DELETE FROM server_members WHERE server_id = $1 AND user_id = $2`,
    [serverId, userId]
  );
  return { left: true, serverId };
}

export async function createServerRole(
  userId,
  serverId,
  { name, color = null, position = 1, permissions = {} }
) {
  const access = await resolveServerMembership(userId, serverId);
  if (!access.isMember) {
    throw new AppError('Not a member of this server.', 403, 'NOT_SERVER_MEMBER');
  }
  assertPermission(access.permissions, 'manage_channels', access.isOwner);

  const merged = { ...DEFAULT_PERMISSIONS, ...permissions };
  const res = await query(
    `INSERT INTO server_roles (server_id, name, color, position, is_default, permissions)
     VALUES ($1, $2, $3, $4, FALSE, $5::jsonb)
     RETURNING id, server_id, name, color, position, is_default, permissions, created_at`,
    [serverId, name.trim(), color, position, JSON.stringify(merged)]
  );
  return res.rows[0];
}

export async function updateServerRole(userId, serverId, roleId, updates) {
  const access = await resolveServerMembership(userId, serverId);
  if (!access.isMember) {
    throw new AppError('Not a member of this server.', 403, 'NOT_SERVER_MEMBER');
  }
  assertPermission(access.permissions, 'manage_channels', access.isOwner);

  const curRes = await query(
    `SELECT id, name, color, position, permissions
     FROM server_roles
     WHERE id = $1 AND server_id = $2`,
    [roleId, serverId]
  );
  if (curRes.rowCount === 0) {
    throw new AppError('Role not found.', 404, 'ROLE_NOT_FOUND');
  }
  const cur = curRes.rows[0];
  const nextPerms = updates.permissions
    ? { ...(cur.permissions || DEFAULT_PERMISSIONS), ...updates.permissions }
    : cur.permissions;

  const res = await query(
    `UPDATE server_roles
     SET name = $3,
         color = $4,
         position = $5,
         permissions = $6::jsonb
     WHERE id = $1 AND server_id = $2
     RETURNING id, server_id, name, color, position, is_default, permissions, created_at`,
    [
      roleId,
      serverId,
      updates.name !== undefined ? updates.name.trim() : cur.name,
      updates.color !== undefined ? updates.color : cur.color,
      updates.position !== undefined ? updates.position : cur.position,
      JSON.stringify(nextPerms),
    ]
  );
  return res.rows[0];
}

export async function deleteServerRole(userId, serverId, roleId) {
  const access = await resolveServerMembership(userId, serverId);
  if (!access.isMember) {
    throw new AppError('Not a member of this server.', 403, 'NOT_SERVER_MEMBER');
  }
  assertPermission(access.permissions, 'manage_channels', access.isOwner);

  const roleRes = await query(
    `SELECT is_default FROM server_roles WHERE id = $1 AND server_id = $2`,
    [roleId, serverId]
  );
  if (roleRes.rowCount === 0) {
    throw new AppError('Role not found.', 404, 'ROLE_NOT_FOUND');
  }
  if (roleRes.rows[0].is_default) {
    throw new AppError('Cannot delete the default @everyone role.', 400, 'CANNOT_DELETE_DEFAULT_ROLE');
  }
  await query(`DELETE FROM server_roles WHERE id = $1 AND server_id = $2`, [roleId, serverId]);
  return { deleted: true, roleId };
}

export async function assignMemberRole(
  actorId,
  serverId,
  targetUserId,
  { roleId, roleIds, nickname }
) {
  const access = await resolveServerMembership(actorId, serverId);
  if (!access.isMember) {
    throw new AppError('Not a member of this server.', 403, 'NOT_SERVER_MEMBER');
  }
  assertPermission(access.permissions, 'manage_channels', access.isOwner);

  const memberRes = await query(
    `SELECT role_id, role_ids, nickname FROM server_members WHERE server_id = $1 AND user_id = $2`,
    [serverId, targetUserId]
  );
  if (memberRes.rowCount === 0) {
    throw new AppError('Target user is not a member of this server.', 404, 'MEMBER_NOT_FOUND');
  }
  const cur = memberRes.rows[0];
  const nextRoleIds = roleIds !== undefined ? roleIds : cur.role_ids;
  const nextRoleId =
    roleId !== undefined ? roleId : nextRoleIds?.[0] || cur.role_id || null;

  const updated = await query(
    `UPDATE server_members
     SET role_id = $3,
         role_ids = $4::uuid[],
         nickname = $5
     WHERE server_id = $1 AND user_id = $2
     RETURNING server_id, user_id, role_id, role_ids, nickname, joined_at`,
    [
      serverId,
      targetUserId,
      nextRoleId,
      nextRoleIds,
      nickname !== undefined ? nickname : cur.nickname,
    ]
  );
  return updated.rows[0];
}

// -----------------------------------------------------------------------------
// Channels & Announcement Followers
// -----------------------------------------------------------------------------

export async function listServerChannels(userId, serverId) {
  const access = await resolveServerMembership(userId, serverId);
  if (!access.isMember && !access.server.is_discoverable) {
    throw new AppError('Not a member of this server.', 403, 'NOT_SERVER_MEMBER');
  }
  const sql = access.isMember
    ? `SELECT id, server_id, name, topic, type, permission_overrides, guidelines,
              default_reaction_emoji, forum_layout, is_discoverable, position, created_at
       FROM channels
       WHERE server_id = $1
       ORDER BY position ASC, created_at ASC`
    : `SELECT id, server_id, name, topic, type, permission_overrides, guidelines,
              default_reaction_emoji, forum_layout, is_discoverable, position, created_at
       FROM channels
       WHERE server_id = $1 AND is_discoverable = TRUE
       ORDER BY position ASC, created_at ASC`;

  const res = await query(sql, [serverId]);
  return res.rows.map(formatChannelRow);
}

export async function createChannel(userId, serverId, payload) {
  const access = await resolveServerMembership(userId, serverId);
  if (!access.isMember) {
    throw new AppError('Not a member of this server.', 403, 'NOT_SERVER_MEMBER');
  }
  assertPermission(access.permissions, 'manage_channels', access.isOwner);

  const posRes = await query(
    `SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM channels WHERE server_id = $1`,
    [serverId]
  );
  const nextPosition =
    payload.position !== undefined ? payload.position : Number(posRes.rows[0].next_pos || 0);

  const res = await query(
    `INSERT INTO channels (
       server_id, name, topic, type, permission_overrides, guidelines,
       default_reaction_emoji, forum_layout, is_discoverable, position
     )
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10)
     RETURNING id, server_id, name, topic, type, permission_overrides, guidelines,
               default_reaction_emoji, forum_layout, is_discoverable, position, created_at`,
    [
      serverId,
      payload.name.trim(),
      (payload.topic || '').trim(),
      payload.type || 'text',
      JSON.stringify(payload.permissionOverrides || {}),
      (payload.guidelines || '').trim(),
      payload.defaultReactionEmoji || null,
      payload.forumLayout || 'list',
      Boolean(payload.isDiscoverable),
      nextPosition,
    ]
  );
  return formatChannelRow(res.rows[0]);
}

export async function updateChannel(userId, channelId, updates) {
  const access = await resolveChannelAccess(userId, channelId);
  if (!access.isMember) {
    throw new AppError('Not a member of this server.', 403, 'NOT_SERVER_MEMBER');
  }
  assertPermission(access.permissions, 'manage_channels', access.isOwner);

  const cur = access.channel;
  const res = await query(
    `UPDATE channels
     SET name = $2,
         topic = $3,
         type = $4,
         permission_overrides = $5::jsonb,
         guidelines = $6,
         default_reaction_emoji = $7,
         forum_layout = $8,
         is_discoverable = $9,
         position = $10,
         updated_at = NOW()
     WHERE id = $1
     RETURNING id, server_id, name, topic, type, permission_overrides, guidelines,
               default_reaction_emoji, forum_layout, is_discoverable, position, created_at`,
    [
      channelId,
      updates.name !== undefined ? updates.name.trim() : cur.name,
      updates.topic !== undefined ? updates.topic.trim() : cur.topic,
      updates.type !== undefined ? updates.type : cur.type,
      JSON.stringify(
        updates.permissionOverrides !== undefined
          ? updates.permissionOverrides
          : cur.permission_overrides || {}
      ),
      updates.guidelines !== undefined ? updates.guidelines.trim() : cur.guidelines,
      updates.defaultReactionEmoji !== undefined
        ? updates.defaultReactionEmoji
        : cur.default_reaction_emoji,
      updates.forumLayout !== undefined ? updates.forumLayout : cur.forum_layout,
      updates.isDiscoverable !== undefined
        ? Boolean(updates.isDiscoverable)
        : cur.is_discoverable,
      updates.position !== undefined ? updates.position : cur.position,
    ]
  );
  return formatChannelRow(res.rows[0]);
}

export async function deleteChannel(userId, channelId) {
  const access = await resolveChannelAccess(userId, channelId);
  if (!access.isMember) {
    throw new AppError('Not a member of this server.', 403, 'NOT_SERVER_MEMBER');
  }
  assertPermission(access.permissions, 'manage_channels', access.isOwner);

  await query(`DELETE FROM channels WHERE id = $1`, [channelId]);
  return { deleted: true, channelId };
}

export async function followAnnouncementChannel(
  userId,
  sourceChannelId,
  targetChannelId
) {
  if (sourceChannelId === targetChannelId) {
    throw new AppError(
      'Source and target channels must be different.',
      400,
      'INVALID_FOLLOW_TARGET'
    );
  }

  const [sourceAccess, targetAccess] = await Promise.all([
    resolveChannelAccess(userId, sourceChannelId),
    resolveChannelAccess(userId, targetChannelId),
  ]);

  if (sourceAccess.channel.type !== 'announcement') {
    throw new AppError(
      'Only announcement channels can be followed for cross-posting.',
      400,
      'NOT_ANNOUNCEMENT_CHANNEL'
    );
  }
  if (!targetAccess.isMember) {
    throw new AppError('You must be a member of the target server.', 403, 'FORBIDDEN');
  }
  assertPermission(targetAccess.permissions, 'manage_channels', targetAccess.isOwner);

  if (targetAccess.channel.type === 'forum') {
    throw new AppError(
      'Forum channels cannot receive cross-posted messages directly.',
      400,
      'INVALID_TARGET_TYPE'
    );
  }

  const res = await query(
    `INSERT INTO channel_followers (source_channel_id, target_channel_id, created_by)
     VALUES ($1, $2, $3)
     ON CONFLICT (source_channel_id, target_channel_id) DO UPDATE
       SET created_by = EXCLUDED.created_by
     RETURNING id, source_channel_id, target_channel_id, created_at`,
    [sourceChannelId, targetChannelId, userId]
  );
  return res.rows[0];
}

export async function unfollowAnnouncementChannel(
  userId,
  sourceChannelId,
  targetChannelId
) {
  const targetAccess = await resolveChannelAccess(userId, targetChannelId);
  if (!targetAccess.isMember) {
    throw new AppError('Not a member of target server.', 403, 'FORBIDDEN');
  }
  assertPermission(targetAccess.permissions, 'manage_channels', targetAccess.isOwner);

  await query(
    `DELETE FROM channel_followers
     WHERE source_channel_id = $1 AND target_channel_id = $2`,
    [sourceChannelId, targetChannelId]
  );
  return { unfollowed: true, sourceChannelId, targetChannelId };
}

export async function listChannelFollowers(userId, sourceChannelId) {
  await resolveChannelAccess(userId, sourceChannelId);
  const res = await query(
    `SELECT cf.id, cf.source_channel_id, cf.target_channel_id, cf.created_at,
            ch.name AS target_channel_name, s.id AS target_server_id, s.name AS target_server_name
     FROM channel_followers cf
     JOIN channels ch ON ch.id = cf.target_channel_id
     JOIN servers s ON s.id = ch.server_id
     WHERE cf.source_channel_id = $1
     ORDER BY cf.created_at DESC`,
    [sourceChannelId]
  );
  return res.rows;
}

// -----------------------------------------------------------------------------
// AutoMod Rules CRUD
// -----------------------------------------------------------------------------

export async function listAutomodRules(userId, serverId) {
  const access = await resolveServerMembership(userId, serverId);
  if (!access.isMember) {
    throw new AppError('Not a member of this server.', 403, 'NOT_SERVER_MEMBER');
  }
  assertPermission(access.permissions, 'manage_messages', access.isOwner);

  const res = await query(
    `SELECT id, server_id, name, blocked_keywords, block_spam_rate, action, enabled, created_at, updated_at
     FROM automod_rules
     WHERE server_id = $1
     ORDER BY created_at ASC`,
    [serverId]
  );
  return res.rows;
}

export async function createAutomodRule(
  userId,
  serverId,
  { name = 'AutoMod Rule', blockedKeywords = [], blockSpamRate = 0, action = 'block', enabled = true }
) {
  const access = await resolveServerMembership(userId, serverId);
  if (!access.isMember) {
    throw new AppError('Not a member of this server.', 403, 'NOT_SERVER_MEMBER');
  }
  assertPermission(access.permissions, 'manage_messages', access.isOwner);

  const res = await query(
    `INSERT INTO automod_rules (server_id, name, blocked_keywords, block_spam_rate, action, enabled)
     VALUES ($1, $2, $3::text[], $4, $5, $6)
     RETURNING id, server_id, name, blocked_keywords, block_spam_rate, action, enabled, created_at, updated_at`,
    [
      serverId,
      name.trim(),
      blockedKeywords.map((k) => k.trim()).filter(Boolean),
      Number(blockSpamRate || 0),
      action,
      Boolean(enabled),
    ]
  );
  return res.rows[0];
}

export async function updateAutomodRule(userId, serverId, ruleId, updates) {
  const access = await resolveServerMembership(userId, serverId);
  if (!access.isMember) {
    throw new AppError('Not a member of this server.', 403, 'NOT_SERVER_MEMBER');
  }
  assertPermission(access.permissions, 'manage_messages', access.isOwner);

  const existing = await query(
    `SELECT id, name, blocked_keywords, block_spam_rate, action, enabled
     FROM automod_rules WHERE id = $1 AND server_id = $2`,
    [ruleId, serverId]
  );
  if (existing.rowCount === 0) {
    throw new AppError('AutoMod rule not found.', 404, 'RULE_NOT_FOUND');
  }
  const cur = existing.rows[0];

  const res = await query(
    `UPDATE automod_rules
     SET name = $3,
         blocked_keywords = $4::text[],
         block_spam_rate = $5,
         action = $6,
         enabled = $7,
         updated_at = NOW()
     WHERE id = $1 AND server_id = $2
     RETURNING id, server_id, name, blocked_keywords, block_spam_rate, action, enabled, created_at, updated_at`,
    [
      ruleId,
      serverId,
      updates.name !== undefined ? updates.name.trim() : cur.name,
      updates.blockedKeywords !== undefined
        ? updates.blockedKeywords.map((k) => k.trim()).filter(Boolean)
        : cur.blocked_keywords,
      updates.blockSpamRate !== undefined ? Number(updates.blockSpamRate) : cur.block_spam_rate,
      updates.action !== undefined ? updates.action : cur.action,
      updates.enabled !== undefined ? Boolean(updates.enabled) : cur.enabled,
    ]
  );
  return res.rows[0];
}

export async function deleteAutomodRule(userId, serverId, ruleId) {
  const access = await resolveServerMembership(userId, serverId);
  if (!access.isMember) {
    throw new AppError('Not a member of this server.', 403, 'NOT_SERVER_MEMBER');
  }
  assertPermission(access.permissions, 'manage_messages', access.isOwner);

  await query(`DELETE FROM automod_rules WHERE id = $1 AND server_id = $2`, [ruleId, serverId]);
  return { deleted: true, ruleId };
}

// -----------------------------------------------------------------------------
// Server Discovery (Public Discoverable Servers + Opt-in Channel Previews)
// -----------------------------------------------------------------------------

export async function listDiscoverableServers(userId, { q = '' } = {}) {
  const params = [userId];
  let filterSql = '';
  if (q.trim()) {
    params.push(`%${q.trim()}%`);
    filterSql = `AND (s.name ILIKE $2 OR s.description ILIKE $2)`;
  }

  const serversRes = await query(
    `SELECT s.id, s.name, s.description, s.icon_url, s.owner_id, s.is_discoverable, s.created_at,
            (SELECT COUNT(*)::int FROM server_members sm WHERE sm.server_id = s.id) AS member_count,
            (s.owner_id = $1 OR EXISTS (
              SELECT 1 FROM server_members sm2 WHERE sm2.server_id = s.id AND sm2.user_id = $1
            )) AS is_member
     FROM servers s
     WHERE s.is_discoverable = TRUE
       ${filterSql}
     ORDER BY member_count DESC, s.created_at DESC
     LIMIT 40`,
    params
  );

  if (serversRes.rowCount === 0) {
    return { servers: [] };
  }

  const serverIds = serversRes.rows.map((r) => r.id);
  const channelsRes = await query(
    `SELECT ch.id, ch.server_id, ch.name, ch.topic, ch.type, ch.forum_layout, ch.position
     FROM channels ch
     WHERE ch.server_id = ANY($1::uuid[])
       AND ch.is_discoverable = TRUE
     ORDER BY ch.position ASC, ch.created_at ASC`,
    [serverIds]
  );

  const channelIds = channelsRes.rows.map((c) => c.id);
  let previewRows = [];
  if (channelIds.length > 0) {
    const msgRes = await query(
      `SELECT ranked.id, ranked.channel_id, ranked.content, ranked.created_at,
              u.id AS sender_id, u.full_name AS sender_name, u.username AS sender_username,
              u.avatar_url AS sender_avatar
       FROM (
         SELECT m.id, m.channel_id, COALESCE(NULLIF(m.content, ''), m.body) AS content,
                m.sender_id, m.created_at,
                ROW_NUMBER() OVER (PARTITION BY m.channel_id ORDER BY m.created_at DESC) AS rn
         FROM messages m
         WHERE m.channel_id = ANY($1::uuid[])
           AND m.deleted_at IS NULL
           AND m.thread_id IS NULL
       ) ranked
       LEFT JOIN users u ON u.id = ranked.sender_id
       WHERE ranked.rn <= 3
       ORDER BY ranked.channel_id, ranked.created_at DESC`,
      [channelIds]
    );
    previewRows = msgRes.rows;
  }

  const previewsByChannel = new Map();
  for (const row of previewRows) {
    if (!previewsByChannel.has(row.channel_id)) {
      previewsByChannel.set(row.channel_id, []);
    }
    previewsByChannel.get(row.channel_id).push({
      id: row.id,
      content: row.content,
      createdAt: row.created_at,
      sender: {
        id: row.sender_id,
        fullName: row.sender_name || 'Member',
        username: row.sender_username || '',
        avatarUrl: row.sender_avatar || null,
      },
    });
  }

  const channelsByServer = new Map();
  for (const ch of channelsRes.rows) {
    if (!channelsByServer.has(ch.server_id)) {
      channelsByServer.set(ch.server_id, []);
    }
    channelsByServer.get(ch.server_id).push({
      id: ch.id,
      name: ch.name,
      topic: ch.topic,
      type: ch.type,
      forumLayout: ch.forum_layout,
      recentMessages: (previewsByChannel.get(ch.id) || []).slice().reverse(),
    });
  }

  return {
    servers: serversRes.rows.map((s) => ({
      ...formatServerRow(s),
      isMember: Boolean(s.is_member),
      discoverableChannels: channelsByServer.get(s.id) || [],
    })),
  };
}
