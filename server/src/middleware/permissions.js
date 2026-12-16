import { query } from '../config/db.js';
import { AppError } from '../utils/errors.js';

export const PERMISSION_KEYS = [
  'manage_channels',
  'manage_messages',
  'manage_threads',
  'send_messages',
  'pin_messages',
  'create_announcements',
  'automod_bypass',
];

export const DEFAULT_PERMISSIONS = {
  manage_channels: false,
  manage_messages: false,
  manage_threads: false,
  send_messages: true,
  pin_messages: false,
  create_announcements: false,
  automod_bypass: false,
};

export const OWNER_PERMISSIONS = Object.fromEntries(
  PERMISSION_KEYS.map((k) => [k, true])
);

function applyOverrideMap(perms, overrideBlock) {
  if (!overrideBlock || typeof overrideBlock !== 'object') return;
  const allow = overrideBlock.allow && typeof overrideBlock.allow === 'object'
    ? overrideBlock.allow
    : overrideBlock;
  const deny = overrideBlock.deny && typeof overrideBlock.deny === 'object'
    ? overrideBlock.deny
    : {};

  for (const key of PERMISSION_KEYS) {
    if (allow[key] === true) perms[key] = true;
    if (allow[key] === false) perms[key] = false;
    if (deny[key] === true) perms[key] = false;
  }
}

/**
 * Resolves a user's membership and effective role permissions in a server.
 */
export async function resolveServerMembership(userId, serverId, client = null) {
  const executor = client ?? { query };

  const serverRes = await executor.query(
    `SELECT id, name, description, icon_url, owner_id, is_discoverable, created_at
     FROM servers
     WHERE id = $1`,
    [serverId]
  );

  if (serverRes.rowCount === 0) {
    throw new AppError('Server not found.', 404, 'SERVER_NOT_FOUND');
  }

  const server = serverRes.rows[0];
  const isOwner = server.owner_id === userId;

  const memberRes = await executor.query(
    `SELECT server_id, user_id, role_id, role_ids, nickname, joined_at
     FROM server_members
     WHERE server_id = $1 AND user_id = $2`,
    [serverId, userId]
  );

  const isMember = isOwner || memberRes.rowCount > 0;
  const memberRow = memberRes.rows[0] || null;

  if (isOwner) {
    return {
      server,
      isOwner: true,
      isMember: true,
      member: memberRow,
      roleIds: [],
      permissions: { ...OWNER_PERMISSIONS },
    };
  }

  if (!isMember) {
    return {
      server,
      isOwner: false,
      isMember: false,
      member: null,
      roleIds: [],
      permissions: Object.fromEntries(PERMISSION_KEYS.map((k) => [k, false])),
    };
  }

  const assignedIds = new Set();
  if (memberRow.role_id) assignedIds.add(memberRow.role_id);
  if (Array.isArray(memberRow.role_ids)) {
    for (const rid of memberRow.role_ids) {
      if (rid) assignedIds.add(rid);
    }
  }

  const rolesRes = await executor.query(
    `SELECT id, name, position, is_default, permissions
     FROM server_roles
     WHERE server_id = $1
       AND (is_default = TRUE OR id = ANY($2::uuid[]))
     ORDER BY is_default DESC, position ASC`,
    [serverId, Array.from(assignedIds)]
  );

  const effective = { ...DEFAULT_PERMISSIONS };
  const roleIds = [];

  for (const role of rolesRes.rows) {
    roleIds.push(role.id);
    const p = role.permissions || {};
    for (const key of PERMISSION_KEYS) {
      if (typeof p[key] === 'boolean') {
        if (role.is_default) {
          effective[key] = p[key];
        } else if (p[key] === true) {
          effective[key] = true;
        }
      }
    }
  }

  return {
    server,
    isOwner: false,
    isMember: true,
    member: memberRow,
    roleIds,
    permissions: effective,
  };
}

/**
 * Resolves channel access, combining server role permissions and channel overrides.
 */
export async function resolveChannelAccess(userId, channelId, client = null) {
  const executor = client ?? { query };

  const chanRes = await executor.query(
    `SELECT c.id, c.server_id, c.name, c.topic, c.type, c.permission_overrides,
            c.guidelines, c.default_reaction_emoji, c.forum_layout,
            c.is_discoverable, c.position, c.created_at,
            s.is_discoverable AS server_discoverable, s.owner_id AS server_owner_id
     FROM channels c
     JOIN servers s ON s.id = c.server_id
     WHERE c.id = $1`,
    [channelId]
  );

  if (chanRes.rowCount === 0) {
    throw new AppError('Channel not found.', 404, 'CHANNEL_NOT_FOUND');
  }

  const channel = chanRes.rows[0];
  const membership = await resolveServerMembership(userId, channel.server_id, executor);

  if (!membership.isMember) {
    const canPreview = Boolean(channel.is_discoverable && channel.server_discoverable);
    if (!canPreview) {
      throw new AppError(
        'You must join this server to access this channel.',
        403,
        'NOT_SERVER_MEMBER'
      );
    }
    return {
      channel,
      ...membership,
      canRead: true,
    };
  }

  if (membership.isOwner) {
    return {
      channel,
      ...membership,
      canRead: true,
    };
  }

  const perms = { ...membership.permissions };
  const overrides = channel.permission_overrides || {};
  const roleOverrides = overrides.roles || overrides.roleOverrides || overrides;
  const userOverrides = overrides.users || overrides.userOverrides || {};

  for (const rid of membership.roleIds) {
    if (roleOverrides && typeof roleOverrides === 'object' && roleOverrides[rid]) {
      applyOverrideMap(perms, roleOverrides[rid]);
    }
  }
  if (userOverrides && typeof userOverrides === 'object' && userOverrides[userId]) {
    applyOverrideMap(perms, userOverrides[userId]);
  }

  return {
    channel,
    ...membership,
    permissions: perms,
    canRead: true,
  };
}

export function assertPermission(permissions, requiredPerm, isOwner = false) {
  if (isOwner) return;
  if (!permissions || !permissions[requiredPerm]) {
    throw new AppError(
      `Missing required permission: ${requiredPerm}`,
      403,
      'MISSING_PERMISSION'
    );
  }
}

export function requireServerMember(paramKey = 'serverId') {
  return async (req, _res, next) => {
    try {
      const serverId = req.params[paramKey] || req.params.id;
      const access = await resolveServerMembership(req.user.id, serverId);
      if (!access.isMember) {
        return next(
          new AppError('You are not a member of this server.', 403, 'NOT_SERVER_MEMBER')
        );
      }
      req.serverAccess = access;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export function requireServerPermission(perm, paramKey = 'serverId') {
  return async (req, _res, next) => {
    try {
      const serverId = req.params[paramKey] || req.params.id;
      const access = await resolveServerMembership(req.user.id, serverId);
      if (!access.isMember) {
        return next(
          new AppError('You are not a member of this server.', 403, 'NOT_SERVER_MEMBER')
        );
      }
      assertPermission(access.permissions, perm, access.isOwner);
      req.serverAccess = access;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export function requireChannelAccess(perm = null, paramKey = 'channelId') {
  return async (req, _res, next) => {
    try {
      const channelId = req.params[paramKey] || req.params.id;
      const access = await resolveChannelAccess(req.user.id, channelId);
      if (perm) {
        if (!access.isMember) {
          return next(
            new AppError('Join this server to participate.', 403, 'NOT_SERVER_MEMBER')
          );
        }
        assertPermission(access.permissions, perm, access.isOwner);
      }
      req.channelAccess = access;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
