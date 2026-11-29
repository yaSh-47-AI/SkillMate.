import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { query } from '../config/db.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { signAuthToken } from '../utils/jwt.js';

const GOOGLE_CLIENT_ID =
  '624064954648-31038k3ra16c4544m00lusr9m1nqjh8f.apps.googleusercontent.com';
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);
import {
  assertUsernameAvailable,
  formatUserRow,
  getUserProfileById,
  getUserSkills,
} from '../services/userService.js';
import {
  USERNAME_REGEX,
  USERNAME_RULE_MESSAGE,
  generateUniqueUsername,
} from '../utils/username.js';

const signupSchema = z.object({
  fullName: z
    .string({ required_error: 'Full name is required' })
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(120, 'Full name must be under 120 characters'),
  username: z
    .string()
    .trim()
    .regex(USERNAME_REGEX, USERNAME_RULE_MESSAGE)
    .optional(),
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

const googleAuthSchema = z.object({
  idToken: z
    .string({ required_error: 'idToken is required' })
    .trim()
    .min(1, 'idToken is required'),
});

export const signup = asyncHandler(async (req, res) => {
  const { fullName, username, email, password } = signupSchema.parse(req.body);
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

  let finalUsername;
  if (username !== undefined) {
    finalUsername = username.toLowerCase();
    await assertUsernameAvailable({ query }, finalUsername);
  } else {
    finalUsername = await generateUniqueUsername({ query }, fullName);
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const inserted = await query(
    `INSERT INTO users (email, username, password_hash, full_name, is_online, last_seen_at)
     VALUES ($1, $2, $3, $4, TRUE, NOW())
     RETURNING id, email, username, full_name, college, city, bio, avatar_url,
               is_verified, onboarding_completed, is_online, last_seen_at, created_at`,
    [normalizedEmail, finalUsername, passwordHash, fullName]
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
    `SELECT id, email, username, password_hash, full_name, college, city, bio, avatar_url,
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

export const googleAuth = asyncHandler(async (req, res) => {
  const { idToken } = googleAuthSchema.parse(req.body);

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: GOOGLE_CLIENT_ID,
    });
    payload = ticket.getPayload();
  } catch {
    throw new AppError(
      'Invalid or expired Google token.',
      401,
      'INVALID_GOOGLE_TOKEN'
    );
  }

  if (!payload?.email) {
    throw new AppError(
      'Google account did not provide an email address.',
      400,
      'GOOGLE_EMAIL_MISSING'
    );
  }

  if (payload.email_verified === false) {
    throw new AppError(
      'Google account email is not verified.',
      401,
      'GOOGLE_EMAIL_UNVERIFIED'
    );
  }

  const normalizedEmail = payload.email.trim().toLowerCase();
  const emailPrefix = normalizedEmail.split('@')[0] || 'student';
  const displayName = (payload.name || emailPrefix).trim().slice(0, 120);
  const avatarUrl = payload.picture || null;

  const existing = await query(
    `SELECT id, email, username, full_name, college, city, bio, avatar_url,
            is_verified, onboarding_completed, is_online, last_seen_at, created_at
     FROM users
     WHERE LOWER(email) = $1`,
    [normalizedEmail]
  );

  if (existing.rowCount > 0) {
    const row = existing.rows[0];
    const updatedRes = await query(
      `UPDATE users
       SET is_online = TRUE,
           last_seen_at = NOW(),
           avatar_url = COALESCE(avatar_url, $2)
       WHERE id = $1
       RETURNING id, email, username, full_name, college, city, bio, avatar_url,
                 is_verified, onboarding_completed, is_online, last_seen_at, created_at`,
      [row.id, avatarUrl]
    );

    const { skillsHave, skillsWant } = await getUserSkills(row.id);
    const user = formatUserRow(updatedRes.rows[0], skillsHave, skillsWant);
    const token = signAuthToken(user);

    return res.json({
      token,
      user,
    });
  }

  const autoUsername = await generateUniqueUsername({ query }, emailPrefix);
  const randomPassword = crypto.randomBytes(32).toString('hex');
  const passwordHash = await bcrypt.hash(randomPassword, 12);

  const inserted = await query(
    `INSERT INTO users (
       email, username, password_hash, full_name, avatar_url,
       is_verified, is_online, last_seen_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, TRUE, NOW())
     RETURNING id, email, username, full_name, college, city, bio, avatar_url,
               is_verified, onboarding_completed, is_online, last_seen_at, created_at`,
    [
      normalizedEmail,
      autoUsername,
      passwordHash,
      displayName,
      avatarUrl,
      Boolean(payload.email_verified),
    ]
  );

  const user = formatUserRow(inserted.rows[0], [], []);
  const token = signAuthToken(user);

  return res.json({
    token,
    user,
  });
});

export const getMe = asyncHandler(async (req, res) => {
  const user = await getUserProfileById(req.user.id);
  res.json({ user });
});
