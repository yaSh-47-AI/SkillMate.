import { query } from '../config/db.js';
import { asyncHandler } from '../utils/errors.js';

export const listSkills = asyncHandler(async (req, res) => {
  const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  if (search) {
    const result = await query(
      `SELECT id, name, slug, category
       FROM skills
       WHERE name ILIKE $1 OR category ILIKE $1
       ORDER BY name ASC
       LIMIT 40`,
      [`%${search}%`]
    );
    return res.json({ skills: result.rows });
  }

  const result = await query(
    `SELECT id, name, slug, category
     FROM skills
     ORDER BY category ASC, name ASC
     LIMIT 80`
  );
  return res.json({ skills: result.rows });
});
