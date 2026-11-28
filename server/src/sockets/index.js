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

  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        return next(new Error('Authentication required'));
      }
      const payload = verifyAuthToken(token);
      const userRes = await query(
        `SELECT id, full_name FROM users WHERE id = $1`,
        [payload.sub]
      );
      if (userRes.rowCount === 0) {
        return next(new Error('Account not found'));
      }
      socket.user = {
        id: userRes.rows[0].id,
        fullName: userRes.rows[0].full_name,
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

    try {
      const convIds = await getUserConversationIds(userId);
      for (const convId of convIds) {
        socket.join(`conversation:${convId}`);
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

    socket.on('disconnect', async () => {
      const set = activeSocketsByUser.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size > 0) return;
        activeSocketsByUser.delete(userId);
      }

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

  return io;
}
