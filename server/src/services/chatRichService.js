import { query, withTransaction } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { evaluateAutomod } from '../middleware/automod.js';
import {
  assertPermission,
  resolveChannelAccess,
  resolveServerMembership,
} from '../middleware/permissions.js';
import { extractLinkPreviews } from '../utils/opengraph.js';
import { assertParticipant } from './messageService.js';
import { assertThreadAccess } from './threadService.js';

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'you', 'your', 'are', 'was',
  'were', 'have', 'has', 'had', 'not', 'but', 'from', 'they', 'them', 'their',
  'what', 'when', 'where', 'which', 'who', 'will', 'would', 'could', 'should',
  'about', 'into', 'just', 'like', 'more', 'some', 'than', 'then', 'there',
  'these', 'those', 'very', 'can', 'all', 'any', 'been', 'being', 'both',
  'each', 'few', 'how', 'its', 'let', 'may', 'might', 'most', 'must', 'now',
  'off', 'one', 'only', 'other', 'our', 'out', 'over', 'own', 'same', 'she',
  'such', 'too', 'use', 'using', 'via', 'want', 'way', 'well', 'yes', 'yeah',
  'hey', 'hello', 'thanks', 'thank', 'okay', 'sure', 'also', 'here', 'make',
]);

// -----------------------------------------------------------------------------
// Message Hydration (Reactions, Stickers, Polls, Bookmarks)
// -----------------------------------------------------------------------------

async function fetchHydratedMaps(messageRows, viewerId, client = null) {
  const executor = client ?? { query };
  const messageIds = messageRows.map((r) => r.id);
  if (messageIds.length === 0) {
    return {
      reactionsByMsg: new Map(),
      stickersById: new Map(),
      pollsByMsg: new Map(),
      bookmarkedSet: new Set(),
    };
  }

  const stickerIds = Array.from(
    new Set(messageRows.map((r) => r.sticker_id).filter(Boolean))
  );

  const [reactionsRes, stickersRes, pollsRes, bookmarksRes] = await Promise.all([
    executor.query(
      `SELECT mr.message_id, mr.user_id, mr.emoji, mr.is_super, mr.created_at,
              u.full_name, u.username, u.avatar_url
       FROM message_reactions mr
       JOIN users u ON u.id = mr.user_id
       WHERE mr.message_id = ANY($1::uuid[])
       ORDER BY mr.is_super DESC, mr.created_at ASC`,
      [messageIds]
    ),
    stickerIds.length > 0
      ? executor.query(
          `SELECT id, server_id, name, keywords, image_url
           FROM stickers
           WHERE id = ANY($1::uuid[])`,
          [stickerIds]
        )
      : Promise.resolve({ rows: [] }),
    executor.query(
      `SELECT p.id, p.message_id, p.channel_id, p.thread_id, p.conversation_id,
              p.question, p.allow_multiselect, p.expires_at, p.closed_at, p.created_at
       FROM polls p
       WHERE p.message_id = ANY($1::uuid[])`,
      [messageIds]
    ),
    viewerId
      ? executor.query(
          `SELECT message_id FROM bookmarks WHERE user_id = $1 AND message_id = ANY($2::uuid[])`,
          [viewerId, messageIds]
        )
      : Promise.resolve({ rows: [] }),
  ]);

  // Group reactions by message -> emoji + isSuper
  const reactionsByMsg = new Map();
  for (const r of reactionsRes.rows) {
    if (!reactionsByMsg.has(r.message_id)) {
      reactionsByMsg.set(r.message_id, new Map());
    }
    const bucketKey = `${r.is_super ? 'super' : 'std'}:${r.emoji}`;
    const msgMap = reactionsByMsg.get(r.message_id);
    if (!msgMap.has(bucketKey)) {
      msgMap.set(bucketKey, {
        emoji: r.emoji,
        isSuper: Boolean(r.is_super),
        count: 0,
        me: false,
        users: [],
      });
    }
    const entry = msgMap.get(bucketKey);
    entry.count += 1;
    if (viewerId && r.user_id === viewerId) entry.me = true;
    entry.users.push({
      id: r.user_id,
      fullName: r.full_name,
      username: r.username || '',
      avatarUrl: r.avatar_url || null,
    });
  }

  const stickersById = new Map();
  for (const s of stickersRes.rows) {
    stickersById.set(s.id, {
      id: s.id,
      serverId: s.server_id,
      name: s.name,
      keywords: s.keywords || [],
      imageUrl: s.image_url,
    });
  }

  // Polls + options + votes
  const pollsByMsg = new Map();
  if (pollsRes.rows.length > 0) {
    const pollIds = pollsRes.rows.map((p) => p.id);
    const [optionsRes, votesRes] = await Promise.all([
      executor.query(
        `SELECT id, poll_id, position, emoji, label
         FROM poll_options
         WHERE poll_id = ANY($1::uuid[])
         ORDER BY position ASC`,
        [pollIds]
      ),
      executor.query(
        `SELECT poll_id, option_id, user_id
         FROM poll_votes
         WHERE poll_id = ANY($1::uuid[])`,
        [pollIds]
      ),
    ]);

    const optsByPoll = new Map();
    for (const o of optionsRes.rows) {
      if (!optsByPoll.has(o.poll_id)) optsByPoll.set(o.poll_id, []);
      optsByPoll.get(o.poll_id).push(o);
    }

    const votesByOption = new Map();
    const myVotesByPoll = new Map();
    const totalByPoll = new Map();
    for (const v of votesRes.rows) {
      votesByOption.set(v.option_id, (votesByOption.get(v.option_id) || 0) + 1);
      totalByPoll.set(v.poll_id, (totalByPoll.get(v.poll_id) || 0) + 1);
      if (viewerId && v.user_id === viewerId) {
        if (!myVotesByPoll.has(v.poll_id)) myVotesByPoll.set(v.poll_id, []);
        myVotesByPoll.get(v.poll_id).push(v.option_id);
      }
    }

    const now = Date.now();
    for (const p of pollsRes.rows) {
      const isExpired =
        Boolean(p.closed_at) || new Date(p.expires_at).getTime() <= now;
      const options = (optsByPoll.get(p.id) || []).map((o) => ({
        id: o.id,
        position: o.position,
        emoji: o.emoji || null,
        label: o.label,
        votesCount: votesByOption.get(o.id) || 0,
      }));
      pollsByMsg.set(p.message_id, {
        id: p.id,
        question: p.question,
        allowMultiselect: Boolean(p.allow_multiselect),
        expiresAt: p.expires_at,
        closedAt: p.closed_at || (isExpired ? p.expires_at : null),
        isExpired,
        totalVotes: totalByPoll.get(p.id) || 0,
        myVotes: myVotesByPoll.get(p.id) || [],
        options,
      });
    }
  }

  const bookmarkedSet = new Set(bookmarksRes.rows.map((b) => b.message_id));

  return { reactionsByMsg, stickersById, pollsByMsg, bookmarkedSet };
}

export async function hydrateMessages(rows, viewerId, client = null) {
  if (!rows || rows.length === 0) return [];
  const { reactionsByMsg, stickersById, pollsByMsg, bookmarkedSet } =
    await fetchHydratedMaps(rows, viewerId, client);

  return rows.map((row) => {
    const text = row.content || row.body || '';
    const reactionMap = reactionsByMsg.get(row.id);
    return {
      id: row.id,
      conversationId: row.conversation_id || null,
      dmRoomId: row.dm_room_id || null,
      channelId: row.channel_id || null,
      threadId: row.thread_id || null,
      senderId: row.sender_id,
      senderName: row.sender_name || 'Member',
      senderUsername: row.sender_username || '',
      senderAvatar: row.sender_avatar || null,
      content: text,
      body: text,
      messageType: row.message_type || 'text',
      metadata: row.metadata || {},
      isTts: Boolean(row.is_tts),
      suppressEmbeds: Boolean(row.suppress_embeds),
      linkPreviews: Array.isArray(row.link_previews) ? row.link_previews : [],
      attachments: Array.isArray(row.attachments) ? row.attachments : [],
      sticker: row.sticker_id ? stickersById.get(row.sticker_id) || null : null,
      poll: pollsByMsg.get(row.id) || null,
      sourceChannelId: row.source_channel_id || null,
      sourceMessageId: row.source_message_id || null,
      isPinned: Boolean(row.is_pinned),
      pinnedBy: row.pinned_by || null,
      pinnedAt: row.pinned_at || null,
      isFlagged: Boolean(row.is_flagged),
      flagReason: row.flag_reason || null,
      isBookmarked: bookmarkedSet.has(row.id),
      reactions: reactionMap ? Array.from(reactionMap.values()) : [],
      createdAt: row.created_at,
      editedAt: row.edited_at || null,
    };
  });
}

async function fetchMessageRowsByIds(ids, client = null) {
  const executor = client ?? { query };
  const res = await executor.query(
    `SELECT m.id, m.conversation_id, m.dm_room_id, m.channel_id, m.thread_id,
            m.sender_id, m.content, m.body, m.message_type, m.metadata,
            m.is_tts, m.suppress_embeds,
            m.link_previews, m.attachments, m.sticker_id,
            m.source_channel_id, m.source_message_id,
            m.is_pinned, m.pinned_by, m.pinned_at,
            m.is_flagged, m.flag_reason, m.created_at, m.edited_at,
            u.full_name AS sender_name, u.username AS sender_username, u.avatar_url AS sender_avatar
     FROM messages m
     LEFT JOIN users u ON u.id = m.sender_id
     WHERE m.id = ANY($1::uuid[]) AND m.deleted_at IS NULL`,
    [ids]
  );
  return res.rows;
}

/**
 * Resolves whether `userId` can view (and optionally moderate) a given message.
 */
async function resolveMessageScope(userId, messageId, client = null) {
  const executor = client ?? { query };
  const res = await executor.query(
    `SELECT id, conversation_id, dm_room_id, channel_id, thread_id, sender_id,
            content, body, suppress_embeds, is_pinned
     FROM messages
     WHERE id = $1 AND deleted_at IS NULL`,
    [messageId]
  );
  if (res.rowCount === 0) {
    throw new AppError('Message not found.', 404, 'MESSAGE_NOT_FOUND');
  }
  const msg = res.rows[0];

  if (msg.thread_id) {
    const { thread, channelAccess } = await assertThreadAccess(
      userId,
      msg.thread_id,
      executor
    );
    return {
      msg,
      scope: 'thread',
      thread,
      channelAccess,
      roomName: `thread:${msg.thread_id}`,
    };
  }

  if (msg.channel_id) {
    const channelAccess = await resolveChannelAccess(
      userId,
      msg.channel_id,
      executor
    );
    return {
      msg,
      scope: 'channel',
      channelAccess,
      roomName: `channel:${msg.channel_id}`,
    };
  }

  const convId = msg.dm_room_id || msg.conversation_id;
  if (convId) {
    await assertParticipant(convId, userId, executor);
    return {
      msg,
      scope: 'conversation',
      conversationId: convId,
      roomName: `conversation:${convId}`,
    };
  }

  throw new AppError('Message scope could not be resolved.', 400, 'INVALID_MESSAGE');
}

// -----------------------------------------------------------------------------
// Channel & Thread Messages (List, Create, Edit, Delete)
// -----------------------------------------------------------------------------

export async function listChannelMessages(
  userId,
  channelId,
  { before = null, limit = 50 } = {}
) {
  await resolveChannelAccess(userId, channelId);
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const params = [channelId, safeLimit + 1];
  let beforeSql = '';
  if (before) {
    params.push(before);
    beforeSql = `AND m.created_at < $3`;
  }

  const res = await query(
    `SELECT m.id, m.conversation_id, m.dm_room_id, m.channel_id, m.thread_id,
            m.sender_id, m.content, m.body, m.message_type, m.metadata,
            m.is_tts, m.suppress_embeds,
            m.link_previews, m.attachments, m.sticker_id,
            m.source_channel_id, m.source_message_id,
            m.is_pinned, m.pinned_by, m.pinned_at,
            m.is_flagged, m.flag_reason, m.created_at, m.edited_at,
            u.full_name AS sender_name, u.username AS sender_username, u.avatar_url AS sender_avatar
     FROM messages m
     LEFT JOIN users u ON u.id = m.sender_id
     WHERE m.channel_id = $1
       AND m.thread_id IS NULL
       AND m.deleted_at IS NULL
       ${beforeSql}
     ORDER BY m.created_at DESC
     LIMIT $2`,
    params
  );

  const hasMore = res.rows.length > safeLimit;
  const sliced = (hasMore ? res.rows.slice(0, safeLimit) : res.rows).reverse();
  const messages = await hydrateMessages(sliced, userId);

  return { messages, hasMore };
}

export async function listThreadMessages(
  userId,
  threadId,
  { before = null, limit = 50 } = {}
) {
  const { thread } = await assertThreadAccess(userId, threadId);
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const params = [threadId, safeLimit + 1];
  let beforeSql = '';
  if (before) {
    params.push(before);
    beforeSql = `AND m.created_at < $3`;
  }

  const res = await query(
    `SELECT m.id, m.conversation_id, m.dm_room_id, m.channel_id, m.thread_id,
            m.sender_id, m.content, m.body, m.message_type, m.metadata,
            m.is_tts, m.suppress_embeds,
            m.link_previews, m.attachments, m.sticker_id,
            m.source_channel_id, m.source_message_id,
            m.is_pinned, m.pinned_by, m.pinned_at,
            m.is_flagged, m.flag_reason, m.created_at, m.edited_at,
            u.full_name AS sender_name, u.username AS sender_username, u.avatar_url AS sender_avatar
     FROM messages m
     LEFT JOIN users u ON u.id = m.sender_id
     WHERE m.thread_id = $1
       AND m.deleted_at IS NULL
       ${beforeSql}
     ORDER BY m.created_at DESC
     LIMIT $2`,
    params
  );

  const hasMore = res.rows.length > safeLimit;
  const sliced = (hasMore ? res.rows.slice(0, safeLimit) : res.rows).reverse();
  const messages = await hydrateMessages(sliced, userId);

  return { thread, messages, hasMore };
}

export async function createRichMessage(
  userId,
  {
    channelId = null,
    threadId = null,
    conversationId = null,
    content = '',
    isTts = false,
    suppressEmbeds = false,
    attachments = [],
    stickerId = null,
  }
) {
  const cleanContent = String(content || '').trim();
  const cleanAttachments = Array.isArray(attachments) ? attachments : [];

  if (!cleanContent && cleanAttachments.length === 0 && !stickerId) {
    throw new AppError(
      'Message must contain text, an attachment, or a sticker.',
      400,
      'EMPTY_MESSAGE'
    );
  }
  if (cleanContent.length > 4000) {
    throw new AppError(
      'Message content must be 4000 characters or fewer.',
      400,
      'MESSAGE_TOO_LONG'
    );
  }

  // Fetch link previews outside transaction so DB locks are never held on HTTP I/O
  const linkPreviews = await extractLinkPreviews(cleanContent, Boolean(suppressEmbeds));

  return withTransaction(async (client) => {
    let targetChannelId = channelId;
    let targetThreadId = threadId;
    let targetConvId = conversationId;
    let targetDmRoomId = null;
    let serverId = null;
    let channelType = null;
    let automodResult = { flagged: false, reason: null };

    if (targetThreadId) {
      const { thread, channelAccess } = await assertThreadAccess(
        userId,
        targetThreadId,
        client
      );
      if (!channelAccess.isMember) {
        throw new AppError('Join the server to reply in threads.', 403, 'NOT_SERVER_MEMBER');
      }
      assertPermission(channelAccess.permissions, 'send_messages', channelAccess.isOwner);
      const isMod =
        channelAccess.isOwner || Boolean(channelAccess.permissions.manage_threads);
      if (thread.is_locked && !isMod) {
        throw new AppError('This thread is locked.', 403, 'THREAD_LOCKED');
      }
      targetChannelId = thread.channel_id;
      serverId = channelAccess.channel.server_id;
      channelType = channelAccess.channel.type;

      automodResult = await evaluateAutomod({
        serverId,
        userId,
        content: cleanContent,
        permissions: channelAccess.permissions,
        client,
      });
    } else if (targetChannelId) {
      const channelAccess = await resolveChannelAccess(userId, targetChannelId, client);
      if (!channelAccess.isMember) {
        throw new AppError('Join this server to send messages.', 403, 'NOT_SERVER_MEMBER');
      }
      channelType = channelAccess.channel.type;
      serverId = channelAccess.channel.server_id;

      if (channelType === 'forum') {
        throw new AppError(
          'Forum channels organize discussions as posts/threads. Create or reply inside a thread.',
          400,
          'FORUM_REQUIRES_THREAD'
        );
      }

      if (channelType === 'announcement') {
        const canAnnounce =
          channelAccess.isOwner ||
          channelAccess.permissions.create_announcements ||
          channelAccess.permissions.manage_channels;
        if (!canAnnounce) {
          throw new AppError(
            'Missing create_announcements permission.',
            403,
            'MISSING_PERMISSION'
          );
        }
      } else {
        assertPermission(
          channelAccess.permissions,
          'send_messages',
          channelAccess.isOwner
        );
      }

      automodResult = await evaluateAutomod({
        serverId,
        userId,
        content: cleanContent,
        permissions: channelAccess.permissions,
        client,
      });
    } else if (targetConvId) {
      const conv = await assertParticipant(targetConvId, userId, client);
      if (conv.type === 'dm') targetDmRoomId = targetConvId;
    } else {
      throw new AppError(
        'A channelId, threadId, or conversationId is required.',
        400,
        'TARGET_REQUIRED'
      );
    }

    if (stickerId) {
      const stickerRes = await client.query(
        `SELECT id, server_id FROM stickers WHERE id = $1`,
        [stickerId]
      );
      if (stickerRes.rowCount === 0) {
        throw new AppError('Sticker not found.', 404, 'STICKER_NOT_FOUND');
      }
      const st = stickerRes.rows[0];
      if (st.server_id && st.server_id !== serverId) {
        throw new AppError(
          'Custom sticker belongs to another server.',
          403,
          'STICKER_FORBIDDEN'
        );
      }
    }

    const insertRes = await client.query(
      `INSERT INTO messages (
         conversation_id, dm_room_id, channel_id, thread_id, sender_id,
         body, content, is_tts, suppress_embeds, link_previews, attachments,
         sticker_id, is_flagged, flag_reason
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12, $13, $14)
       RETURNING id`,
      [
        targetConvId,
        targetDmRoomId,
        targetChannelId,
        targetThreadId,
        userId,
        cleanContent,
        cleanContent,
        Boolean(isTts),
        Boolean(suppressEmbeds),
        JSON.stringify(linkPreviews),
        JSON.stringify(cleanAttachments),
        stickerId,
        Boolean(automodResult.flagged),
        automodResult.reason || null,
      ]
    );
    const createdId = insertRes.rows[0].id;

    if (targetThreadId) {
      await client.query(
        `UPDATE threads
         SET last_activity_at = NOW(), is_archived = FALSE
         WHERE id = $1`,
        [targetThreadId]
      );
    }

    if (targetConvId) {
      await client.query(
        `UPDATE conversations SET last_message_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [targetConvId]
      );
      await client.query(
        `UPDATE conversation_participants SET last_read_at = NOW()
         WHERE conversation_id = $1 AND user_id = $2`,
        [targetConvId, userId]
      );
    }

    // Cross-post announcement messages to all following channels
    const crossPostedIds = [];
    if (channelType === 'announcement' && targetChannelId && !targetThreadId) {
      const followersRes = await client.query(
        `SELECT target_channel_id FROM channel_followers WHERE source_channel_id = $1`,
        [targetChannelId]
      );
      for (const f of followersRes.rows) {
        const cpRes = await client.query(
          `INSERT INTO messages (
             channel_id, sender_id, body, content, is_tts, suppress_embeds,
             link_previews, attachments, sticker_id, source_channel_id, source_message_id
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)
           RETURNING id`,
          [
            f.target_channel_id,
            userId,
            cleanContent,
            cleanContent,
            Boolean(isTts),
            Boolean(suppressEmbeds),
            JSON.stringify(linkPreviews),
            JSON.stringify(cleanAttachments),
            stickerId,
            targetChannelId,
            createdId,
          ]
        );
        crossPostedIds.push(cpRes.rows[0].id);
      }
    }

    const allIds = [createdId, ...crossPostedIds];
    const rows = await fetchMessageRowsByIds(allIds, client);
    const hydrated = await hydrateMessages(rows, userId, client);

    const primary = hydrated.find((m) => m.id === createdId);
    const crossPosted = hydrated.filter((m) => m.id !== createdId);

    return {
      message: primary,
      crossPosted,
      serverId,
    };
  });
}

export async function editRichMessage(userId, messageId, { content, suppressEmbeds }) {
  const { msg, roomName, channelAccess } = await resolveMessageScope(userId, messageId);
  if (msg.sender_id !== userId) {
    throw new AppError('You can only edit your own messages.', 403, 'FORBIDDEN');
  }

  const nextContent =
    content !== undefined ? String(content).trim() : msg.content || msg.body;
  const nextSuppress =
    suppressEmbeds !== undefined ? Boolean(suppressEmbeds) : Boolean(msg.suppress_embeds);

  if (channelAccess) {
    await evaluateAutomod({
      serverId: channelAccess.channel.server_id,
      userId,
      content: nextContent,
      permissions: channelAccess.permissions,
    });
  }

  const previews = await extractLinkPreviews(nextContent, nextSuppress);

  await query(
    `UPDATE messages
     SET content = $2,
         body = $2,
         suppress_embeds = $3,
         link_previews = $4::jsonb,
         edited_at = NOW()
     WHERE id = $1`,
    [messageId, nextContent, nextSuppress, JSON.stringify(previews)]
  );

  const rows = await fetchMessageRowsByIds([messageId]);
  const [message] = await hydrateMessages(rows, userId);
  return { message, roomName };
}

export async function deleteRichMessage(userId, messageId) {
  const { msg, roomName, channelAccess } = await resolveMessageScope(userId, messageId);
  const isSender = msg.sender_id === userId;
  const isMod = Boolean(
    channelAccess &&
      (channelAccess.isOwner || channelAccess.permissions.manage_messages)
  );

  if (!isSender && !isMod) {
    throw new AppError(
      'You do not have permission to delete this message.',
      403,
      'FORBIDDEN'
    );
  }

  await query(`UPDATE messages SET deleted_at = NOW() WHERE id = $1`, [messageId]);
  return { deleted: true, messageId, roomName };
}

// -----------------------------------------------------------------------------
// Pins
// -----------------------------------------------------------------------------

export async function listPinnedMessages(userId, { channelId, threadId, conversationId }) {
  let whereSql = '';
  let param = null;

  if (threadId) {
    await assertThreadAccess(userId, threadId);
    whereSql = `m.thread_id = $1`;
    param = threadId;
  } else if (channelId) {
    await resolveChannelAccess(userId, channelId);
    whereSql = `m.channel_id = $1 AND m.thread_id IS NULL`;
    param = channelId;
  } else if (conversationId) {
    await assertParticipant(conversationId, userId);
    whereSql = `(m.conversation_id = $1 OR m.dm_room_id = $1)`;
    param = conversationId;
  } else {
    throw new AppError('Target room ID required.', 400, 'TARGET_REQUIRED');
  }

  const res = await query(
    `SELECT m.id, m.conversation_id, m.dm_room_id, m.channel_id, m.thread_id,
            m.sender_id, m.content, m.body, m.message_type, m.metadata,
            m.is_tts, m.suppress_embeds,
            m.link_previews, m.attachments, m.sticker_id,
            m.source_channel_id, m.source_message_id,
            m.is_pinned, m.pinned_by, m.pinned_at,
            m.is_flagged, m.flag_reason, m.created_at, m.edited_at,
            u.full_name AS sender_name, u.username AS sender_username, u.avatar_url AS sender_avatar
     FROM messages m
     LEFT JOIN users u ON u.id = m.sender_id
     WHERE ${whereSql}
       AND m.is_pinned = TRUE
       AND m.deleted_at IS NULL
     ORDER BY m.pinned_at DESC NULLS LAST, m.created_at DESC`,
    [param]
  );

  return hydrateMessages(res.rows, userId);
}

export async function setMessagePinState(userId, messageId, pinned) {
  const { channelAccess, roomName } = await resolveMessageScope(userId, messageId);
  if (channelAccess) {
    if (!channelAccess.isMember) {
      throw new AppError('Not a server member.', 403, 'NOT_SERVER_MEMBER');
    }
    const canPin =
      channelAccess.isOwner ||
      channelAccess.permissions.pin_messages ||
      channelAccess.permissions.manage_messages;
    if (!canPin) {
      throw new AppError('Missing pin_messages permission.', 403, 'MISSING_PERMISSION');
    }
  }

  await query(
    `UPDATE messages
     SET is_pinned = $2,
         pinned_by = $3,
         pinned_at = $4
     WHERE id = $1`,
    [messageId, Boolean(pinned), pinned ? userId : null, pinned ? new Date() : null]
  );

  const rows = await fetchMessageRowsByIds([messageId]);
  const [message] = await hydrateMessages(rows, userId);
  return { message, roomName };
}

// -----------------------------------------------------------------------------
// Reactions & Super Reactions
// -----------------------------------------------------------------------------

export async function getMessageReactions(userId, messageId) {
  await resolveMessageScope(userId, messageId);
  const rows = await fetchMessageRowsByIds([messageId]);
  const [hydrated] = await hydrateMessages(rows, userId);
  return hydrated?.reactions || [];
}

export async function addReaction(userId, messageId, { emoji, isSuper = false }) {
  const { channelAccess, roomName } = await resolveMessageScope(userId, messageId);
  if (channelAccess && !channelAccess.isMember) {
    throw new AppError('Join the server to react to messages.', 403, 'NOT_SERVER_MEMBER');
  }

  await query(
    `INSERT INTO message_reactions (message_id, user_id, emoji, is_super)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (message_id, user_id, emoji, is_super) DO NOTHING`,
    [messageId, userId, emoji.trim(), Boolean(isSuper)]
  );

  const rows = await fetchMessageRowsByIds([messageId]);
  const [hydrated] = await hydrateMessages(rows, userId);
  return {
    messageId,
    reactions: hydrated?.reactions || [],
    roomName,
  };
}

export async function removeReaction(
  actorId,
  messageId,
  { emoji, isSuper = false, targetUserId = null }
) {
  const { channelAccess, roomName } = await resolveMessageScope(actorId, messageId);
  const userToDelete = targetUserId || actorId;

  if (userToDelete !== actorId) {
    const isMod = Boolean(
      channelAccess &&
        (channelAccess.isOwner || channelAccess.permissions.manage_messages)
    );
    if (!isMod) {
      throw new AppError(
        'Missing manage_messages permission to remove another user reaction.',
        403,
        'MISSING_PERMISSION'
      );
    }
  }

  await query(
    `DELETE FROM message_reactions
     WHERE message_id = $1
       AND user_id = $2
       AND emoji = $3
       AND is_super = $4`,
    [messageId, userToDelete, emoji.trim(), Boolean(isSuper)]
  );

  const rows = await fetchMessageRowsByIds([messageId]);
  const [hydrated] = await hydrateMessages(rows, actorId);
  return {
    messageId,
    reactions: hydrated?.reactions || [],
    roomName,
  };
}

// -----------------------------------------------------------------------------
// Bookmarks & Reminders
// -----------------------------------------------------------------------------

export async function listBookmarks(userId) {
  const res = await query(
    `SELECT b.id, b.user_id, b.message_id, b.reminder_at, b.reminder_sent, b.note, b.created_at
     FROM bookmarks b
     JOIN messages m ON m.id = b.message_id AND m.deleted_at IS NULL
     WHERE b.user_id = $1
     ORDER BY b.created_at DESC`,
    [userId]
  );

  const msgIds = res.rows.map((r) => r.message_id);
  const msgRows = msgIds.length > 0 ? await fetchMessageRowsByIds(msgIds) : [];
  const hydrated = await hydrateMessages(msgRows, userId);
  const msgMap = new Map(hydrated.map((m) => [m.id, m]));

  return res.rows.map((b) => ({
    id: b.id,
    messageId: b.message_id,
    reminderAt: b.reminder_at,
    reminderSent: Boolean(b.reminder_sent),
    note: b.note || '',
    createdAt: b.created_at,
    message: msgMap.get(b.message_id) || null,
  }));
}

export async function upsertBookmark(
  userId,
  messageId,
  { reminderAt = null, note = '' }
) {
  await resolveMessageScope(userId, messageId);
  const res = await query(
    `INSERT INTO bookmarks (user_id, message_id, reminder_at, reminder_sent, note)
     VALUES ($1, $2, $3, FALSE, $4)
     ON CONFLICT (user_id, message_id) DO UPDATE
       SET reminder_at = EXCLUDED.reminder_at,
           reminder_sent = CASE
             WHEN EXCLUDED.reminder_at IS DISTINCT FROM bookmarks.reminder_at THEN FALSE
             ELSE bookmarks.reminder_sent
           END,
           note = EXCLUDED.note
     RETURNING id, user_id, message_id, reminder_at, reminder_sent, note, created_at`,
    [userId, messageId, reminderAt ? new Date(reminderAt) : null, String(note || '').trim()]
  );
  return res.rows[0];
}

export async function deleteBookmark(userId, bookmarkIdOrMessageId) {
  const res = await query(
    `DELETE FROM bookmarks
     WHERE user_id = $1 AND (id = $2 OR message_id = $2)
     RETURNING id`,
    [userId, bookmarkIdOrMessageId]
  );
  if (res.rowCount === 0) {
    throw new AppError('Bookmark not found.', 404, 'BOOKMARK_NOT_FOUND');
  }
  return { deleted: true, id: res.rows[0].id };
}

export async function processDueBookmarkReminders(io = null, userIdFilter = null) {
  const params = [];
  let userClause = '';
  if (userIdFilter) {
    params.push(userIdFilter);
    userClause = `AND b.user_id = $1`;
  }

  const dueRes = await query(
    `UPDATE bookmarks b
     SET reminder_sent = TRUE
     FROM messages m
     WHERE b.message_id = m.id
       AND m.deleted_at IS NULL
       AND b.reminder_at IS NOT NULL
       AND b.reminder_at <= NOW()
       AND b.reminder_sent = FALSE
       ${userClause}
     RETURNING b.id, b.user_id, b.message_id, b.reminder_at, b.note,
               COALESCE(NULLIF(m.content, ''), m.body) AS message_preview,
               m.channel_id, m.thread_id, m.conversation_id`,
    params
  );

  if (io && dueRes.rows.length > 0) {
    for (const r of dueRes.rows) {
      io.to(`user:${r.user_id}`).emit('bookmark:reminder', {
        bookmarkId: r.id,
        messageId: r.message_id,
        reminderAt: r.reminder_at,
        note: r.note || '',
        messagePreview: (r.message_preview || '').slice(0, 180),
        channelId: r.channel_id,
        threadId: r.thread_id,
        conversationId: r.conversation_id,
      });
    }
  }

  return dueRes.rows;
}

// -----------------------------------------------------------------------------
// Stickers
// -----------------------------------------------------------------------------

export async function listStickers(userId, { serverId = null, q = '' } = {}) {
  if (serverId) {
    const access = await resolveServerMembership(userId, serverId);
    if (!access.isMember && !access.server.is_discoverable) {
      throw new AppError('Server access denied.', 403, 'FORBIDDEN');
    }
  }

  const params = [];
  const where = [];

  if (serverId) {
    params.push(serverId);
    where.push(`(s.server_id IS NULL OR s.server_id = $${params.length})`);
  } else {
    where.push(`s.server_id IS NULL`);
  }

  if (q.trim()) {
    params.push(`%${q.trim()}%`);
    const idx = params.length;
    where.push(
      `(s.name ILIKE $${idx} OR EXISTS (SELECT 1 FROM unnest(s.keywords) kw WHERE kw ILIKE $${idx}))`
    );
  }

  const res = await query(
    `SELECT id, server_id, name, keywords, image_url, created_by, created_at
     FROM stickers s
     WHERE ${where.join(' AND ')}
     ORDER BY (s.server_id IS NULL) ASC, s.created_at ASC`,
    params
  );

  return res.rows.map((r) => ({
    id: r.id,
    serverId: r.server_id,
    name: r.name,
    keywords: r.keywords || [],
    imageUrl: r.image_url,
    createdAt: r.created_at,
  }));
}

export async function createServerSticker(
  userId,
  serverId,
  { name, keywords = [], imageUrl }
) {
  const access = await resolveServerMembership(userId, serverId);
  if (!access.isMember) {
    throw new AppError('Not a server member.', 403, 'NOT_SERVER_MEMBER');
  }
  assertPermission(access.permissions, 'manage_channels', access.isOwner);

  const cleanKeywords = Array.from(
    new Set(keywords.map((k) => String(k).trim().toLowerCase()).filter(Boolean))
  );

  const res = await query(
    `INSERT INTO stickers (server_id, name, keywords, image_url, created_by)
     VALUES ($1, $2, $3::text[], $4, $5)
     RETURNING id, server_id, name, keywords, image_url, created_at`,
    [serverId, name.trim(), cleanKeywords, imageUrl.trim(), userId]
  );
  const r = res.rows[0];
  return {
    id: r.id,
    serverId: r.server_id,
    name: r.name,
    keywords: r.keywords || [],
    imageUrl: r.image_url,
    createdAt: r.created_at,
  };
}

export async function deleteServerSticker(userId, serverId, stickerId) {
  const access = await resolveServerMembership(userId, serverId);
  if (!access.isMember) {
    throw new AppError('Not a server member.', 403, 'NOT_SERVER_MEMBER');
  }
  assertPermission(access.permissions, 'manage_channels', access.isOwner);

  await query(`DELETE FROM stickers WHERE id = $1 AND server_id = $2`, [
    stickerId,
    serverId,
  ]);
  return { deleted: true, stickerId };
}

// -----------------------------------------------------------------------------
// Native Polls
// -----------------------------------------------------------------------------

export async function createPollMessage(
  userId,
  {
    channelId = null,
    threadId = null,
    conversationId = null,
    question,
    options,
    allowMultiselect = false,
    expiresInHours = 24,
  }
) {
  const hours = Math.min(Math.max(Number(expiresInHours) || 24, 1), 168);
  const expiresAt = new Date(Date.now() + hours * 3600 * 1000);

  return withTransaction(async (client) => {
    let targetChannelId = channelId;
    let targetThreadId = threadId;
    let targetConvId = conversationId;
    let targetDmRoomId = null;
    let roomName = '';

    if (targetThreadId) {
      const { thread, channelAccess } = await assertThreadAccess(
        userId,
        targetThreadId,
        client
      );
      if (!channelAccess.isMember) {
        throw new AppError('Join the server to create polls.', 403, 'NOT_SERVER_MEMBER');
      }
      assertPermission(channelAccess.permissions, 'send_messages', channelAccess.isOwner);
      if (thread.is_locked && !channelAccess.isOwner && !channelAccess.permissions.manage_threads) {
        throw new AppError('Thread is locked.', 403, 'THREAD_LOCKED');
      }
      targetChannelId = thread.channel_id;
      roomName = `thread:${targetThreadId}`;
    } else if (targetChannelId) {
      const channelAccess = await resolveChannelAccess(userId, targetChannelId, client);
      if (!channelAccess.isMember) {
        throw new AppError('Join the server to create polls.', 403, 'NOT_SERVER_MEMBER');
      }
      if (channelAccess.channel.type === 'forum') {
        throw new AppError('Create polls inside a forum thread.', 400, 'FORUM_REQUIRES_THREAD');
      }
      assertPermission(channelAccess.permissions, 'send_messages', channelAccess.isOwner);
      roomName = `channel:${targetChannelId}`;
    } else if (targetConvId) {
      const conv = await assertParticipant(targetConvId, userId, client);
      if (conv.type === 'dm') targetDmRoomId = targetConvId;
      roomName = `conversation:${targetConvId}`;
    } else {
      throw new AppError(
        'channelId, threadId, or conversationId is required.',
        400,
        'TARGET_REQUIRED'
      );
    }

    const msgRes = await client.query(
      `INSERT INTO messages (
         conversation_id, dm_room_id, channel_id, thread_id, sender_id, body, content
       )
       VALUES ($1, $2, $3, $4, $5, $6, $6)
       RETURNING id`,
      [targetConvId, targetDmRoomId, targetChannelId, targetThreadId, userId, question.trim()]
    );
    const messageId = msgRes.rows[0].id;

    const pollRes = await client.query(
      `INSERT INTO polls (
         message_id, channel_id, thread_id, conversation_id, created_by,
         question, allow_multiselect, expires_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        messageId,
        targetChannelId,
        targetThreadId,
        targetConvId,
        userId,
        question.trim(),
        Boolean(allowMultiselect),
        expiresAt,
      ]
    );
    const pollId = pollRes.rows[0].id;

    for (let i = 0; i < options.length; i += 1) {
      const opt = options[i];
      await client.query(
        `INSERT INTO poll_options (poll_id, position, emoji, label)
         VALUES ($1, $2, $3, $4)`,
        [pollId, i, opt.emoji ? String(opt.emoji).trim() : null, opt.label.trim()]
      );
    }

    if (targetThreadId) {
      await client.query(
        `UPDATE threads SET last_activity_at = NOW(), is_archived = FALSE WHERE id = $1`,
        [targetThreadId]
      );
    }

    const rows = await fetchMessageRowsByIds([messageId], client);
    const [message] = await hydrateMessages(rows, userId, client);
    return { message, roomName };
  });
}

export async function votePoll(userId, pollId, optionIds = []) {
  return withTransaction(async (client) => {
    const pollRes = await client.query(
      `SELECT id, message_id, channel_id, thread_id, conversation_id,
              allow_multiselect, expires_at, closed_at
       FROM polls
       WHERE id = $1`,
      [pollId]
    );
    if (pollRes.rowCount === 0) {
      throw new AppError('Poll not found.', 404, 'POLL_NOT_FOUND');
    }
    const poll = pollRes.rows[0];

    const { roomName, channelAccess } = await resolveMessageScope(
      userId,
      poll.message_id,
      client
    );
    if (channelAccess && !channelAccess.isMember) {
      throw new AppError('Join the server to vote in polls.', 403, 'NOT_SERVER_MEMBER');
    }

    const now = new Date();
    if (poll.closed_at || new Date(poll.expires_at) <= now) {
      await client.query(
        `UPDATE polls SET closed_at = COALESCE(closed_at, expires_at) WHERE id = $1`,
        [pollId]
      );
      throw new AppError('This poll has expired and is now closed.', 400, 'POLL_EXPIRED');
    }

    const uniqueIds = Array.from(new Set(optionIds));
    if (!poll.allow_multiselect && uniqueIds.length > 1) {
      throw new AppError(
        'This poll only allows selecting a single option.',
        400,
        'SINGLE_CHOICE_ONLY'
      );
    }

    if (uniqueIds.length > 0) {
      const validOpts = await client.query(
        `SELECT id FROM poll_options WHERE poll_id = $1 AND id = ANY($2::uuid[])`,
        [pollId, uniqueIds]
      );
      if (validOpts.rowCount !== uniqueIds.length) {
        throw new AppError('Invalid poll option selected.', 400, 'INVALID_POLL_OPTION');
      }
    }

    await client.query(
      `DELETE FROM poll_votes WHERE poll_id = $1 AND user_id = $2`,
      [pollId, userId]
    );

    for (const optId of uniqueIds) {
      await client.query(
        `INSERT INTO poll_votes (poll_id, option_id, user_id)
         VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`,
        [pollId, optId, userId]
      );
    }

    const rows = await fetchMessageRowsByIds([poll.message_id], client);
    const [message] = await hydrateMessages(rows, userId, client);
    return {
      poll: message.poll,
      messageId: poll.message_id,
      roomName,
    };
  });
}

export async function getPollById(userId, pollId) {
  const pollRes = await query(
    `SELECT id, message_id, expires_at, closed_at FROM polls WHERE id = $1`,
    [pollId]
  );
  if (pollRes.rowCount === 0) {
    throw new AppError('Poll not found.', 404, 'POLL_NOT_FOUND');
  }
  const poll = pollRes.rows[0];
  await resolveMessageScope(userId, poll.message_id);

  if (!poll.closed_at && new Date(poll.expires_at) <= new Date()) {
    await query(`UPDATE polls SET closed_at = expires_at WHERE id = $1`, [pollId]);
  }

  const rows = await fetchMessageRowsByIds([poll.message_id]);
  const [message] = await hydrateMessages(rows, userId);
  return message.poll;
}

// -----------------------------------------------------------------------------
// PostgreSQL Search (Channel / Thread / DM / Full Server)
// -----------------------------------------------------------------------------

export async function searchMessages(
  userId,
  {
    serverId = null,
    channelId = null,
    threadId = null,
    conversationId = null,
    q = '',
    senderId = null,
    hasFile = false,
    limit = 30,
    offset = 0,
  }
) {
  const params = [];
  const where = [`m.deleted_at IS NULL`];

  if (threadId) {
    await assertThreadAccess(userId, threadId);
    params.push(threadId);
    where.push(`m.thread_id = $${params.length}`);
  } else if (channelId && !serverId) {
    await resolveChannelAccess(userId, channelId);
    params.push(channelId);
    where.push(`m.channel_id = $${params.length}`);
  } else if (conversationId) {
    await assertParticipant(conversationId, userId);
    params.push(conversationId);
    where.push(`(m.conversation_id = $${params.length} OR m.dm_room_id = $${params.length})`);
  } else if (serverId) {
    const access = await resolveServerMembership(userId, serverId);
    if (!access.isMember) {
      throw new AppError('Join the server to search messages.', 403, 'NOT_SERVER_MEMBER');
    }
    params.push(serverId);
    const sIdx = params.length;
    params.push(userId);
    const uIdx = params.length;

    const canManageThreads =
      access.isOwner || Boolean(access.permissions.manage_threads);

    where.push(
      `EXISTS (
         SELECT 1 FROM channels ch
         WHERE ch.id = m.channel_id AND ch.server_id = $${sIdx}
       )`
    );
    if (!canManageThreads) {
      where.push(
        `(m.thread_id IS NULL OR EXISTS (
           SELECT 1 FROM threads t
           WHERE t.id = m.thread_id
             AND (
               t.is_private = FALSE
               OR t.created_by = $${uIdx}
               OR EXISTS (
                 SELECT 1 FROM thread_members tm
                 WHERE tm.thread_id = t.id AND tm.user_id = $${uIdx}
               )
             )
         ))`
      );
    }
    if (channelId) {
      params.push(channelId);
      where.push(`m.channel_id = $${params.length}`);
    }
  } else {
    throw new AppError('A search scope (serverId, channelId, threadId, or conversationId) is required.', 400, 'SCOPE_REQUIRED');
  }

  if (q && q.trim()) {
    const term = q.trim();
    params.push(term);
    const tsIdx = params.length;
    params.push(`%${term}%`);
    const likeIdx = params.length;
    where.push(
      `(to_tsvector('english', COALESCE(NULLIF(m.content, ''), m.body, '')) @@ plainto_tsquery('english', $${tsIdx})
        OR COALESCE(NULLIF(m.content, ''), m.body, '') ILIKE $${likeIdx})`
    );
  }

  if (senderId) {
    params.push(senderId);
    where.push(`m.sender_id = $${params.length}`);
  }

  if (hasFile) {
    where.push(`jsonb_array_length(COALESCE(m.attachments, '[]'::jsonb)) > 0`);
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
  const safeOffset = Math.max(Number(offset) || 0, 0);
  params.push(safeLimit);
  const limitIdx = params.length;
  params.push(safeOffset);
  const offsetIdx = params.length;

  const res = await query(
    `SELECT m.id, m.conversation_id, m.dm_room_id, m.channel_id, m.thread_id,
            m.sender_id, m.content, m.body, m.message_type, m.metadata,
            m.is_tts, m.suppress_embeds,
            m.link_previews, m.attachments, m.sticker_id,
            m.source_channel_id, m.source_message_id,
            m.is_pinned, m.pinned_by, m.pinned_at,
            m.is_flagged, m.flag_reason, m.created_at, m.edited_at,
            u.full_name AS sender_name, u.username AS sender_username, u.avatar_url AS sender_avatar
     FROM messages m
     LEFT JOIN users u ON u.id = m.sender_id
     WHERE ${where.join(' AND ')}
     ORDER BY m.created_at DESC
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    params
  );

  const results = await hydrateMessages(res.rows, userId);
  return {
    results,
    count: results.length,
  };
}

// -----------------------------------------------------------------------------
// Channel AI / Extractive Summaries (Latest 50-100 Messages)
// -----------------------------------------------------------------------------

function buildDeterministicSummary(channelName, rows) {
  if (rows.length === 0) {
    return {
      mode: 'extractive',
      summary: `No recent messages in #${channelName} to summarize yet.`,
      topics: [],
      decisions: [],
      participants: [],
      messageCount: 0,
      timeRange: null,
    };
  }

  const participantMap = new Map();
  const wordCounts = new Map();
  const decisions = [];
  const decisionPattern =
    /\b(decided|agreed|agree|let's|lets|will use|we should|confirmed|approved|going with|plan to|ship|resolved)\b/i;

  for (const r of rows) {
    const name = r.sender_name || 'Member';
    const key = r.sender_id || name;
    if (!participantMap.has(key)) {
      participantMap.set(key, {
        id: r.sender_id,
        fullName: name,
        username: r.sender_username || '',
        messageCount: 0,
      });
    }
    participantMap.get(key).messageCount += 1;

    const text = (r.content || r.body || '').trim();
    if (!text) continue;

    if (decisionPattern.test(text) && decisions.length < 5) {
      decisions.push(`${name}: ${text.slice(0, 180)}`);
    }

    const tokens = text
      .toLowerCase()
      .replace(/https?:\/\/\S+/g, ' ')
      .match(/[a-z0-9_#-]{3,}/g);
    if (tokens) {
      for (const tok of tokens) {
        if (STOPWORDS.has(tok)) continue;
        wordCounts.set(tok, (wordCounts.get(tok) || 0) + 1);
      }
    }
  }

  const topics = Array.from(wordCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([word]) => word);

  const participants = Array.from(participantMap.values()).sort(
    (a, b) => b.messageCount - a.messageCount
  );

  const firstAt = rows[0].created_at;
  const lastAt = rows[rows.length - 1].created_at;
  const topNames = participants
    .slice(0, 3)
    .map((p) => p.fullName)
    .join(', ');
  const topicText = topics.length > 0 ? topics.slice(0, 4).join(', ') : 'general updates';

  const summary = `Summarized ${rows.length} recent messages in #${channelName} involving ${topNames || 'members'}. Key topics centered around ${topicText}.${
    decisions.length > 0
      ? ` ${decisions.length} key decision or action note(s) were surfaced.`
      : ''
  }`;

  return {
    mode: 'extractive',
    summary,
    topics,
    decisions,
    participants,
    messageCount: rows.length,
    timeRange: { from: firstAt, to: lastAt },
  };
}

async function tryGeminiSummary(channelName, rows, deterministic) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || rows.length === 0) return null;

  const transcript = rows
    .map((r) => `${r.sender_name || 'Member'}: ${(r.content || r.body || '').slice(0, 300)}`)
    .join('\n');

  const prompt = `Summarize this #${channelName} chat transcript concisely. Return strict JSON with keys: "summary" (2-3 sentences), "topics" (array of up to 5 short strings), "decisions" (array of up to 5 short strings of decisions or action items).\n\nTranscript:\n${transcript}`;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        }),
      }
    );
    if (!response.ok) return null;
    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;
    const parsed = JSON.parse(rawText);
    return {
      mode: 'gemini',
      summary: typeof parsed.summary === 'string' ? parsed.summary : deterministic.summary,
      topics: Array.isArray(parsed.topics) ? parsed.topics.slice(0, 6) : deterministic.topics,
      decisions: Array.isArray(parsed.decisions)
        ? parsed.decisions.slice(0, 6)
        : deterministic.decisions,
      participants: deterministic.participants,
      messageCount: deterministic.messageCount,
      timeRange: deterministic.timeRange,
    };
  } catch {
    return null;
  }
}

export async function summarizeChannelMessages(userId, channelId, limit = 80) {
  const access = await resolveChannelAccess(userId, channelId);
  const safeLimit = Math.min(Math.max(Number(limit) || 80, 10), 100);

  const res = await query(
    `SELECT m.id, m.sender_id, m.content, m.body, m.created_at,
            u.full_name AS sender_name, u.username AS sender_username
     FROM messages m
     LEFT JOIN users u ON u.id = m.sender_id
     WHERE m.channel_id = $1
       AND m.thread_id IS NULL
       AND m.deleted_at IS NULL
     ORDER BY m.created_at DESC
     LIMIT $2`,
    [channelId, safeLimit]
  );

  const chronological = res.rows.slice().reverse();
  const deterministic = buildDeterministicSummary(access.channel.name, chronological);
  const aiSummary = await tryGeminiSummary(
    access.channel.name,
    chronological,
    deterministic
  );

  return aiSummary || deterministic;
}
