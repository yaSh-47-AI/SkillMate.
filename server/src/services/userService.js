import { query, withTransaction } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { formatPostRow } from '../utils/formatPost.js';

export function slugifySkill(rawName) {
  const normalized = rawName
    .trim()
    .toLowerCase()
    .replace(/\+\+/g, ' plusplus ')
    .replace(/#/g, ' sharp ')
    .replace(/\./g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return normalized || 'skill';
}

export function formatUserRow(row, skillsHave = [], skillsWant = []) {
  return {
    id: row.id,
    email: row.email,
    username: row.username ?? '',
    fullName: row.full_name,
    college: row.college ?? '',
    city: row.city ?? '',
    bio: row.bio ?? '',
    avatarUrl: row.avatar_url ?? null,
    isVerified: Boolean(row.is_verified),
    onboardingCompleted: Boolean(row.onboarding_completed),
    isOnline: Boolean(row.is_online),
    lastSeenAt: row.last_seen_at,
    createdAt: row.created_at,
    skillsHave,
    skillsWant,
  };
}

export async function assertUsernameAvailable(executor, username, excludeUserId = null) {
  const params = [username.toLowerCase()];
  let sql = `SELECT id FROM users WHERE LOWER(username) = $1`;
  if (excludeUserId) {
    params.push(excludeUserId);
    sql += ` AND id <> $2`;
  }
  const existing = await executor.query(sql, params);
  if (existing.rowCount > 0) {
    throw new AppError('That username is already taken', 409, 'USERNAME_TAKEN');
  }
}

export async function getUserSkills(userId, client = null) {
  const executor = client ?? { query };
  const res = await executor.query(
    `SELECT s.id, s.name, s.slug, s.category, us.kind, us.proficiency
     FROM user_skills us
     JOIN skills s ON s.id = us.skill_id
     WHERE us.user_id = $1
     ORDER BY us.created_at ASC, s.name ASC`,
    [userId]
  );

  const skillsHave = [];
  const skillsWant = [];

  for (const row of res.rows) {
    const item = {
      id: row.id,
      name: row.name,
      slug: row.slug,
      category: row.category,
      proficiency: row.proficiency,
    };
    if (row.kind === 'have') {
      skillsHave.push(item);
    } else {
      skillsWant.push(item);
    }
  }

  return { skillsHave, skillsWant };
}

export async function getUserProfileById(userId) {
  const userRes = await query(
    `SELECT id, email, username, full_name, college, city, bio, avatar_url,
            is_verified, onboarding_completed, is_online, last_seen_at, created_at
     FROM users
     WHERE id = $1`,
    [userId]
  );

  if (userRes.rowCount === 0) {
    throw new AppError('User account not found.', 404, 'USER_NOT_FOUND');
  }

  const { skillsHave, skillsWant } = await getUserSkills(userId);
  return formatUserRow(userRes.rows[0], skillsHave, skillsWant);
}

function normalizeSkillInputs(items) {
  const seen = new Set();
  const normalized = [];

  for (const entry of items) {
    const rawName = typeof entry === 'string' ? entry : entry.name;
    const proficiency =
      typeof entry === 'object' && entry.proficiency ? entry.proficiency : 'intermediate';
    const cleanName = rawName.trim().replace(/\s+/g, ' ');
    if (!cleanName) continue;

    const slug = slugifySkill(cleanName);
    if (seen.has(slug)) continue;
    seen.add(slug);

    normalized.push({
      name: cleanName,
      slug,
      proficiency,
    });
  }

  return normalized;
}

async function replaceUserSkillsByKind(client, userId, items, kind) {
  const list = normalizeSkillInputs(items);
  if (list.length === 0) {
    throw new AppError(
      `Please keep at least one skill in ${kind === 'have' ? 'Skills I Have' : 'Skills I Want'}.`,
      400,
      'SKILLS_REQUIRED'
    );
  }

  await client.query(`DELETE FROM user_skills WHERE user_id = $1 AND kind = $2`, [
    userId,
    kind,
  ]);

  for (const item of list) {
    const skillRes = await client.query(
      `INSERT INTO skills (name, slug, category)
       VALUES ($1, $2, 'General')
       ON CONFLICT (slug) DO UPDATE SET name = skills.name
       RETURNING id`,
      [item.name, item.slug]
    );
    const skillId = skillRes.rows[0].id;

    await client.query(
      `INSERT INTO user_skills (user_id, skill_id, kind, proficiency)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, skill_id, kind) DO UPDATE
         SET proficiency = EXCLUDED.proficiency`,
      [userId, skillId, kind, item.proficiency]
    );
  }
}

export async function saveOnboardingProfile(userId, payload) {
  const { username, college, city, bio, skillsHave, skillsWant } = payload;

  return withTransaction(async (client) => {
    if (username !== undefined) {
      await assertUsernameAvailable(client, username, userId);
    }

    const updatedUserRes = await client.query(
      `UPDATE users
       SET username = COALESCE($2, username),
           college = $3,
           city = $4,
           bio = $5,
           onboarding_completed = TRUE,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, email, username, full_name, college, city, bio, avatar_url,
                 is_verified, onboarding_completed, is_online, last_seen_at, created_at`,
      [
        userId,
        username !== undefined ? username.toLowerCase() : null,
        college.trim(),
        city.trim(),
        bio.trim(),
      ]
    );

    if (updatedUserRes.rowCount === 0) {
      throw new AppError('User account not found.', 404, 'USER_NOT_FOUND');
    }

    await replaceUserSkillsByKind(client, userId, skillsHave, 'have');
    await replaceUserSkillsByKind(client, userId, skillsWant, 'want');

    const { skillsHave: savedHave, skillsWant: savedWant } = await getUserSkills(
      userId,
      client
    );

    return formatUserRow(updatedUserRes.rows[0], savedHave, savedWant);
  });
}

export async function updateUserProfile(userId, payload) {
  const { fullName, username, college, city, bio, skillsHave, skillsWant } = payload;

  return withTransaction(async (client) => {
    const currentRes = await client.query(
      `SELECT id, email, username, full_name, college, city, bio, avatar_url,
              is_verified, onboarding_completed, is_online, last_seen_at, created_at
       FROM users
       WHERE id = $1`,
      [userId]
    );

    if (currentRes.rowCount === 0) {
      throw new AppError('User account not found.', 404, 'USER_NOT_FOUND');
    }

    const cur = currentRes.rows[0];
    const nextUsername =
      username !== undefined ? username.trim().toLowerCase() : cur.username;

    if (username !== undefined) {
      await assertUsernameAvailable(client, nextUsername, userId);
    }

    const nextFullName = fullName !== undefined ? fullName.trim() : cur.full_name;
    const nextCollege = college !== undefined ? college.trim() : cur.college;
    const nextCity = city !== undefined ? city.trim() : cur.city;
    const nextBio = bio !== undefined ? bio.trim() : cur.bio;

    const updatedRes = await client.query(
      `UPDATE users
       SET full_name = $2,
           username = $3,
           college = $4,
           city = $5,
           bio = $6,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, email, username, full_name, college, city, bio, avatar_url,
                 is_verified, onboarding_completed, is_online, last_seen_at, created_at`,
      [userId, nextFullName, nextUsername, nextCollege, nextCity, nextBio]
    );

    if (skillsHave !== undefined) {
      await replaceUserSkillsByKind(client, userId, skillsHave, 'have');
    }
    if (skillsWant !== undefined) {
      await replaceUserSkillsByKind(client, userId, skillsWant, 'want');
    }

    const { skillsHave: savedHave, skillsWant: savedWant } = await getUserSkills(
      userId,
      client
    );

    return formatUserRow(updatedRes.rows[0], savedHave, savedWant);
  });
}

export async function getPublicProfileByUsername(username, viewerId) {
  const userRes = await query(
    `SELECT
       u.id,
       u.full_name,
       u.username,
       u.college,
       u.city,
       u.bio,
       u.avatar_url,
       u.is_verified,
       u.is_online,
       u.created_at,
       (SELECT COUNT(*) FROM user_follows WHERE following_id = u.id) AS followers_count,
       (SELECT COUNT(*) FROM user_follows WHERE follower_id = u.id) AS following_count,
       (SELECT COUNT(*) FROM posts WHERE user_id = u.id) AS posts_count,
       EXISTS (
         SELECT 1 FROM user_follows
         WHERE follower_id = $2 AND following_id = u.id
       ) AS is_following
     FROM users u
     WHERE LOWER(u.username) = LOWER($1)`,
    [username.trim(), viewerId]
  );

  if (userRes.rowCount === 0) {
    throw new AppError('User profile not found.', 404, 'USER_NOT_FOUND');
  }

  const row = userRes.rows[0];
  const [{ skillsHave, skillsWant }, postsRes] = await Promise.all([
    getUserSkills(row.id),
    query(
      `
      SELECT
        p.id,
        p.user_id,
        p.title,
        p.body,
        p.media_url,
        p.media_type,
        p.skill_tag,
        p.created_at,
        u.id AS author_id,
        u.full_name AS author_name,
        u.username AS author_username,
        u.college AS author_college,
        u.avatar_url AS author_avatar_url,
        COALESCE(v.likes_count, 0) AS likes_count,
        COALESCE(v.dislikes_count, 0) AS dislikes_count,
        COALESCE(c.comments_count, 0) AS comments_count,
        COALESCE(uv.vote, 0) AS user_vote,
        (ps.post_id IS NOT NULL) AS is_saved,
        EXISTS (
          SELECT 1 FROM user_follows uf
          WHERE uf.follower_id = $2 AND uf.following_id = p.user_id
        ) AS author_is_following
      FROM posts p
      JOIN users u ON u.id = p.user_id
      LEFT JOIN (
        SELECT
          post_id,
          COUNT(*) FILTER (WHERE vote = 1) AS likes_count,
          COUNT(*) FILTER (WHERE vote = -1) AS dislikes_count
        FROM post_votes
        GROUP BY post_id
      ) v ON v.post_id = p.id
      LEFT JOIN (
        SELECT post_id, COUNT(*) AS comments_count
        FROM post_comments
        GROUP BY post_id
      ) c ON c.post_id = p.id
      LEFT JOIN post_votes uv
        ON uv.post_id = p.id AND uv.user_id = $2
      LEFT JOIN post_saves ps
        ON ps.post_id = p.id AND ps.user_id = $2
      WHERE p.user_id = $1
      ORDER BY p.created_at DESC
      LIMIT 60
      `,
      [row.id, viewerId]
    ),
  ]);

  const isMe = row.id === viewerId;

  return {
    profile: {
      id: row.id,
      name: row.full_name,
      fullName: row.full_name,
      username: row.username,
      college: row.college ?? '',
      city: row.city ?? '',
      bio: row.bio ?? '',
      avatar: row.avatar_url ?? null,
      avatarUrl: row.avatar_url ?? null,
      skills_have: skillsHave,
      skills_want: skillsWant,
      skillsHave,
      skillsWant,
      followers_count: Number(row.followers_count || 0),
      following_count: Number(row.following_count || 0),
      posts_count: Number(row.posts_count || 0),
      is_following: isMe ? false : Boolean(row.is_following),
      is_me: isMe,
      isOnline: Boolean(row.is_online),
      isVerified: Boolean(row.is_verified),
      createdAt: row.created_at,
    },
    posts: postsRes.rows.map(formatPostRow),
  };
}

export async function toggleFollowUser(followerId, targetUserId) {
  if (followerId === targetUserId) {
    throw new AppError('You cannot follow yourself.', 400, 'CANNOT_FOLLOW_SELF');
  }

  return withTransaction(async (client) => {
    const userCheck = await client.query(`SELECT id FROM users WHERE id = $1`, [
      targetUserId,
    ]);
    if (userCheck.rowCount === 0) {
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }

    const deleted = await client.query(
      `DELETE FROM user_follows
       WHERE follower_id = $1 AND following_id = $2
       RETURNING follower_id`,
      [followerId, targetUserId]
    );

    let following = false;
    if (deleted.rowCount === 0) {
      await client.query(
        `INSERT INTO user_follows (follower_id, following_id)
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [followerId, targetUserId]
      );
      following = true;
    }

    const countRes = await client.query(
      `SELECT COUNT(*) AS count FROM user_follows WHERE following_id = $1`,
      [targetUserId]
    );

    return {
      following,
      followers_count: Number(countRes.rows[0].count || 0),
    };
  });
}
