// In-memory live Voice & Stage channel presence store: Map<channelId, Map<userId, participant>>
const voiceRooms = new Map();

export function getVoiceRoomParticipants(channelId) {
  const room = voiceRooms.get(channelId);
  if (!room) return [];
  return Array.from(room.values());
}

export function joinVoiceRoom(channelId, user, channelType = 'voice') {
  if (!voiceRooms.has(channelId)) {
    voiceRooms.set(channelId, new Map());
  }
  const room = voiceRooms.get(channelId);
  const existing = room.get(user.id);
  const participant = {
    userId: user.id,
    fullName: user.fullName,
    username: user.username || '',
    avatarUrl: user.avatarUrl || null,
    muted: existing ? existing.muted : false,
    deafened: existing ? existing.deafened : false,
    handRaised: existing ? existing.handRaised : false,
    isSpeaker:
      channelType === 'voice'
        ? true
        : existing
        ? existing.isSpeaker
        : Boolean(user.isModerator),
    joinedAt: existing?.joinedAt || new Date().toISOString(),
  };
  room.set(user.id, participant);
  return getVoiceRoomParticipants(channelId);
}

export function leaveVoiceRoom(channelId, userId) {
  const room = voiceRooms.get(channelId);
  if (!room) return [];
  room.delete(userId);
  if (room.size === 0) {
    voiceRooms.delete(channelId);
    return [];
  }
  return getVoiceRoomParticipants(channelId);
}

export function leaveAllVoiceRooms(userId) {
  const affectedChannelIds = [];
  for (const [channelId, room] of voiceRooms.entries()) {
    if (room.has(userId)) {
      room.delete(userId);
      affectedChannelIds.push(channelId);
      if (room.size === 0) {
        voiceRooms.delete(channelId);
      }
    }
  }
  return affectedChannelIds;
}

export function updateVoiceMuteState(channelId, userId, { muted, deafened }) {
  const room = voiceRooms.get(channelId);
  if (!room || !room.has(userId)) return null;
  const participant = room.get(userId);
  if (typeof muted === 'boolean') participant.muted = muted;
  if (typeof deafened === 'boolean') {
    participant.deafened = deafened;
    if (deafened) participant.muted = true;
  }
  room.set(userId, participant);
  return getVoiceRoomParticipants(channelId);
}

export function setStageHandRaised(channelId, userId, raised) {
  const room = voiceRooms.get(channelId);
  if (!room || !room.has(userId)) return null;
  const participant = room.get(userId);
  participant.handRaised = Boolean(raised);
  room.set(userId, participant);
  return getVoiceRoomParticipants(channelId);
}

export function setStageSpeakerState(channelId, targetUserId, isSpeaker) {
  const room = voiceRooms.get(channelId);
  if (!room || !room.has(targetUserId)) return null;
  const participant = room.get(targetUserId);
  participant.isSpeaker = Boolean(isSpeaker);
  if (isSpeaker) participant.handRaised = false;
  room.set(targetUserId, participant);
  return getVoiceRoomParticipants(channelId);
}
