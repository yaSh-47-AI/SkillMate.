import crypto from 'node:crypto';
import {
  finalizeCallWithMessage,
  insertCallLog,
  markCallActive,
  verifyDmCallPair,
} from '../services/callService.js';

const RING_TIMEOUT_MS = 45_000;
const RING_DISCONNECT_GRACE_MS = 5_000;
const ACTIVE_DISCONNECT_GRACE_MS = 10_000;

export function createCallSignalingManager(io, activeSocketsByUser) {
  const callsById = new Map();
  const activeCallByUser = new Map();

  function emitDmMessageEvents(outcome) {
    if (!outcome?.message) return;
    const dmRoomId = outcome.callLog.dm_room_id;
    io.to(`conversation:${dmRoomId}`).emit('message:new', {
      message: outcome.message,
    });
    for (const pid of outcome.participantIds || []) {
      io.to(`user:${pid}`).emit('inbox:update', {
        conversationId: dmRoomId,
        message: outcome.message,
      });
    }
  }

  function clearCallSession(call) {
    if (!call) return;
    if (call.ringTimer) {
      clearTimeout(call.ringTimer);
      call.ringTimer = null;
    }
    if (call.disconnectTimers) {
      for (const t of call.disconnectTimers.values()) {
        clearTimeout(t);
      }
      call.disconnectTimers.clear();
    }
    callsById.delete(call.id);
    if (activeCallByUser.get(call.callerId) === call.id) {
      activeCallByUser.delete(call.callerId);
    }
    if (activeCallByUser.get(call.calleeId) === call.id) {
      activeCallByUser.delete(call.calleeId);
    }
  }

  async function finalizeRingingTimeout(callId) {
    const call = callsById.get(callId);
    if (!call || call.status !== 'ringing') return;

    clearCallSession(call);
    try {
      const outcome = await finalizeCallWithMessage({
        callId,
        status: 'missed',
        durationSec: 0,
        actorUserId: call.callerId,
      });
      emitDmMessageEvents(outcome);
    } catch (err) {
      console.error('[CallSignaling] Missed call timeout error:', err.message);
    }

    const payload = {
      callId: call.id,
      dmRoomId: call.dmRoomId,
      roomName: call.roomName,
      callType: call.callType,
      status: 'missed',
    };
    io.to(`user:${call.callerId}`).emit('call:missed', payload);
    io.to(`user:${call.calleeId}`).emit('call:missed', payload);
  }

  async function declineRingingCall(call, actorUserId) {
    clearCallSession(call);
    const outcome = await finalizeCallWithMessage({
      callId: call.id,
      status: 'declined',
      durationSec: 0,
      actorUserId,
    });
    emitDmMessageEvents(outcome);

    const payload = {
      callId: call.id,
      dmRoomId: call.dmRoomId,
      roomName: call.roomName,
      callType: call.callType,
      status: 'declined',
    };
    io.to(`user:${call.callerId}`).emit('call:declined', payload);
    io.to(`user:${call.calleeId}`).emit('call:declined', payload);
    return payload;
  }

  async function cancelRingingCall(call, actorUserId) {
    clearCallSession(call);
    const outcome = await finalizeCallWithMessage({
      callId: call.id,
      status: 'missed',
      durationSec: 0,
      actorUserId,
    });
    emitDmMessageEvents(outcome);

    const payload = {
      callId: call.id,
      dmRoomId: call.dmRoomId,
      roomName: call.roomName,
      callType: call.callType,
      status: 'missed',
    };
    io.to(`user:${call.calleeId}`).emit('call:cancelled', payload);
    io.to(`user:${call.callerId}`).emit('call:cancelled', payload);
    return payload;
  }

  async function endActiveCall(call, actorUserId) {
    const durationSec = call.connectedAt
      ? Math.max(0, Math.round((Date.now() - call.connectedAt) / 1000))
      : 0;
    clearCallSession(call);

    const outcome = await finalizeCallWithMessage({
      callId: call.id,
      status: 'ended',
      durationSec,
      actorUserId,
    });
    emitDmMessageEvents(outcome);

    const payload = {
      callId: call.id,
      dmRoomId: call.dmRoomId,
      roomName: call.roomName,
      callType: call.callType,
      status: 'ended',
      durationSec,
      endedAt: outcome?.callLog?.ended_at || new Date().toISOString(),
    };
    io.to(`user:${call.callerId}`).emit('call:ended', payload);
    io.to(`user:${call.calleeId}`).emit('call:ended', payload);
    return payload;
  }

  function registerSocketHandlers(socket) {
    const userId = socket.user.id;

    // Cancel any pending disconnect grace timers on reconnect
    const existingCallId = activeCallByUser.get(userId);
    if (existingCallId) {
      const existingCall = callsById.get(existingCallId);
      if (existingCall?.disconnectTimers?.has(userId)) {
        clearTimeout(existingCall.disconnectTimers.get(userId));
        existingCall.disconnectTimers.delete(userId);
      }
      if (existingCall?.status === 'ringing' && existingCall.calleeId === userId) {
        socket.emit('call:incoming', {
          callId: existingCall.id,
          dmRoomId: existingCall.dmRoomId,
          roomName: existingCall.roomName,
          callType: existingCall.callType,
          caller: existingCall.caller,
        });
      }
    }

    socket.on(
      'call:invite',
      async ({ dmRoomId, calleeId, callType = 'voice' } = {}, ack) => {
        try {
          if (!dmRoomId || !calleeId) {
            throw new Error('dmRoomId and calleeId are required');
          }
          if (callType !== 'voice' && callType !== 'video') {
            throw new Error('callType must be voice or video');
          }

          const { caller, callee } = await verifyDmCallPair(
            dmRoomId,
            userId,
            calleeId
          );

          if (activeCallByUser.has(userId)) {
            throw new Error('You are already in an active or ringing call');
          }

          if (activeCallByUser.has(calleeId)) {
            const busyId = crypto.randomUUID();
            await insertCallLog({
              id: busyId,
              dmRoomId,
              roomName: `dm_${dmRoomId}_${busyId}`,
              callerId: userId,
              calleeId,
              callType,
              status: 'busy',
            }).catch(() => {});

            const busyPayload = {
              callId: busyId,
              dmRoomId,
              calleeId,
              callType,
              status: 'busy',
            };
            socket.emit('call:busy', busyPayload);
            ack?.({ ok: false, status: 'busy', error: 'User is busy on another call' });
            return;
          }

          const callId = crypto.randomUUID();
          const roomName = `dm_${dmRoomId}_${callId}`;

          await insertCallLog({
            id: callId,
            dmRoomId,
            roomName,
            callerId: userId,
            calleeId,
            callType,
            status: 'ringing',
          });

          const callSession = {
            id: callId,
            dmRoomId,
            roomName,
            callerId: userId,
            calleeId,
            caller,
            callee,
            callType,
            status: 'ringing',
            startedAt: Date.now(),
            connectedAt: null,
            ringTimer: null,
            disconnectTimers: new Map(),
          };

          callSession.ringTimer = setTimeout(() => {
            finalizeRingingTimeout(callId);
          }, RING_TIMEOUT_MS);

          callsById.set(callId, callSession);
          activeCallByUser.set(userId, callId);
          activeCallByUser.set(calleeId, callId);

          io.to(`user:${userId}`).emit('call:outgoing', {
            callId,
            dmRoomId,
            roomName,
            callType,
            callee,
          });

          io.to(`user:${calleeId}`).emit('call:incoming', {
            callId,
            dmRoomId,
            roomName,
            callType,
            caller,
          });

          ack?.({
            ok: true,
            callId,
            dmRoomId,
            roomName,
            callType,
            callee,
          });
        } catch (err) {
          ack?.({ ok: false, error: err.message });
        }
      }
    );

    socket.on('call:accept', async ({ callId } = {}, ack) => {
      try {
        if (!callId) throw new Error('callId is required');
        const call = callsById.get(callId);
        if (!call || call.status !== 'ringing') {
          throw new Error('Call is no longer ringing');
        }
        if (call.calleeId !== userId) {
          throw new Error('Only the callee can accept this call');
        }

        if (call.ringTimer) {
          clearTimeout(call.ringTimer);
          call.ringTimer = null;
        }
        call.disconnectTimers.forEach((t) => clearTimeout(t));
        call.disconnectTimers.clear();

        call.status = 'active';
        call.connectedAt = Date.now();
        await markCallActive(callId);

        const payload = {
          callId: call.id,
          dmRoomId: call.dmRoomId,
          roomName: call.roomName,
          callType: call.callType,
          connectedAt: new Date(call.connectedAt).toISOString(),
        };
        io.to(`user:${call.callerId}`).emit('call:accepted', payload);
        io.to(`user:${call.calleeId}`).emit('call:accepted', payload);
        ack?.({ ok: true, ...payload });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    });

    socket.on('call:decline', async ({ callId } = {}, ack) => {
      try {
        if (!callId) throw new Error('callId is required');
        const call = callsById.get(callId);
        if (!call || call.status !== 'ringing') {
          throw new Error('Call is no longer ringing');
        }
        if (call.calleeId !== userId) {
          throw new Error('Only the callee can decline this call');
        }

        const payload = await declineRingingCall(call, userId);
        ack?.({ ok: true, ...payload });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    });

    socket.on('call:cancel', async ({ callId } = {}, ack) => {
      try {
        if (!callId) throw new Error('callId is required');
        const call = callsById.get(callId);
        if (!call || call.status !== 'ringing') {
          throw new Error('Call is no longer ringing');
        }
        if (call.callerId !== userId) {
          throw new Error('Only the caller can cancel this call');
        }

        const payload = await cancelRingingCall(call, userId);
        ack?.({ ok: true, ...payload });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    });

    socket.on('call:end', async ({ callId } = {}, ack) => {
      try {
        if (!callId) throw new Error('callId is required');
        const call = callsById.get(callId);
        if (!call) {
          throw new Error('Active call not found');
        }
        if (call.callerId !== userId && call.calleeId !== userId) {
          throw new Error('You are not a participant of this call');
        }

        let payload;
        if (call.status === 'ringing') {
          payload =
            call.callerId === userId
              ? await cancelRingingCall(call, userId)
              : await declineRingingCall(call, userId);
        } else {
          payload = await endActiveCall(call, userId);
        }

        ack?.({ ok: true, ...payload });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    });
  }

  function handleUserDisconnect(userId) {
    const callId = activeCallByUser.get(userId);
    if (!callId) return;
    const call = callsById.get(callId);
    if (!call) {
      activeCallByUser.delete(userId);
      return;
    }

    if (call.status === 'ringing' && call.callerId === userId) {
      const timer = setTimeout(async () => {
        if (activeSocketsByUser.has(userId)) return;
        const current = callsById.get(callId);
        if (!current || current.status !== 'ringing') return;
        try {
          await cancelRingingCall(current, userId);
        } catch (err) {
          console.error('[CallSignaling] Ring disconnect cleanup error:', err.message);
        }
      }, RING_DISCONNECT_GRACE_MS);
      call.disconnectTimers.set(userId, timer);
      return;
    }

    if (call.status === 'active') {
      const timer = setTimeout(async () => {
        if (activeSocketsByUser.has(userId)) return;
        const current = callsById.get(callId);
        if (!current || current.status !== 'active') return;
        try {
          await endActiveCall(current, userId);
        } catch (err) {
          console.error('[CallSignaling] Active disconnect cleanup error:', err.message);
        }
      }, ACTIVE_DISCONNECT_GRACE_MS);
      call.disconnectTimers.set(userId, timer);
    }
  }

  function cleanupAll() {
    for (const call of callsById.values()) {
      if (call.ringTimer) clearTimeout(call.ringTimer);
      for (const t of call.disconnectTimers.values()) clearTimeout(t);
    }
    callsById.clear();
    activeCallByUser.clear();
  }

  return {
    registerSocketHandlers,
    handleUserDisconnect,
    cleanupAll,
  };
}
