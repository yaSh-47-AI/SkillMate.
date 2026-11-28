import { query } from '../config/db.js';
import { getUserProfileById } from './userService.js';
import { getDiscoverFeed } from './discoverService.js';

function computeCompletenessScore(user) {
  let pts = 0;
  if (user.college?.trim()) pts += 8;
  if (user.city?.trim()) pts += 8;
  if (user.bio?.trim().length >= 15) pts += 8;
  pts += Math.min(user.skillsHave.length * 4, 8);
  pts += Math.min(user.skillsWant.length * 4, 8);
  return pts; // max 40
}

export async function getDashboardSummary(userId) {
  const [
    user,
    connectionsCountRes,
    circlesCountRes,
    unreadDmsRes,
    incomingRes,
    recentRes,
    discoverData,
  ] = await Promise.all([
    getUserProfileById(userId),
    query(
      `SELECT COUNT(*)::int AS count
       FROM connections
       WHERE (requester_id = $1 OR recipient_id = $1) AND status = 'accepted'`,
      [userId]
    ),
    query(
      `SELECT COUNT(*)::int AS count
       FROM circle_members
       WHERE user_id = $1`,
      [userId]
    ),
    query(
      `SELECT COUNT(m.id)::int AS count
       FROM conversation_participants cp
       JOIN conversations c ON c.id = cp.conversation_id AND c.type = 'dm'
       JOIN messages m ON m.conversation_id = c.id
       WHERE cp.user_id = $1
         AND m.sender_id <> $1
         AND m.deleted_at IS NULL
         AND m.created_at > cp.last_read_at`,
      [userId]
    ),
    query(
      `SELECT conn.id AS connection_id, conn.intro_note, conn.created_at,
              u.id AS user_id, u.full_name, u.college, u.city, u.avatar_url, u.is_online
       FROM connections conn
       JOIN users u ON u.id = conn.requester_id
       WHERE conn.recipient_id = $1 AND conn.status = 'pending'
       ORDER BY conn.created_at DESC
       LIMIT 3`,
      [userId]
    ),
    query(
      `SELECT c.id AS conversation_id, c.type, c.last_message_at, c.created_at,
              cir.id AS circle_id, cir.name AS circle_name, cir.topic AS circle_topic,
              peer.id AS peer_id, peer.full_name AS peer_name,
              peer.avatar_url AS peer_avatar, peer.is_online AS peer_online,
              last_msg.body AS last_message_body,
              last_msg.created_at AS last_message_created_at,
              sender.full_name AS last_message_sender,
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
         SELECT u.id, u.full_name, u.avatar_url, u.is_online
         FROM conversation_participants cp_other
         JOIN users u ON u.id = cp_other.user_id
         WHERE cp_other.conversation_id = c.id AND cp_other.user_id <> $1
         LIMIT 1
       ) peer ON c.type = 'dm'
       LEFT JOIN LATERAL (
         SELECT m.body, m.created_at, m.sender_id
         FROM messages m
         WHERE m.conversation_id = c.id AND m.deleted_at IS NULL
         ORDER BY m.created_at DESC
         LIMIT 1
       ) last_msg ON TRUE
       LEFT JOIN users sender ON sender.id = last_msg.sender_id
       WHERE cp_me.user_id = $1
       ORDER BY COALESCE(c.last_message_at, c.created_at) DESC
       LIMIT 6`,
      [userId]
    ),
    getDiscoverFeed(userId, { filter: 'top' }),
  ]);

  const completenessScore = computeCompletenessScore(user);
  const peers = discoverData.peers || [];
  const topPeer = peers[0] || null;
  const mutualSwapsCount = peers.filter((p) => p.isMutualSwap).length;

  const overlapComponent = topPeer
    ? Math.round((topPeer.matchPercent / 100) * 48) + Math.min(mutualSwapsCount * 4, 12)
    : 18;
  const pulseScore = Math.min(100, Math.max(20, completenessScore + overlapComponent));

  let pulseHeadline = 'Complete your bio and skills to sharpen peer discovery.';
  if (mutualSwapsCount > 0) {
    pulseHeadline = `${mutualSwapsCount} mutual skill-swap ${
      mutualSwapsCount === 1 ? 'peer' : 'peers'
    } ready in your network.`;
  } else if (peers.length > 0) {
    pulseHeadline = `${peers.length} active ${
      peers.length === 1 ? 'peer' : 'peers'
    } matched against your skill interests.`;
  }

  const skillSeen = new Set();
  const focusSkills = [];
  for (const s of [...user.skillsHave, ...user.skillsWant]) {
    if (skillSeen.has(s.slug)) continue;
    skillSeen.add(s.slug);
    focusSkills.push({
      id: s.id,
      name: s.name,
      slug: s.slug,
      kind: user.skillsHave.some((h) => h.slug === s.slug) ? 'have' : 'want',
    });
  }

  const recentActivity = recentRes.rows.map((row) => ({
    conversationId: row.conversation_id,
    type: row.type,
    title: row.type === 'circle' ? row.circle_name : row.peer_name || 'Direct Message',
    subtitle:
      row.last_message_body ||
      (row.type === 'circle'
        ? `${row.circle_topic} circle · No messages yet`
        : 'Connected · Start the conversation'),
    topic: row.circle_topic || null,
    circleId: row.circle_id || null,
    peerId: row.peer_id || null,
    avatarUrl: row.peer_avatar || null,
    isOnline: Boolean(row.peer_online),
    unreadCount: Number(row.unread_count ?? 0),
    activityAt: row.last_message_created_at || row.last_message_at || row.created_at,
  }));

  const incomingRequests = incomingRes.rows.map((row) => ({
    connectionId: row.connection_id,
    introNote: row.intro_note || '',
    createdAt: row.created_at,
    user: {
      id: row.user_id,
      fullName: row.full_name,
      college: row.college || '',
      city: row.city || '',
      avatarUrl: row.avatar_url || null,
      isOnline: Boolean(row.is_online),
    },
  }));

  return {
    metrics: {
      connectionsCount: Number(connectionsCountRes.rows[0]?.count ?? 0),
      circlesCount: Number(circlesCountRes.rows[0]?.count ?? 0),
      unreadDmsCount: Number(unreadDmsRes.rows[0]?.count ?? 0),
    },
    matchPulse: {
      score: pulseScore,
      headline: pulseHeadline,
      mutualSwapsCount,
      focusSkills,
      topMatch: topPeer
        ? {
            id: topPeer.id,
            fullName: topPeer.fullName,
            college: topPeer.college,
            matchPercent: topPeer.matchPercent,
          }
        : null,
    },
    recentActivity,
    incomingRequests,
  };
}
