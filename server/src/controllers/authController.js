import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '../config/db.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { signAuthToken } from '../utils/jwt.js';
import { formatUserRow, getUserProfileById, getUserSkills } from '../services/userService.js';

const signupSchema = z.object({
  fullName: z
    .string({ required_error: 'Full name is required' })
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(120, 'Full name must be under 120 characters'),
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .email('Please enter a valid email address')
    .max(255),
  password: z
    .string({ required_error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be under 128 characters'),
});

const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .email('Please enter a valid email address'),
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required'),
});

export const signup = asyncHandler(async (req, res) => {
  const { fullName, email, password } = signupSchema.parse(req.body);
  const normalizedEmail = email.toLowerCase();

  const existing = await query(`SELECT id FROM users WHERE LOWER(email) = $1`, [
    normalizedEmail,
  ]);

  if (existing.rowCount > 0) {
    throw new AppError(
      'An account with that email already exists.',
      409,
      'EMAIL_TAKEN'
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const inserted = await query(
    `INSERT INTO users (email, password_hash, full_name, is_online, last_seen_at)
     VALUES ($1, $2, $3, TRUE, NOW())
     RETURNING id, email, full_name, college, city, bio, avatar_url,
               is_verified, onboarding_completed, is_online, last_seen_at, created_at`,
    [normalizedEmail, passwordHash, fullName]
  );

  const user = formatUserRow(inserted.rows[0], [], []);
  const token = signAuthToken(user);

  res.status(201).json({
    token,
    user,
  });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const normalizedEmail = email.toLowerCase();

  const found = await query(
    `SELECT id, email, password_hash, full_name, college, city, bio, avatar_url,
            is_verified, onboarding_completed, is_online, last_seen_at, created_at
     FROM users
     WHERE LOWER(email) = $1`,
    [normalizedEmail]
  );

  if (found.rowCount === 0) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  const row = found.rows[0];
  const passwordOk = await bcrypt.compare(password, row.password_hash);
  if (!passwordOk) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  await query(`UPDATE users SET is_online = TRUE, last_seen_at = NOW() WHERE id = $1`, [
    row.id,
  ]);

  const { skillsHave, skillsWant } = await getUserSkills(row.id);
  const user = formatUserRow({ ...row, is_online: true }, skillsHave, skillsWant);
  const token = signAuthToken(user);

  res.json({
    token,
    user,
  });
});

export const getMe = asyncHandler(async (req, res) => {
  const user = await getUserProfileById(req.user.id);
  res.json({ user });
});
