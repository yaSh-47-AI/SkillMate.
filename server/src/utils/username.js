export const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;

export const USERNAME_RULE_MESSAGE =
  'Username must be 3–24 characters using only lowercase letters, numbers, and underscores.';

/**
 * Derives a valid 3–20 char base handle from a user's full name.
 */
export function deriveUsernameBase(fullName = '') {
  let base = String(fullName)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');

  if (base.length < 3) {
    base = `${base || 'user'}_sm`.replace(/^_+/, '');
    if (base.length < 3) base = 'user_sm';
  }

  return base.slice(0, 20).replace(/_+$/g, '') || 'user';
}

/**
 * Generates a unique lowercase username against existing rows in `users`.
 */
export async function generateUniqueUsername(executor, fullName) {
  const base = deriveUsernameBase(fullName);
  const existing = await executor.query(
    `SELECT LOWER(username) AS uname
     FROM users
     WHERE username IS NOT NULL
       AND LOWER(username) LIKE $1`,
    [`${base}%`]
  );
  const taken = new Set(existing.rows.map((r) => r.uname));

  if (!taken.has(base)) return base;

  let suffix = 2;
  while (taken.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`.slice(0, 24);
}
