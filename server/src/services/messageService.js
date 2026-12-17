import { query, withTransaction } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { ensureDmConversation } from './discoverService.js';

export async function assertParticipant(conversationId, userId, client = null) {
  const executor = client ?? { query };
  const res = await executor.query(
    `SELECT c.id, c.type, c.circle_id, c.dm_key, cp.last_read_at
     FROM conversations c
     JOIN conversation_participants cp
       ON cp.conversation_id = c.id AND cp.user_id = $2
     WHERE c.id = $1`,
    [conversationId, userId]
  );

  if (res.rowCount === 0) {
    throw new AppError(
      'Conversation not found or access denied.',
      404,
      'CONVERSATION_NOT_FOUND'
    );
  }
  return res.rows[0];
}

function formatConversationSummary(row) {
  const isCircle = row.type === 'circle';
  return {
    id: row.id,
    type: row.type,
    title: isCircle ? row.circle_name : row.peer_name || 'Direct Message',
    circleId: row.circle_id || null,
    topic: row.circle_topic || null,
    memberCount: row.circle_member_count != null ? Number(row.circle_member_count) : null,
    peer: isCircle
      ? null
      : {
          id: row.peer_id,
          fullName: row.peer_name || 'Peer',
          college: row.peer_college || '',
          city: row.peer_city || '',
          avatarUrl: row.peer_avatar || null,
          isOnline: Boolean(row.peer_online),
          lastSeenAt: row.peer_last_seen_at || null,
        },
    lastMessage: row.last_message_id
      ? {
          id: row.last_message_id,
          body: row.last_message_body,
          senderId: row.last_message_sender_id,
          senderName: row.last_message_sender_name || 'Member',
          createdAt: row.last_message_created_at,
        }
      : null,
    unreadCount: Number(row.unread_count ?? 0),
    lastActivityAt: row.last_message_created_at || row.last_message_at || row.created_at,
  };
}

export async function listUserConversations(userId) {
  const res = await query(
    `SELECT c.id, c.type, c.circle_id, c.last_message_at, c.created_at,
            cir.name AS circle_name, cir.topic AS circle_topic,
            (
              SELECT COUNT(*)::int FROM circle_members cm WHERE cm.circle_id = cir.id
            ) AS circle_member_count,
            peer.id AS peer_id, peer.full_name AS peer_name,
            peer.college AS peer_college, peer.city AS peer_city,
            peer.avatar_url AS peer_avatar, peer.is_online AS peer_online,
            peer.last_seen_at AS peer_last_seen_at,
            last_msg.id AS last_message_id,
            last_msg.body AS last_message_body,
            last_msg.sender_id AS last_message_sender_id,
            sender.full_name AS last_message_sender_name,
            last_msg.created_at AS last_message_created_at,
            (
              SELECT COUNT(*)::int
              FROM messages m2
              WHERE m2.conversation_id = c.id
                AND m2.deleted_at IS NULL
                AND m2.sender_id <> $1
                AND m2.created_at > cp_me.last_read_at
            ) AS unread_count
     FROM conversation_participants cp_me
     JOIN conversations c ON c.id = cp_me.conversation_id
     LEFT JOIN circles cir ON cir.id = c.circle_id
     LEFT JOIN LATERAL (
       SELECT u.id, u.full_name, u.college, u.city, u.avatar_url, u.is_online, u.last_seen_at
       FROM conversation_participants cp_other
       JOIN users u ON u.id = cp_other.user_id
       WHERE cp_other.conversation_id = c.id AND cp_other.user_id <> $1
       LIMIT 1
     ) peer ON c.type = 'dm'
     LEFT JOIN LATERAL (
       SELECT m.id, m.body, m.sender_id, m.created_at
       FROM messages m
       WHERE m.conversation_id = c.id AND m.deleted_at IS NULL
       ORDER BY m.created_at DESC
       LIMIT 1
     ) last_msg ON TRUE
     LEFT JOIN users sender ON sender.id = last_msg.sender_id
     WHERE cp_me.user_id = $1
     ORDER BY COALESCE(last_msg.created_at, c.last_message_at, c.created_at) DESC`,
    [userId]
  );

  return res.rows.map(formatConversationSummary);
}

export async function getConversationSummaryById(conversationId, userId) {
  const conversations = await listUserConversations(userId);
  const found = conversations.find((c) => c.id === conversationId);
  if (!found) {
    throw new AppError('Conversation not found.', 404, 'CONVERSATION_NOT_FOUND');
  }
  return found;
}

export async function getOrCreateDmConversation(userId, peerId) {
  if (userId === peerId) {
    throw new AppError('Cannot start a direct message with yourself.', 400, 'SELF_DM');
  }

  const conversationId = await withTransaction(async (client) => {
    const peerRes = await client.query(`SELECT id FROM users WHERE id = $1`, [peerId]);
    if (peerRes.rowCount === 0) {
      throw new AppError('Recipient user not found.', 404, 'USER_NOT_FOUND');
    }

    return ensureDmConversation(client, userId, peerId);
  });

  return getConversationSummaryById(conversationId, userId);
}

export async function getOrCreateCircleConversation(userId, circleId) {
  const conversationId = await withTransaction(async (client) => {
    const memberCheck = await client.query(
      `SELECT 1 FROM circle_members WHERE circle_id = $1 AND user_id = $2`,
      [circleId, userId]
    );
    if (memberCheck.rowCount === 0) {
      throw new AppError(
        'Join this circle before opening its channel.',
        403,
        'NOT_CIRCLE_MEMBER'
      );
    }

    const convRes = await client.query(
      `INSERT INTO conversations (type, circle_id)
       VALUES ('circle', $1)
       ON CONFLICT (circle_id) DO UPDATE SET circle_id = EXCLUDED.circle_id
       RETURNING id`,
      [circleId]
    );
    const convId = convRes.rows[0].id;

    await client.query(
      `INSERT INTO conversation_participants (conversation_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT (conversation_id, user_id) DO NOTHING`,
      [convId, userId]
    );

    return convId;
  });

  return getConversationSummaryById(conversationId, userId);
}

export async function getConversationMessages(
  conversationId,
  userId,
  { before = null, limit = 40 } = {}
) {
  await assertParticipant(conversationId, userId);

  const safeLimit = Math.min(Math.max(Number(limit) || 40, 1), 100);
  const params = [conversationId, safeLimit + 1];
  let beforeClause = '';

  if (before) {
    params.push(before);
    beforeClause = `AND m.created_at < $3`;
  }

  const res = await query(
    `SELECT m.id, m.conversation_id, m.sender_id,
            COALESCE(NULLIF(m.content, ''), m.body) AS body,
            m.message_type, m.metadata,
            m.created_at, m.edited_at,
            u.full_name AS sender_name, u.avatar_url AS sender_avatar
     FROM messages m
     LEFT JOIN users u ON u.id = m.sender_id
     WHERE m.conversation_id = $1
       AND m.deleted_at IS NULL
       ${beforeClause}
     ORDER BY m.created_at DESC
     LIMIT $2`,
    params
  );

  const hasMore = res.rows.length > safeLimit;
  const sliced = hasMore ? res.rows.slice(0, safeLimit) : res.rows;
  const messages = sliced
    .reverse()
    .map((row) => ({
      id: row.id,
      conversationId: row.conversation_id,
      senderId: row.sender_id,
      senderName: row.sender_name || 'Member',
      senderAvatar: row.sender_avatar || null,
      body: row.body,
      messageType: row.message_type || 'text',
      metadata: row.metadata || {},
      createdAt: row.created_at,
      editedAt: row.edited_at,
    }));

  return {
    messages,
    hasMore,
  };
}

export async function createMessage(conversationId, userId, rawBody) {
  const cleanBody = (rawBody || '').trim();
  if (!cleanBody) {
    throw new AppError('Message cannot be empty.', 400, 'EMPTY_MESSAGE');
  }
  if (cleanBody.length > 2000) {
    throw new AppError('Message must be 2000 characters or fewer.', 400, 'MESSAGE_TOO_LONG');
  }

  return withTransaction(async (client) => {
    const conv = await assertParticipant(conversationId, userId, client);
    const dmRoomId = conv.type === 'dm' ? conversationId : null;

    const insertedRes = await client.query(
      `INSERT INTO messages (conversation_id, dm_room_id, sender_id, body, content)
       VALUES ($1, $2, $3, $4, $4)
       RETURNING id, conversation_id, sender_id, body, created_at, edited_at`,
      [conversationId, dmRoomId, userId, cleanBody]
    );
    const msgRow = insertedRes.rows[0];

    await client.query(
      `UPDATE conversations
       SET last_message_at = $2, updated_at = NOW()
       WHERE id = $1`,
      [conversationId, msgRow.created_at]
    );

    await client.query(
      `UPDATE conversation_participants
       SET last_read_at = $3
       WHERE conversation_id = $1 AND user_id = $2`,
      [conversationId, userId, msgRow.created_at]
    );

    const senderRes = await client.query(
      `SELECT full_name, avatar_url FROM users WHERE id = $1`,
      [userId]
    );
    const sender = senderRes.rows[0] || {};

    const participantsRes = await client.query(
      `SELECT user_id FROM conversation_participants WHERE conversation_id = $1`,
      [conversationId]
    );

    return {
      message: {
        id: msgRow.id,
        conversationId: msgRow.conversation_id,
        senderId: msgRow.sender_id,
        senderName: sender.full_name || 'Member',
        senderAvatar: sender.avatar_url || null,
        body: msgRow.body,
        createdAt: msgRow.created_at,
        editedAt: msgRow.edited_at,
      },
      participantIds: participantsRes.rows.map((r) => r.user_id),
    };
  });
}

export async function markConversationRead(conversationId, userId) {
  await assertParticipant(conversationId, userId);

  const res = await query(
    `UPDATE conversation_participants
     SET last_read_at = NOW()
     WHERE conversation_id = $1 AND user_id = $2
     RETURNING last_read_at`,
    [conversationId, userId]
  );

  return {
    conversationId,
    lastReadAt: res.rows[0]?.last_read_at || new Date().toISOString(),
  };
}

export async function getUserConversationIds(userId) {
  const res = await query(
    `SELECT conversation_id FROM conversation_participants WHERE user_id = $1`,
    [userId]
  );
  return res.rows.map((r) => r.conversation_id);
}
