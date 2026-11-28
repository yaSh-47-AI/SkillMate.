import { query, withTransaction } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { getUserProfileById } from './userService.js';

function normalizeText(value) {
  return (value || '').trim().toLowerCase();
}

export function buildDmKey(userA, userB) {
  return userA < userB ? `${userA}:${userB}` : `${userB}:${userA}`;
}

export function computePeerMatch(currentUser, peer) {
  const myHave = new Set(currentUser.skillsHave.map((s) => s.slug));
  const myWant = new Set(currentUser.skillsWant.map((s) => s.slug));
  const peerHave = new Set(peer.skillsHave.map((s) => s.slug));
  const peerWant = new Set(peer.skillsWant.map((s) => s.slug));

  const theyTeachMe = peer.skillsHave.filter((s) => myWant.has(s.slug));
  const iTeachThem = peer.skillsWant.filter((s) => myHave.has(s.slug));
  const sharedSkills = peer.skillsHave.filter((s) => myHave.has(s.slug));

  const forwardScore =
    myWant.size > 0 ? (theyTeachMe.length / myWant.size) * 45 : 0;
  const reverseScore =
    peerWant.size > 0 ? (iTeachThem.length / peerWant.size) * 40 : 0;
  const mutualBonus =
    theyTeachMe.length > 0 && iTeachThem.length > 0 ? 12 : 0;

  const sameCity =
    normalizeText(currentUser.city) &&
    normalizeText(currentUser.city) === normalizeText(peer.city);
  const sameCollege =
    normalizeText(currentUser.college) &&
    normalizeText(currentUser.college) === normalizeText(peer.college);
  const localityBonus = sameCollege ? 8 : sameCity ? 5 : 0;
  const sharedInterestBonus = Math.min(sharedSkills.length * 4, 8);

  const raw =
    forwardScore +
    reverseScore +
    mutualBonus +
    localityBonus +
    sharedInterestBonus +
    10;

  const matchPercent = Math.min(99, Math.max(15, Math.round(raw)));

  return {
    matchPercent,
    theyTeachMe,
    iTeachThem,
    isMutualSwap: theyTeachMe.length > 0 && iTeachThem.length > 0,
    isNearby: Boolean(sameCity || sameCollege),
  };
}

function deriveConnectionState(row, currentUserId) {
  if (!row) {
    return { connectionId: null, connectionState: 'none' };
  }
  if (row.status === 'accepted') {
    return { connectionId: row.id, connectionState: 'connected' };
  }
  if (row.status === 'pending') {
    return {
      connectionId: row.id,
      connectionState: row.requester_id === currentUserId ? 'sent' : 'incoming',
    };
  }
  return { connectionId: row.id, connectionState: 'declined' };
}

export async function getDiscoverFeed(
  currentUserId,
  { q = '', filter = 'top', skill = '' } = {}
) {
  const currentUser = await getUserProfileById(currentUserId);

  const peersRes = await query(
    `SELECT u.id, u.full_name, u.college, u.city, u.bio, u.avatar_url,
            u.is_verified, u.is_online, u.last_seen_at,
            c.id AS connection_id, c.requester_id, c.recipient_id, c.status AS connection_status
     FROM users u
     LEFT JOIN connections c
       ON (c.requester_id = $1 AND c.recipient_id = u.id)
       OR (c.recipient_id = $1 AND c.requester_id = u.id)
     WHERE u.id <> $1 AND u.onboarding_completed = TRUE
     ORDER BY u.is_online DESC, u.last_seen_at DESC`,
    [currentUserId]
  );

  const peerIds = peersRes.rows.map((r) => r.id);
  const skillsByUser = new Map();

  if (peerIds.length > 0) {
    const skillRows = await query(
      `SELECT us.user_id, s.id, s.name, s.slug, s.category, us.kind, us.proficiency
       FROM user_skills us
       JOIN skills s ON s.id = us.skill_id
       WHERE us.user_id = ANY($1::uuid[])
       ORDER BY us.created_at ASC, s.name ASC`,
      [peerIds]
    );

    for (const row of skillRows.rows) {
      if (!skillsByUser.has(row.user_id)) {
        skillsByUser.set(row.user_id, { skillsHave: [], skillsWant: [] });
      }
      const bucket = skillsByUser.get(row.user_id);
      const item = {
        id: row.id,
        name: row.name,
        slug: row.slug,
        category: row.category,
        proficiency: row.proficiency,
      };
      if (row.kind === 'have') bucket.skillsHave.push(item);
      else bucket.skillsWant.push(item);
    }
  }

  // Build complementary skills rail from what peers offer that matches user wants, plus popular offerings
  const complementaryMap = new Map();
  const myWantSlugs = new Set(currentUser.skillsWant.map((s) => s.slug));

  const enrichedPeers = peersRes.rows.map((row) => {
    const skillBucket = skillsByUser.get(row.id) || {
      skillsHave: [],
      skillsWant: [],
    };
    const match = computePeerMatch(currentUser, skillBucket);
    const conn = row.connection_id
      ? {
          id: row.connection_id,
          requester_id: row.requester_id,
          recipient_id: row.recipient_id,
          status: row.connection_status,
        }
      : null;
    const { connectionId, connectionState } = deriveConnectionState(
      conn,
      currentUserId
    );

    for (const offered of skillBucket.skillsHave) {
      const existing = complementaryMap.get(offered.slug);
      const isWantedByMe = myWantSlugs.has(offered.slug);
      if (existing) {
        existing.peerCount += 1;
      } else {
        complementaryMap.set(offered.slug, {
          slug: offered.slug,
          name: offered.name,
          peerCount: 1,
          matchesMyWant: isWantedByMe,
        });
      }
    }

    return {
      id: row.id,
      fullName: row.full_name,
      college: row.college ?? '',
      city: row.city ?? '',
      bio: row.bio ?? '',
      avatarUrl: row.avatar_url ?? null,
      isVerified: Boolean(row.is_verified),
      isOnline: Boolean(row.is_online),
      lastSeenAt: row.last_seen_at,
      skillsHave: skillBucket.skillsHave,
      skillsWant: skillBucket.skillsWant,
      matchPercent: match.matchPercent,
      theyTeachMe: match.theyTeachMe,
      iTeachThem: match.iTeachThem,
      isMutualSwap: match.isMutualSwap,
      isNearby: match.isNearby,
      connectionId,
      connectionState,
    };
  });

  const complementarySkills = Array.from(complementaryMap.values())
    .sort((a, b) => {
      if (a.matchesMyWant !== b.matchesMyWant) return a.matchesMyWant ? -1 : 1;
      return b.peerCount - a.peerCount || a.name.localeCompare(b.name);
    })
    .slice(0, 14);

  const searchNeedle = normalizeText(q);
  const skillNeedle = normalizeText(skill);

  let filtered = enrichedPeers.filter((peer) => {
    if (filter === 'online' && !peer.isOnline) return false;
    if (filter === 'swaps' && !peer.isMutualSwap) return false;
    if (filter === 'nearby' && !peer.isNearby) return false;

    if (skillNeedle) {
      const hasSkill =
        peer.skillsHave.some(
          (s) => s.slug === skillNeedle || normalizeText(s.name) === skillNeedle
        ) ||
        peer.skillsWant.some(
          (s) => s.slug === skillNeedle || normalizeText(s.name) === skillNeedle
        );
      if (!hasSkill) return false;
    }

    if (searchNeedle) {
      const haystack = [
        peer.fullName,
        peer.college,
        peer.city,
        peer.bio,
        ...peer.skillsHave.map((s) => s.name),
        ...peer.skillsWant.map((s) => s.name),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(searchNeedle)) return false;
    }

    return true;
  });

  filtered.sort((a, b) => {
    if (b.matchPercent !== a.matchPercent) return b.matchPercent - a.matchPercent;
    if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
    return a.fullName.localeCompare(b.fullName);
  });

  return {
    peers: filtered,
    complementarySkills,
  };
}

export async function requestConnection(requesterId, recipientId, introNote = '') {
  if (requesterId === recipientId) {
    throw new AppError('You cannot connect with yourself.', 400, 'SELF_CONNECTION');
  }

  return withTransaction(async (client) => {
    const recipientCheck = await client.query(
      `SELECT id FROM users WHERE id = $1`,
      [recipientId]
    );
    if (recipientCheck.rowCount === 0) {
      throw new AppError('Peer profile not found.', 404, 'USER_NOT_FOUND');
    }

    const existingRes = await client.query(
      `SELECT id, requester_id, recipient_id, status, intro_note, created_at, updated_at
       FROM connections
       WHERE LEAST(requester_id, recipient_id) = LEAST($1::uuid, $2::uuid)
         AND GREATEST(requester_id, recipient_id) = GREATEST($1::uuid, $2::uuid)`,
      [requesterId, recipientId]
    );

    if (existingRes.rowCount > 0) {
      const existing = existingRes.rows[0];
      if (existing.status === 'accepted') {
        throw new AppError('You are already connected with this peer.', 409, 'ALREADY_CONNECTED');
      }

      if (existing.status === 'pending') {
        if (existing.requester_id === requesterId) {
          return {
            connection: existing,
            connectionState: 'sent',
          };
        }

        // Recipient had already sent us a request — accept mutually and open DM
        const acceptedRes = await client.query(
          `UPDATE connections
           SET status = 'accepted', updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [existing.id]
        );
        await ensureDmConversation(client, requesterId, recipientId);
        return {
          connection: acceptedRes.rows[0],
          connectionState: 'connected',
        };
      }

      // Previously declined -> reset to pending from new requester
      const reopenedRes = await client.query(
        `UPDATE connections
         SET requester_id = $2,
             recipient_id = $3,
             status = 'pending',
             intro_note = NULLIF($4, ''),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [existing.id, requesterId, recipientId, introNote.trim()]
      );
      return {
        connection: reopenedRes.rows[0],
        connectionState: 'sent',
      };
    }

    const insertedRes = await client.query(
      `INSERT INTO connections (requester_id, recipient_id, status, intro_note)
       VALUES ($1, $2, 'pending', NULLIF($3, ''))
       RETURNING *`,
      [requesterId, recipientId, introNote.trim()]
    );

    return {
      connection: insertedRes.rows[0],
      connectionState: 'sent',
    };
  });
}

export async function respondToConnection(connectionId, currentUserId, action) {
  return withTransaction(async (client) => {
    const foundRes = await client.query(
      `SELECT * FROM connections WHERE id = $1`,
      [connectionId]
    );
    if (foundRes.rowCount === 0) {
      throw new AppError('Connection request not found.', 404, 'CONNECTION_NOT_FOUND');
    }

    const conn = foundRes.rows[0];
    const isRecipient = conn.recipient_id === currentUserId;
    const isRequester = conn.requester_id === currentUserId;

    if (!isRecipient && !isRequester) {
      throw new AppError('Not authorized for this connection.', 403, 'FORBIDDEN');
    }

    if (action === 'cancel') {
      if (!isRequester || conn.status !== 'pending') {
        throw new AppError('Only pending outgoing requests can be cancelled.', 400, 'INVALID_ACTION');
      }
      await client.query(`DELETE FROM connections WHERE id = $1`, [connectionId]);
      return { connection: null, connectionState: 'none' };
    }

    if (!isRecipient) {
      throw new AppError('Only the recipient can accept or decline this request.', 403, 'FORBIDDEN');
    }

    const nextStatus = action === 'accept' ? 'accepted' : 'declined';
    const updatedRes = await client.query(
      `UPDATE connections
       SET status = $2, updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [connectionId, nextStatus]
    );

    if (nextStatus === 'accepted') {
      await ensureDmConversation(client, conn.requester_id, conn.recipient_id);
    }

    return {
      connection: updatedRes.rows[0],
      connectionState: nextStatus === 'accepted' ? 'connected' : 'declined',
    };
  });
}

export async function ensureDmConversation(client, userA, userB) {
  const dmKey = buildDmKey(userA, userB);
  const convRes = await client.query(
    `INSERT INTO conversations (type, dm_key)
     VALUES ('dm', $1)
     ON CONFLICT (dm_key) DO UPDATE SET dm_key = EXCLUDED.dm_key
     RETURNING id`,
    [dmKey]
  );
  const conversationId = convRes.rows[0].id;

  await client.query(
    `INSERT INTO conversation_participants (conversation_id, user_id)
     VALUES ($1, $2), ($1, $3)
     ON CONFLICT (conversation_id, user_id) DO NOTHING`,
    [conversationId, userA, userB]
  );

  return conversationId;
}
