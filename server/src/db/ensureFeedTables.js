import { pool } from '../config/db.js';

/**
 * Idempotently creates the Feed feature tables and indexes on server boot.
 * Safe to run repeatedly; does not modify existing tables or triggers.
 */
export async function ensureFeedTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS posts (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title      TEXT NOT NULL,
      body       TEXT NOT NULL DEFAULT '',
      media_url  TEXT,
      media_type TEXT CHECK (media_type IN ('image', 'video')),
      skill_tag  TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_posts_created_at
      ON posts (created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_posts_skill_tag
      ON posts (LOWER(skill_tag))
      WHERE skill_tag IS NOT NULL;

    CREATE TABLE IF NOT EXISTS post_votes (
      post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      vote    SMALLINT NOT NULL CHECK (vote IN (1, -1)),
      PRIMARY KEY (post_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_post_votes_post_id
      ON post_votes (post_id);

    CREATE TABLE IF NOT EXISTS post_comments (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      post_id    UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content    TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_post_comments_post_id
      ON post_comments (post_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS post_saves (
      post_id    UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (post_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_post_saves_user_id
      ON post_saves (user_id, created_at DESC);
  `);
}
