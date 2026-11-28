import { query, withTransaction } from '../config/db.js';
import { AppError } from '../utils/errors.js';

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
    `SELECT id, email, full_name, college, city, bio, avatar_url,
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
  const { college, city, bio, skillsHave, skillsWant } = payload;

  return withTransaction(async (client) => {
    const updatedUserRes = await client.query(
      `UPDATE users
       SET college = $2,
           city = $3,
           bio = $4,
           onboarding_completed = TRUE,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, email, full_name, college, city, bio, avatar_url,
                 is_verified, onboarding_completed, is_online, last_seen_at, created_at`,
      [userId, college.trim(), city.trim(), bio.trim()]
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
  const { fullName, college, city, bio, skillsHave, skillsWant } = payload;

  return withTransaction(async (client) => {
    const currentRes = await client.query(
      `SELECT id, email, full_name, college, city, bio, avatar_url,
              is_verified, onboarding_completed, is_online, last_seen_at, created_at
       FROM users
       WHERE id = $1`,
      [userId]
    );

    if (currentRes.rowCount === 0) {
      throw new AppError('User account not found.', 404, 'USER_NOT_FOUND');
    }

    const cur = currentRes.rows[0];
    const nextFullName = fullName !== undefined ? fullName.trim() : cur.full_name;
    const nextCollege = college !== undefined ? college.trim() : cur.college;
    const nextCity = city !== undefined ? city.trim() : cur.city;
    const nextBio = bio !== undefined ? bio.trim() : cur.bio;

    const updatedRes = await client.query(
      `UPDATE users
       SET full_name = $2,
           college = $3,
           city = $4,
           bio = $5,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, email, full_name, college, city, bio, avatar_url,
                 is_verified, onboarding_completed, is_online, last_seen_at, created_at`,
      [userId, nextFullName, nextCollege, nextCity, nextBio]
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
