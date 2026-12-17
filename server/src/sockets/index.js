import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { query } from '../config/db.js';
import { verifyAuthToken } from '../utils/jwt.js';
import {
  assertParticipant,
  createMessage,
  getUserConversationIds,
  markConversationRead,
} from '../services/messageService.js';
import {
  resolveChannelAccess,
  resolveServerMembership,
} from '../middleware/permissions.js';
import { getUserServerIds } from '../services/serverService.js';
import { assertThreadAccess } from '../services/threadService.js';
import {
  createRichMessage,
  processDueBookmarkReminders,
} from '../services/chatRichService.js';
import {
  getVoiceRoomParticipants,
  joinVoiceRoom,
  leaveAllVoiceRooms,
  leaveVoiceRoom,
  setStageHandRaised,
  setStageSpeakerState,
  updateVoiceMuteState,
} from './voiceState.js';
import { createCallSignalingManager } from './callSignaling.js';

function extractSocketToken(socket) {
  if (socket.handshake.auth?.token) {
    return String(socket.handshake.auth.token).trim();
  }
  const header = socket.handshake.headers?.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

export function attachSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: env.CLIENT_ORIGINS,
      credentials: true,
    },
  });

  // Track active socket IDs per user so presence stays online across multiple tabs
  const activeSocketsByUser = new Map();
  const callSignaling = createCallSignalingManager(io, activeSocketsByUser);

  // Periodic bookmark reminder checker (every 60 seconds)
  const reminderTimer = setInterval(() => {
    processDueBookmarkReminders(io).catch((err) => {
      console.error('[Socket.io] Bookmark reminder check error:', err.message);
    });
  }, 60_000);
  if (typeof reminderTimer.unref === 'function') {
    reminderTimer.unref();
  }

  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        return next(new Error('Authentication required'));
      }
      const payload = verifyAuthToken(token);
      const userRes = await query(
        `SELECT id, full_name, username, avatar_url FROM users WHERE id = $1`,
        [payload.sub]
      );
      if (userRes.rowCount === 0) {
        return next(new Error('Account not found'));
      }
      socket.user = {
        id: userRes.rows[0].id,
        fullName: userRes.rows[0].full_name,
        username: userRes.rows[0].username || '',
        avatarUrl: userRes.rows[0].avatar_url || null,
      };
      return next();
    } catch {
      return next(new Error('Invalid session token'));
    }
  });

  io.on('connection', async (socket) => {
    const userId = socket.user.id;

    let userSet = activeSocketsByUser.get(userId);
    const wasOffline = !userSet || userSet.size === 0;
    if (!userSet) {
      userSet = new Set();
      activeSocketsByUser.set(userId, userSet);
    }
    userSet.add(socket.id);

    socket.join(`user:${userId}`);
    callSignaling.registerSocketHandlers(socket);

    try {
      const [convIds, serverIds] = await Promise.all([
        getUserConversationIds(userId),
        getUserServerIds(userId),
      ]);
      for (const convId of convIds) {
        socket.join(`conversation:${convId}`);
      }
      for (const serverId of serverIds) {
        socket.join(`server:${serverId}`);
      }

      if (wasOffline) {
        await query(
          `UPDATE users SET is_online = TRUE, last_seen_at = NOW() WHERE id = $1`,
          [userId]
        );
        io.emit('presence:update', { userId, isOnline: true });
      }
    } catch (err) {
      console.error('[Socket.io] Init room/presence error:', err.message);
    }

    // -------------------------------------------------------------------------
    // Legacy DM & Circle Conversation Events (kept 100% intact)
    // -------------------------------------------------------------------------

    socket.on('conversation:join', async ({ conversationId } = {}, ack) => {
      try {
        if (!conversationId) throw new Error('conversationId required');
        await assertParticipant(conversationId, userId);
        socket.join(`conversation:${conversationId}`);
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    });

    socket.on('message:send', async ({ conversationId, body } = {}, ack) => {
      try {
        if (!conversationId) throw new Error('conversationId required');
        const { message, participantIds } = await createMessage(
          conversationId,
          userId,
          body
        );

        socket.join(`conversation:${conversationId}`);
        io.to(`conversation:${conversationId}`).emit('message:new', { message });

        for (const pid of participantIds) {
          io.to(`user:${pid}`).emit('inbox:update', {
            conversationId,
            message,
          });
        }

        ack?.({ ok: true, message });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    });

    socket.on('typing:start', async ({ conversationId } = {}) => {
      if (!conversationId) return;
      try {
        await assertParticipant(conversationId, userId);
        socket.to(`conversation:${conversationId}`).emit('typing:update', {
          conversationId,
          userId,
          fullName: socket.user.fullName,
          isTyping: true,
        });
      } catch {
        // Ignore unauthorized typing pings
      }
    });

    socket.on('typing:stop', async ({ conversationId } = {}) => {
      if (!conversationId) return;
      try {
        await assertParticipant(conversationId, userId);
        socket.to(`conversation:${conversationId}`).emit('typing:update', {
          conversationId,
          userId,
          fullName: socket.user.fullName,
          isTyping: false,
        });
      } catch {
        // Ignore unauthorized typing pings
      }
    });

    socket.on('conversation:read', async ({ conversationId } = {}) => {
      if (!conversationId) return;
      try {
        await markConversationRead(conversationId, userId);
      } catch {
        // Ignore invalid read receipts
      }
    });

    // -------------------------------------------------------------------------
    // Discord-Grade Server, Channel, Thread & Rich Messaging Events
    // -------------------------------------------------------------------------

    socket.on('server:join', async ({ serverId } = {}, ack) => {
      try {
        if (!serverId) throw new Error('serverId required');
        const access = await resolveServerMembership(userId, serverId);
        if (!access.isMember && !access.server.is_discoverable) {
          throw new Error('Server access denied');
        }
        socket.join(`server:${serverId}`);
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    });

    socket.on('server:leave', ({ serverId } = {}, ack) => {
      if (serverId) socket.leave(`server:${serverId}`);
      ack?.({ ok: true });
    });

    socket.on('channel:join', async ({ channelId } = {}, ack) => {
      try {
        if (!channelId) throw new Error('channelId required');
        const access = await resolveChannelAccess(userId, channelId);
        socket.join(`channel:${channelId}`);
        socket.join(`server:${access.channel.server_id}`);
        ack?.({
          ok: true,
          voiceParticipants: getVoiceRoomParticipants(channelId),
        });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    });

    socket.on('channel:leave', ({ channelId } = {}, ack) => {
      if (channelId) socket.leave(`channel:${channelId}`);
      ack?.({ ok: true });
    });

    socket.on('thread:join', async ({ threadId } = {}, ack) => {
      try {
        if (!threadId) throw new Error('threadId required');
        await assertThreadAccess(userId, threadId);
        socket.join(`thread:${threadId}`);
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    });

    socket.on('thread:leave', ({ threadId } = {}, ack) => {
      if (threadId) socket.leave(`thread:${threadId}`);
      ack?.({ ok: true });
    });

    socket.on(
      'channel:message:send',
      async (
        {
          channelId,
          content,
          isTts = false,
          suppressEmbeds = false,
          attachments = [],
          stickerId = null,
        } = {},
        ack
      ) => {
        try {
          if (!channelId) throw new Error('channelId required');
          const outcome = await createRichMessage(userId, {
            channelId,
            content,
            isTts,
            suppressEmbeds,
            attachments,
            stickerId,
          });
          socket.join(`channel:${channelId}`);
          io.to(`channel:${channelId}`).emit('channel:message:new', {
            message: outcome.message,
          });
          for (const cpMsg of outcome.crossPosted) {
            io.to(`channel:${cpMsg.channelId}`).emit('channel:message:new', {
              message: cpMsg,
            });
          }
          ack?.({ ok: true, message: outcome.message });
        } catch (err) {
          ack?.({ ok: false, error: err.message, code: err.code });
        }
      }
    );

    socket.on(
      'thread:message:send',
      async (
        {
          threadId,
          content,
          isTts = false,
          suppressEmbeds = false,
          attachments = [],
          stickerId = null,
        } = {},
        ack
      ) => {
        try {
          if (!threadId) throw new Error('threadId required');
          const outcome = await createRichMessage(userId, {
            threadId,
            content,
            isTts,
            suppressEmbeds,
            attachments,
            stickerId,
          });
          socket.join(`thread:${threadId}`);
          io.to(`thread:${threadId}`).emit('thread:message:new', {
            message: outcome.message,
          });
          ack?.({ ok: true, message: outcome.message });
        } catch (err) {
          ack?.({ ok: false, error: err.message, code: err.code });
        }
      }
    );

    socket.on('channel:typing:start', async ({ channelId } = {}) => {
      if (!channelId) return;
      try {
        await resolveChannelAccess(userId, channelId);
        socket.to(`channel:${channelId}`).emit('channel:typing:update', {
          channelId,
          userId,
          fullName: socket.user.fullName,
          isTyping: true,
        });
      } catch {
        // Ignore unauthorized pings
      }
    });

    socket.on('channel:typing:stop', async ({ channelId } = {}) => {
      if (!channelId) return;
      try {
        await resolveChannelAccess(userId, channelId);
        socket.to(`channel:${channelId}`).emit('channel:typing:update', {
          channelId,
          userId,
          fullName: socket.user.fullName,
          isTyping: false,
        });
      } catch {
        // Ignore unauthorized pings
      }
    });

    socket.on('thread:typing:start', async ({ threadId } = {}) => {
      if (!threadId) return;
      try {
        await assertThreadAccess(userId, threadId);
        socket.to(`thread:${threadId}`).emit('thread:typing:update', {
          threadId,
          userId,
          fullName: socket.user.fullName,
          isTyping: true,
        });
      } catch {
        // Ignore unauthorized pings
      }
    });

    socket.on('thread:typing:stop', async ({ threadId } = {}) => {
      if (!threadId) return;
      try {
        await assertThreadAccess(userId, threadId);
        socket.to(`thread:${threadId}`).emit('thread:typing:update', {
          threadId,
          userId,
          fullName: socket.user.fullName,
          isTyping: false,
        });
      } catch {
        // Ignore unauthorized pings
      }
    });

    // -------------------------------------------------------------------------
    // Voice & Stage Presence State (join_voice, leave_voice, mute, raise_hand)
    // -------------------------------------------------------------------------

    const handleJoinVoice = async ({ channelId } = {}, ack) => {
      try {
        if (!channelId) throw new Error('channelId required');
        const access = await resolveChannelAccess(userId, channelId);
        if (!access.isMember) {
          throw new Error('Join this server to enter voice/stage channels');
        }
        if (access.channel.type !== 'voice' && access.channel.type !== 'stage') {
          throw new Error('Channel is not a voice or stage channel');
        }

        const isModerator =
          access.isOwner ||
          Boolean(access.permissions.manage_channels) ||
          Boolean(access.permissions.manage_messages);

        const participants = joinVoiceRoom(
          channelId,
          { ...socket.user, isModerator },
          access.channel.type
        );
        socket.join(`voice:${channelId}`);
        socket.join(`channel:${channelId}`);

        const payload = { channelId, participants };
        io.to(`channel:${channelId}`).emit('voice:state', payload);
        io.to(`server:${access.channel.server_id}`).emit('voice:state', payload);
        ack?.({ ok: true, ...payload });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    };

    const handleLeaveVoice = async ({ channelId } = {}, ack) => {
      try {
        if (!channelId) throw new Error('channelId required');
        const participants = leaveVoiceRoom(channelId, userId);
        socket.leave(`voice:${channelId}`);

        const payload = { channelId, participants };
        io.to(`channel:${channelId}`).emit('voice:state', payload);

        try {
          const access = await resolveChannelAccess(userId, channelId);
          io.to(`server:${access.channel.server_id}`).emit('voice:state', payload);
        } catch {
          // Channel may have been deleted
        }
        ack?.({ ok: true, ...payload });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    };

    socket.on('join_voice', handleJoinVoice);
    socket.on('voice:join', handleJoinVoice);
    socket.on('leave_voice', handleLeaveVoice);
    socket.on('voice:leave', handleLeaveVoice);

    socket.on('voice:mute', async ({ channelId, muted, deafened } = {}, ack) => {
      try {
        if (!channelId) throw new Error('channelId required');
        const participants = updateVoiceMuteState(channelId, userId, {
          muted,
          deafened,
        });
        if (!participants) throw new Error('Not currently connected to this voice room');
        const payload = { channelId, participants };
        io.to(`channel:${channelId}`).emit('voice:state', payload);
        ack?.({ ok: true, ...payload });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    });

    socket.on('raise_hand', async ({ channelId, raised = true } = {}, ack) => {
      try {
        if (!channelId) throw new Error('channelId required');
        const participants = setStageHandRaised(channelId, userId, raised);
        if (!participants) throw new Error('Not connected to this stage channel');
        const payload = { channelId, participants };
        io.to(`channel:${channelId}`).emit('voice:state', payload);
        ack?.({ ok: true, ...payload });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    });

    socket.on('voice:raise_hand', async ({ channelId, raised = true } = {}, ack) => {
      try {
        if (!channelId) throw new Error('channelId required');
        const participants = setStageHandRaised(channelId, userId, raised);
        if (!participants) throw new Error('Not connected to this stage channel');
        const payload = { channelId, participants };
        io.to(`channel:${channelId}`).emit('voice:state', payload);
        ack?.({ ok: true, ...payload });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    });

    socket.on(
      'voice:promote_speaker',
      async ({ channelId, targetUserId, isSpeaker = true } = {}, ack) => {
        try {
          if (!channelId || !targetUserId) {
            throw new Error('channelId and targetUserId are required');
          }
          const access = await resolveChannelAccess(userId, channelId);
          const isMod =
            access.isOwner ||
            Boolean(access.permissions.manage_channels) ||
            Boolean(access.permissions.manage_messages);
          if (!isMod) {
            throw new Error('Missing moderator permissions for Stage speaker promotion');
          }
          const participants = setStageSpeakerState(channelId, targetUserId, isSpeaker);
          if (!participants) throw new Error('Target user is not in the stage channel');
          const payload = { channelId, participants };
          io.to(`channel:${channelId}`).emit('voice:state', payload);
          ack?.({ ok: true, ...payload });
        } catch (err) {
          ack?.({ ok: false, error: err.message });
        }
      }
    );

    // -------------------------------------------------------------------------
    // Disconnect Cleanup (Presence + Voice Rooms)
    // -------------------------------------------------------------------------

    socket.on('disconnect', async () => {
      const set = activeSocketsByUser.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size > 0) return;
        activeSocketsByUser.delete(userId);
      }

      const affectedChannels = leaveAllVoiceRooms(userId);
      for (const chId of affectedChannels) {
        io.to(`channel:${chId}`).emit('voice:state', {
          channelId: chId,
          participants: getVoiceRoomParticipants(chId),
        });
      }
      callSignaling.handleUserDisconnect(userId);

      try {
        const now = new Date();
        await query(
          `UPDATE users SET is_online = FALSE, last_seen_at = $2 WHERE id = $1`,
          [userId, now]
        );
        io.emit('presence:update', {
          userId,
          isOnline: false,
          lastSeenAt: now.toISOString(),
        });
      } catch (err) {
        console.error('[Socket.io] Disconnect presence error:', err.message);
      }
    });
  });

  const origClose = io.close.bind(io);
  io.close = (cb) => {
    clearInterval(reminderTimer);
    callSignaling.cleanupAll();
    return origClose(cb);
  };

  return io;
}
