import { AccessToken } from 'livekit-server-sdk';
import { query, withTransaction } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { assertParticipant } from './messageService.js';

function getLiveKitConfig() {
  const url = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();

  const missing = [];
  if (!url) missing.push('LIVEKIT_URL');
  if (!apiKey) missing.push('LIVEKIT_API_KEY');
  if (!apiSecret) missing.push('LIVEKIT_API_SECRET');

  if (missing.length > 0) {
    throw new AppError(
      `LiveKit calling is unavailable: missing ${missing.join(', ')}.`,
      503,
      'LIVEKIT_NOT_CONFIGURED'
    );
  }

  return { url, apiKey, apiSecret };
}

export function formatCallDuration(totalSeconds = 0) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}m ${rem}s`;
}

export function buildCallEventText(callType, status, durationSec = 0) {
  const label = callType === 'video' ? 'Video' : 'Voice';
  if (status === 'ended') {
    return `${label} call · ${formatCallDuration(durationSec)}`;
  }
  if (status === 'missed') {
    return `Missed ${callType === 'video' ? 'video' : 'voice'} call`;
  }
  if (status === 'declined') {
    return `${label} call declined`;
  }
  if (status === 'busy') {
    return `${label} call · Busy`;
  }
  return `${label} call`;
}

/**
 * Generates a short-lived LiveKit AccessToken for an authenticated DM participant.
 */
export async function generateLiveKitCallToken({ userId, dmRoomId, roomName }) {
  const conv = await assertParticipant(dmRoomId, userId);
  if (conv.type !== 'dm') {
    throw new AppError(
      '1-on-1 calling is only supported in DM rooms.',
      400,
      'NOT_DM_ROOM'
    );
  }

  const logRes = await query(
    `SELECT id, dm_room_id, caller_id, callee_id, status
     FROM call_logs
     WHERE room_name = $1`,
    [roomName]
  );
  if (logRes.rowCount > 0) {
    const log = logRes.rows[0];
    if (
      log.dm_room_id !== dmRoomId ||
      (log.caller_id !== userId && log.callee_id !== userId)
    ) {
      throw new AppError(
        'You do not have access to this LiveKit call room.',
        403,
        'FORBIDDEN'
      );
    }
  }

  const { url, apiKey, apiSecret } = getLiveKitConfig();

  const userRes = await query(
    `SELECT id, full_name, username FROM users WHERE id = $1`,
    [userId]
  );
  if (userRes.rowCount === 0) {
    throw new AppError('User account not found.', 404, 'USER_NOT_FOUND');
  }
  const user = userRes.rows[0];
  const displayName = user.full_name || user.username || String(user.id);

  const at = new AccessToken(apiKey, apiSecret, {
    identity: String(user.id),
    name: displayName,
    ttl: '2h',
  });
  at.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canSubscribe: true,
  });

  const token = await at.toJwt();

  return {
    token,
    url,
    roomName,
  };
}

export async function getDmCallHistory(userId, dmRoomId, limit = 30) {
  const conv = await assertParticipant(dmRoomId, userId);
  if (conv.type !== 'dm') {
    throw new AppError(
      'Call history is only supported for DM rooms.',
      400,
      'NOT_DM_ROOM'
    );
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
  const res = await query(
    `SELECT cl.id, cl.dm_room_id, cl.room_name, cl.caller_id, cl.callee_id,
            cl.call_type, cl.status, cl.started_at, cl.connected_at,
            cl.ended_at, cl.duration_sec, cl.created_at,
            caller.full_name AS caller_name, caller.username AS caller_username,
            caller.avatar_url AS caller_avatar,
            callee.full_name AS callee_name, callee.username AS callee_username,
            callee.avatar_url AS callee_avatar
     FROM call_logs cl
     LEFT JOIN users caller ON caller.id = cl.caller_id
     LEFT JOIN users callee ON callee.id = cl.callee_id
     WHERE cl.dm_room_id = $1
     ORDER BY cl.created_at DESC
     LIMIT $2`,
    [dmRoomId, safeLimit]
  );

  return res.rows.map((r) => ({
    id: r.id,
    dmRoomId: r.dm_room_id,
    roomName: r.room_name,
    callerId: r.caller_id,
    calleeId: r.callee_id,
    callType: r.call_type,
    status: r.status,
    startedAt: r.started_at,
    connectedAt: r.connected_at,
    endedAt: r.ended_at,
    durationSec: Number(r.duration_sec || 0),
    createdAt: r.created_at,
    caller: r.caller_id
      ? {
          id: r.caller_id,
          name: r.caller_name,
          username: r.caller_username || '',
          avatar: r.caller_avatar || null,
        }
      : null,
    callee: r.callee_id
      ? {
          id: r.callee_id,
          name: r.callee_name,
          username: r.callee_username || '',
          avatar: r.callee_avatar || null,
        }
      : null,
  }));
}

export async function verifyDmCallPair(dmRoomId, callerId, calleeId) {
  if (callerId === calleeId) {
    throw new AppError('Cannot call yourself.', 400, 'SELF_CALL');
  }

  const conv = await assertParticipant(dmRoomId, callerId);
  if (conv.type !== 'dm') {
    throw new AppError('Calling is only available inside DM rooms.', 400, 'NOT_DM_ROOM');
  }

  const calleeParticipant = await query(
    `SELECT 1 FROM conversation_participants WHERE conversation_id = $1 AND user_id = $2`,
    [dmRoomId, calleeId]
  );
  if (calleeParticipant.rowCount === 0) {
    throw new AppError(
      'Callee is not a participant in this DM room.',
      403,
      'CALLEE_NOT_IN_ROOM'
    );
  }

  const usersRes = await query(
    `SELECT id, full_name, username, avatar_url
     FROM users
     WHERE id = ANY($1::uuid[])`,
    [[callerId, calleeId]]
  );
  const byId = new Map(usersRes.rows.map((u) => [u.id, u]));
  const caller = byId.get(callerId);
  const callee = byId.get(calleeId);
  if (!caller || !callee) {
    throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
  }

  return {
    caller: {
      id: caller.id,
      name: caller.full_name,
      username: caller.username || '',
      avatar: caller.avatar_url || null,
    },
    callee: {
      id: callee.id,
      name: callee.full_name,
      username: callee.username || '',
      avatar: callee.avatar_url || null,
    },
  };
}

export async function insertCallLog({
  id,
  dmRoomId,
  roomName,
  callerId,
  calleeId,
  callType,
  status = 'ringing',
}) {
  const endedAt = status === 'busy' ? new Date() : null;
  const res = await query(
    `INSERT INTO call_logs (
       id, dm_room_id, room_name, caller_id, callee_id, call_type, status, ended_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, dm_room_id, room_name, caller_id, callee_id, call_type, status,
               started_at, connected_at, ended_at, duration_sec, created_at`,
    [id, dmRoomId, roomName, callerId, calleeId, callType, status, endedAt]
  );
  return res.rows[0];
}

export async function markCallActive(callId) {
  const res = await query(
    `UPDATE call_logs
     SET status = 'active',
         connected_at = COALESCE(connected_at, NOW())
     WHERE id = $1
     RETURNING id, dm_room_id, room_name, caller_id, callee_id, call_type, status,
               started_at, connected_at`,
    [callId]
  );
  return res.rows[0] || null;
}

/**
 * Marks a call log as ended/missed/declined/busy and persists a clean inline
 * `call_event` message inside the DM `messages` table for native chat history.
 */
export async function finalizeCallWithMessage({
  callId,
  status,
  durationSec = 0,
  actorUserId = null,
}) {
  const safeDuration = Math.max(0, Math.round(Number(durationSec) || 0));

  return withTransaction(async (client) => {
    const updatedRes = await client.query(
      `UPDATE call_logs
       SET status = $2,
           ended_at = COALESCE(ended_at, NOW()),
           duration_sec = $3
       WHERE id = $1
       RETURNING id, dm_room_id, room_name, caller_id, callee_id, call_type,
                 status, started_at, connected_at, ended_at, duration_sec`,
      [callId, status, safeDuration]
    );
    if (updatedRes.rowCount === 0) return null;

    const callLog = updatedRes.rows[0];
    const summaryText = buildCallEventText(
      callLog.call_type,
      status,
      callLog.duration_sec
    );
    const senderId = actorUserId || callLog.caller_id;

    const metadata = {
      callId: callLog.id,
      roomName: callLog.room_name,
      callType: callLog.call_type,
      status: callLog.status,
      durationSec: Number(callLog.duration_sec || 0),
      callerId: callLog.caller_id,
      calleeId: callLog.callee_id,
      startedAt: callLog.started_at,
      connectedAt: callLog.connected_at,
      endedAt: callLog.ended_at,
    };

    const msgRes = await client.query(
      `INSERT INTO messages (
         conversation_id, dm_room_id, sender_id, body, content, message_type, metadata
       )
       VALUES ($1, $1, $2, $3, $3, 'call_event', $4::jsonb)
       RETURNING id, conversation_id, sender_id, body, message_type, metadata,
                 created_at, edited_at`,
      [callLog.dm_room_id, senderId, summaryText, JSON.stringify(metadata)]
    );
    const msgRow = msgRes.rows[0];

    await client.query(
      `UPDATE conversations
       SET last_message_at = $2, updated_at = NOW()
       WHERE id = $1`,
      [callLog.dm_room_id, msgRow.created_at]
    );

    const [senderRes, participantsRes] = await Promise.all([
      senderId
        ? client.query(`SELECT full_name, avatar_url FROM users WHERE id = $1`, [
            senderId,
          ])
        : Promise.resolve({ rows: [{}] }),
      client.query(
        `SELECT user_id FROM conversation_participants WHERE conversation_id = $1`,
        [callLog.dm_room_id]
      ),
    ]);
    const sender = senderRes.rows[0] || {};

    return {
      callLog,
      message: {
        id: msgRow.id,
        conversationId: msgRow.conversation_id,
        senderId: msgRow.sender_id,
        senderName: sender.full_name || 'Member',
        senderAvatar: sender.avatar_url || null,
        body: msgRow.body,
        messageType: msgRow.message_type,
        metadata: msgRow.metadata,
        createdAt: msgRow.created_at,
        editedAt: msgRow.edited_at,
      },
      participantIds: participantsRes.rows.map((r) => r.user_id),
    };
  });
}
