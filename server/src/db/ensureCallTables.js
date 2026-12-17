import { pool } from '../config/db.js';

/**
 * Idempotently creates the 1-on-1 DM calling tables and extends `messages`
 * with `message_type` and `metadata` for inline call-event chat history.
 */
export async function ensureCallTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS call_logs (
      id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      dm_room_id   UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      room_name    VARCHAR(160) NOT NULL UNIQUE,
      caller_id    UUID REFERENCES users(id) ON DELETE SET NULL,
      callee_id    UUID REFERENCES users(id) ON DELETE SET NULL,
      call_type    VARCHAR(10) NOT NULL CHECK (call_type IN ('voice', 'video')),
      status       VARCHAR(16) NOT NULL DEFAULT 'ringing'
                   CHECK (status IN ('ringing', 'active', 'ended', 'missed', 'declined', 'busy')),
      started_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      connected_at TIMESTAMPTZ,
      ended_at     TIMESTAMPTZ,
      duration_sec INTEGER NOT NULL DEFAULT 0 CHECK (duration_sec >= 0),
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_call_logs_dm_room
      ON call_logs (dm_room_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_call_logs_participants
      ON call_logs (caller_id, callee_id, created_at DESC);

    ALTER TABLE messages
      ADD COLUMN IF NOT EXISTS message_type VARCHAR(24) NOT NULL DEFAULT 'text';

    ALTER TABLE messages
      ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;
  `);
}
