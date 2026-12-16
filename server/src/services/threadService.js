import { query, withTransaction } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { assertPermission, resolveChannelAccess } from '../middleware/permissions.js';

/**
 * Lazily marks threads whose inactivity window exceeded `auto_archive_minutes` as archived.
 */
export async function autoArchiveStaleThreads(channelId = null, client = null) {
  const executor = client ?? { query };
  await executor.query(
    `UPDATE threads
     SET is_archived = TRUE
     WHERE is_archived = FALSE
       AND ($1::uuid IS NULL OR channel_id = $1)
       AND NOW() > last_activity_at + (auto_archive_minutes * INTERVAL '1 minute')`,
    [channelId]
  );
}

export async function assertThreadAccess(userId, threadId, client = null) {
  const executor = client ?? { query };

  // Lazy auto-archive check on single thread
  await executor.query(
    `UPDATE threads
     SET is_archived = TRUE
     WHERE id = $1
       AND is_archived = FALSE
       AND NOW() > last_activity_at + (auto_archive_minutes * INTERVAL '1 minute')`,
    [threadId]
  );

  const res = await executor.query(
    `SELECT t.id, t.channel_id, t.parent_message_id, t.title, t.is_private,
            t.is_locked, t.is_archived, t.auto_archive_minutes, t.tags,
            t.last_activity_at, t.created_by, t.created_at
     FROM threads t
     WHERE t.id = $1`,
    [threadId]
  );
  if (res.rowCount === 0) {
    throw new AppError('Thread not found.', 404, 'THREAD_NOT_FOUND');
  }

  const thread = res.rows[0];
  const channelAccess = await resolveChannelAccess(userId, thread.channel_id, executor);

  if (thread.is_private) {
    if (!channelAccess.isMember) {
      throw new AppError('Private thread access denied.', 403, 'THREAD_PRIVATE');
    }
    const isMod =
      channelAccess.isOwner || Boolean(channelAccess.permissions.manage_threads);
    if (!isMod && thread.created_by !== userId) {
      const memRes = await executor.query(
        `SELECT 1 FROM thread_members WHERE thread_id = $1 AND user_id = $2`,
        [threadId, userId]
      );
      if (memRes.rowCount === 0) {
        throw new AppError(
          'You are not a member of this private thread.',
          403,
          'THREAD_PRIVATE'
        );
      }
    }
  }

  return { thread, channelAccess };
}

function formatThreadRow(row) {
  return {
    id: row.id,
    channelId: row.channel_id,
    parentMessageId: row.parent_message_id || null,
    title: row.title,
    isPrivate: Boolean(row.is_private),
    isLocked: Boolean(row.is_locked),
    isArchived: Boolean(row.is_archived),
    autoArchiveMinutes: Number(row.auto_archive_minutes),
    tags: Array.isArray(row.tags) ? row.tags : [],
    lastActivityAt: row.last_activity_at,
    createdBy: row.created_by,
    createdAt: row.created_at,
    messageCount: row.message_count != null ? Number(row.message_count) : undefined,
    memberCount: row.member_count != null ? Number(row.member_count) : undefined,
    myNotificationPref: row.my_notification_pref ?? null,
    author: row.author_name
      ? {
          id: row.created_by,
          fullName: row.author_name,
          username: row.author_username || '',
          avatarUrl: row.author_avatar || null,
        }
      : null,
  };
}

export async function listChannelThreads(
  userId,
  channelId,
  { q = '', tag = '', archived = 'false', sort = 'active' } = {}
) {
  const channelAccess = await resolveChannelAccess(userId, channelId);
  await autoArchiveStaleThreads(channelId);

  const canManageThreads =
    channelAccess.isOwner || Boolean(channelAccess.permissions.manage_threads);

  const params = [channelId, userId];
  const where = [`t.channel_id = $1`];

  if (!canManageThreads) {
    where.push(
      `(t.is_private = FALSE OR t.created_by = $2 OR EXISTS (
         SELECT 1 FROM thread_members tm_vis
         WHERE tm_vis.thread_id = t.id AND tm_vis.user_id = $2
       ))`
    );
  }

  if (archived === 'true') {
    where.push(`t.is_archived = TRUE`);
  } else if (archived === 'false') {
    where.push(`t.is_archived = FALSE`);
  }

  if (q.trim()) {
    params.push(`%${q.trim()}%`);
    const idx = params.length;
    where.push(
      `(t.title ILIKE $${idx} OR EXISTS (
         SELECT 1 FROM messages m_q
         WHERE m_q.thread_id = t.id
           AND m_q.deleted_at IS NULL
           AND COALESCE(NULLIF(m_q.content, ''), m_q.body) ILIKE $${idx}
       ))`
    );
  }

  if (tag.trim()) {
    params.push(tag.trim().toLowerCase());
    const idx = params.length;
    where.push(
      `EXISTS (
         SELECT 1 FROM jsonb_array_elements_text(t.tags) AS tag_el
         WHERE LOWER(tag_el) = $${idx}
       )`
    );
  }

  const orderSql =
    sort === 'newest'
      ? `ORDER BY t.created_at DESC`
      : `ORDER BY t.last_activity_at DESC, t.created_at DESC`;

  const res = await query(
    `SELECT t.id, t.channel_id, t.parent_message_id, t.title, t.is_private,
            t.is_locked, t.is_archived, t.auto_archive_minutes, t.tags,
            t.last_activity_at, t.created_by, t.created_at,
            u.full_name AS author_name, u.username AS author_username, u.avatar_url AS author_avatar,
            (SELECT COUNT(*)::int FROM messages m WHERE m.thread_id = t.id AND m.deleted_at IS NULL) AS message_count,
            (SELECT COUNT(*)::int FROM thread_members tm2 WHERE tm2.thread_id = t.id) AS member_count,
            tm_me.notification_pref AS my_notification_pref
     FROM threads t
     LEFT JOIN users u ON u.id = t.created_by
     LEFT JOIN thread_members tm_me ON tm_me.thread_id = t.id AND tm_me.user_id = $2
     WHERE ${where.join(' AND ')}
     ${orderSql}
     LIMIT 100`,
    params
  );

  return {
    channel: {
      id: channelAccess.channel.id,
      type: channelAccess.channel.type,
      guidelines: channelAccess.channel.guidelines,
      defaultReactionEmoji: channelAccess.channel.default_reaction_emoji,
      forumLayout: channelAccess.channel.forum_layout,
    },
    threads: res.rows.map(formatThreadRow),
  };
}

export async function createThread(
  userId,
  channelId,
  {
    title,
    parentMessageId = null,
    isPrivate = false,
    autoArchiveMinutes = 1440,
    tags = [],
    memberIds = [],
  }
) {
  return withTransaction(async (client) => {
    const channelAccess = await resolveChannelAccess(userId, channelId, client);
    if (!channelAccess.isMember) {
      throw new AppError('Join this server to start a thread.', 403, 'NOT_SERVER_MEMBER');
    }
    assertPermission(channelAccess.permissions, 'send_messages', channelAccess.isOwner);

    if (parentMessageId) {
      const msgRes = await client.query(
        `SELECT id FROM messages WHERE id = $1 AND channel_id = $2 AND deleted_at IS NULL`,
        [parentMessageId, channelId]
      );
      if (msgRes.rowCount === 0) {
        throw new AppError(
          'Parent message not found in this channel.',
          404,
          'MESSAGE_NOT_FOUND'
        );
      }
    }

    const cleanTags = Array.from(
      new Set(
        (Array.isArray(tags) ? tags : [])
          .map((t) => String(t).trim())
          .filter(Boolean)
          .slice(0, 10)
      )
    );

    const inserted = await client.query(
      `INSERT INTO threads (
         channel_id, parent_message_id, title, is_private, auto_archive_minutes,
         tags, created_by, last_activity_at
       )
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, NOW())
       RETURNING id, channel_id, parent_message_id, title, is_private, is_locked,
                 is_archived, auto_archive_minutes, tags, last_activity_at, created_by, created_at`,
      [
        channelId,
        parentMessageId,
        title.trim(),
        Boolean(isPrivate),
        autoArchiveMinutes,
        JSON.stringify(cleanTags),
        userId,
      ]
    );
    const thread = inserted.rows[0];

    const initialMembers = new Set([userId, ...(Array.isArray(memberIds) ? memberIds : [])]);
    for (const mid of initialMembers) {
      await client.query(
        `INSERT INTO thread_members (thread_id, user_id, notification_pref)
         VALUES ($1, $2, 'all')
         ON CONFLICT (thread_id, user_id) DO NOTHING`,
        [thread.id, mid]
      );
    }

    return formatThreadRow(thread);
  });
}

export async function updateThread(userId, threadId, updates) {
  const { thread, channelAccess } = await assertThreadAccess(userId, threadId);
  if (!channelAccess.isMember) {
    throw new AppError('Not a server member.', 403, 'NOT_SERVER_MEMBER');
  }

  const isMod =
    channelAccess.isOwner || Boolean(channelAccess.permissions.manage_threads);
  const isCreator = thread.created_by === userId;

  if (updates.isLocked !== undefined && !isMod) {
    throw new AppError(
      'Missing manage_threads permission to lock or unlock threads.',
      403,
      'MISSING_PERMISSION'
    );
  }
  if (!isMod && !isCreator) {
    throw new AppError('You do not have permission to edit this thread.', 403, 'FORBIDDEN');
  }

  const cleanTags =
    updates.tags !== undefined
      ? Array.from(
          new Set(
            updates.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 10)
          )
        )
      : thread.tags;

  const res = await query(
    `UPDATE threads
     SET title = $2,
         is_locked = $3,
         is_archived = $4,
         auto_archive_minutes = $5,
         tags = $6::jsonb,
         last_activity_at = CASE WHEN $4 = FALSE AND is_archived = TRUE THEN NOW() ELSE last_activity_at END
     WHERE id = $1
     RETURNING id, channel_id, parent_message_id, title, is_private, is_locked,
               is_archived, auto_archive_minutes, tags, last_activity_at, created_by, created_at`,
    [
      threadId,
      updates.title !== undefined ? updates.title.trim() : thread.title,
      updates.isLocked !== undefined ? Boolean(updates.isLocked) : thread.is_locked,
      updates.isArchived !== undefined ? Boolean(updates.isArchived) : thread.is_archived,
      updates.autoArchiveMinutes !== undefined
        ? updates.autoArchiveMinutes
        : thread.auto_archive_minutes,
      JSON.stringify(cleanTags),
    ]
  );

  return formatThreadRow(res.rows[0]);
}

export async function deleteThread(userId, threadId) {
  const { thread, channelAccess } = await assertThreadAccess(userId, threadId);
  if (!channelAccess.isMember) {
    throw new AppError('Not a server member.', 403, 'NOT_SERVER_MEMBER');
  }
  const isMod =
    channelAccess.isOwner || Boolean(channelAccess.permissions.manage_threads);
  if (!isMod && thread.created_by !== userId) {
    throw new AppError(
      'Only moderators or the thread creator can delete this thread.',
      403,
      'FORBIDDEN'
    );
  }
  await query(`DELETE FROM threads WHERE id = $1`, [threadId]);
  return { deleted: true, threadId, channelId: thread.channel_id };
}

export async function joinThread(userId, threadId, notificationPref = 'all') {
  const { thread, channelAccess } = await assertThreadAccess(userId, threadId);
  if (!channelAccess.isMember) {
    throw new AppError('Join the server before joining threads.', 403, 'NOT_SERVER_MEMBER');
  }
  const res = await query(
    `INSERT INTO thread_members (thread_id, user_id, notification_pref)
     VALUES ($1, $2, $3)
     ON CONFLICT (thread_id, user_id) DO UPDATE
       SET notification_pref = EXCLUDED.notification_pref
     RETURNING thread_id, user_id, notification_pref, joined_at`,
    [thread.id, userId, notificationPref]
  );
  return res.rows[0];
}

export async function leaveThread(userId, threadId) {
  await assertThreadAccess(userId, threadId);
  await query(
    `DELETE FROM thread_members WHERE thread_id = $1 AND user_id = $2`,
    [threadId, userId]
  );
  return { left: true, threadId };
}
