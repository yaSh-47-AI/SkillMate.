import crypto from 'node:crypto';
import { query, withTransaction } from '../config/db.js';
import { AppError } from '../utils/errors.js';

function slugifyCircle(name) {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'circle';
}

function formatCircleRow(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    topic: row.topic,
    description: row.description,
    creatorId: row.creator_id,
    isPrivate: Boolean(row.is_private),
    memberCount: Number(row.member_count ?? 0),
    isMember: Boolean(row.is_member),
    memberRole: row.member_role ?? null,
    conversationId: row.conversation_id ?? null,
    lastMessageAt: row.last_message_at ?? null,
    createdAt: row.created_at,
  };
}

async function getCircleByIdForUser(executor, circleId, userId) {
  const res = await executor.query(
    `SELECT c.id, c.name, c.slug, c.topic, c.description, c.creator_id,
            c.is_private, c.created_at,
            conv.id AS conversation_id, conv.last_message_at,
            COUNT(cm_all.user_id)::int AS member_count,
            BOOL_OR(cm_all.user_id = $2) AS is_member,
            MAX(CASE WHEN cm_all.user_id = $2 THEN cm_all.role END) AS member_role
     FROM circles c
     LEFT JOIN conversations conv ON conv.circle_id = c.id AND conv.type = 'circle'
     LEFT JOIN circle_members cm_all ON cm_all.circle_id = c.id
     WHERE c.id = $1
     GROUP BY c.id, conv.id`,
    [circleId, userId]
  );

  if (res.rowCount === 0) {
    throw new AppError('Circle not found.', 404, 'CIRCLE_NOT_FOUND');
  }
  return formatCircleRow(res.rows[0]);
}

export async function listCircles(userId, { q = '', topic = '' } = {}) {
  const searchNeedle = q.trim();
  const topicNeedle = topic.trim();

  const topicsRes = await query(
    `SELECT DISTINCT topic
     FROM circles c
     LEFT JOIN circle_members cm ON cm.circle_id = c.id AND cm.user_id = $1
     WHERE c.is_private = FALSE OR cm.user_id IS NOT NULL
     ORDER BY topic ASC`,
    [userId]
  );

  const params = [userId];
  const conditions = [`(c.is_private = FALSE OR cm_me.user_id IS NOT NULL)`];

  if (searchNeedle) {
    params.push(`%${searchNeedle}%`);
    const idx = params.length;
    conditions.push(
      `(c.name ILIKE $${idx} OR c.topic ILIKE $${idx} OR c.description ILIKE $${idx})`
    );
  }

  if (topicNeedle && topicNeedle.toLowerCase() !== 'all') {
    params.push(topicNeedle);
    const idx = params.length;
    conditions.push(`LOWER(c.topic) = LOWER($${idx})`);
  }

  const res = await query(
    `SELECT c.id, c.name, c.slug, c.topic, c.description, c.creator_id,
            c.is_private, c.created_at,
            conv.id AS conversation_id, conv.last_message_at,
            COUNT(cm_all.user_id)::int AS member_count,
            (cm_me.user_id IS NOT NULL) AS is_member,
            cm_me.role AS member_role
     FROM circles c
     LEFT JOIN conversations conv ON conv.circle_id = c.id AND conv.type = 'circle'
     LEFT JOIN circle_members cm_all ON cm_all.circle_id = c.id
     LEFT JOIN circle_members cm_me ON cm_me.circle_id = c.id AND cm_me.user_id = $1
     WHERE ${conditions.join(' AND ')}
     GROUP BY c.id, conv.id, cm_me.user_id, cm_me.role
     ORDER BY is_member DESC, member_count DESC, c.created_at DESC`,
    params
  );

  const formatted = res.rows.map(formatCircleRow);
  const myCircles = formatted.filter((c) => c.isMember);
  const exploreCircles = formatted.filter((c) => !c.isMember);

  return {
    myCircles,
    exploreCircles,
    topics: topicsRes.rows.map((r) => r.topic),
  };
}

export async function createCircle(userId, { name, topic, description, isPrivate = false }) {
  return withTransaction(async (client) => {
    const baseSlug = slugifyCircle(name);
    const collision = await client.query(`SELECT id FROM circles WHERE slug = $1`, [baseSlug]);
    const finalSlug =
      collision.rowCount > 0
        ? `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`
        : baseSlug;

    const circleRes = await client.query(
      `INSERT INTO circles (name, slug, topic, description, creator_id, is_private)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [name.trim(), finalSlug, topic.trim(), description.trim(), userId, Boolean(isPrivate)]
    );
    const circleId = circleRes.rows[0].id;

    await client.query(
      `INSERT INTO circle_members (circle_id, user_id, role)
       VALUES ($1, $2, 'owner')`,
      [circleId, userId]
    );

    const convRes = await client.query(
      `INSERT INTO conversations (type, circle_id)
       VALUES ('circle', $1)
       RETURNING id`,
      [circleId]
    );

    await client.query(
      `INSERT INTO conversation_participants (conversation_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT (conversation_id, user_id) DO NOTHING`,
      [convRes.rows[0].id, userId]
    );

    return getCircleByIdForUser(client, circleId, userId);
  });
}

export async function joinCircle(userId, circleId) {
  return withTransaction(async (client) => {
    const circleCheck = await client.query(
      `SELECT id, is_private FROM circles WHERE id = $1`,
      [circleId]
    );
    if (circleCheck.rowCount === 0) {
      throw new AppError('Circle not found.', 404, 'CIRCLE_NOT_FOUND');
    }

    const existingMember = await client.query(
      `SELECT 1 FROM circle_members WHERE circle_id = $1 AND user_id = $2`,
      [circleId, userId]
    );

    if (circleCheck.rows[0].is_private && existingMember.rowCount === 0) {
      throw new AppError('This circle is private.', 403, 'CIRCLE_PRIVATE');
    }

    await client.query(
      `INSERT INTO circle_members (circle_id, user_id, role)
       VALUES ($1, $2, 'member')
       ON CONFLICT (circle_id, user_id) DO NOTHING`,
      [circleId, userId]
    );

    const convRes = await client.query(
      `INSERT INTO conversations (type, circle_id)
       VALUES ('circle', $1)
       ON CONFLICT (circle_id) DO UPDATE SET circle_id = EXCLUDED.circle_id
       RETURNING id`,
      [circleId]
    );
    const conversationId = convRes.rows[0].id;

    await client.query(
      `INSERT INTO conversation_participants (conversation_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT (conversation_id, user_id) DO NOTHING`,
      [conversationId, userId]
    );

    return getCircleByIdForUser(client, circleId, userId);
  });
}

export async function leaveCircle(userId, circleId) {
  return withTransaction(async (client) => {
    const circleCheck = await client.query(`SELECT id FROM circles WHERE id = $1`, [
      circleId,
    ]);
    if (circleCheck.rowCount === 0) {
      throw new AppError('Circle not found.', 404, 'CIRCLE_NOT_FOUND');
    }

    await client.query(
      `DELETE FROM circle_members WHERE circle_id = $1 AND user_id = $2`,
      [circleId, userId]
    );

    await client.query(
      `DELETE FROM conversation_participants cp
       USING conversations conv
       WHERE cp.conversation_id = conv.id
         AND conv.type = 'circle'
         AND conv.circle_id = $1
         AND cp.user_id = $2`,
      [circleId, userId]
    );

    return { left: true, circleId };
  });
}
