-- =============================================================================
-- SkillMate v2 — PostgreSQL Database Schema
-- Clean, normalized relational model supporting:
--   1. Users & Onboarding (college, city, bio, verification, presence)
--   2. Skills Catalog & User Skill Matrix (have vs. want-to-learn)
--   3. Bidirectional Peer Connections (Connect / Sent / Accepted)
--   4. Topic Circles & Circle Membership
--   5. Unified Real-Time Messaging (1-on-1 DMs & Circle Channels + Unread tracking)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- Shared trigger helper to keep updated_at current
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- 1. Users & Onboarding Profile
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email                VARCHAR(255) NOT NULL,
  password_hash        TEXT NOT NULL,
  full_name            VARCHAR(120) NOT NULL,
  college              VARCHAR(160),
  city                 VARCHAR(120),
  bio                  TEXT,
  avatar_url           TEXT,
  is_verified          BOOLEAN NOT NULL DEFAULT FALSE,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  is_online            BOOLEAN NOT NULL DEFAULT FALSE,
  last_seen_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Case-insensitive email uniqueness without requiring citext superuser extension
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
  ON users (LOWER(email));

CREATE INDEX IF NOT EXISTS idx_users_discovery
  ON users (onboarding_completed, city, college);

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. Skills Catalog & User Skills ("Skills I Have" / "Skills I Want to Learn")
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS skills (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       VARCHAR(80) NOT NULL,
  slug       VARCHAR(90) NOT NULL UNIQUE,
  category   VARCHAR(60) NOT NULL DEFAULT 'General',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_skills (
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_id    UUID NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  kind        VARCHAR(10) NOT NULL CHECK (kind IN ('have', 'want')),
  proficiency VARCHAR(20) NOT NULL DEFAULT 'intermediate'
              CHECK (proficiency IN ('beginner', 'intermediate', 'advanced')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, skill_id, kind)
);

-- Supports fast complementary-skill matching (my 'have' <-> peer 'want' & vice versa)
CREATE INDEX IF NOT EXISTS idx_user_skills_match_lookup
  ON user_skills (skill_id, kind, user_id);

CREATE INDEX IF NOT EXISTS idx_user_skills_by_user
  ON user_skills (user_id, kind);

-- -----------------------------------------------------------------------------
-- 3. Connections (Skill-Swap Requests & Accepted Peers)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS connections (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       VARCHAR(20) NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'accepted', 'declined')),
  intro_note   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_connections_no_self CHECK (requester_id <> recipient_id)
);

-- Enforce at most one connection record between any pair of users regardless of direction
CREATE UNIQUE INDEX IF NOT EXISTS idx_connections_unique_pair
  ON connections (LEAST(requester_id, recipient_id), GREATEST(requester_id, recipient_id));

CREATE INDEX IF NOT EXISTS idx_connections_recipient_status
  ON connections (recipient_id, status);

CREATE INDEX IF NOT EXISTS idx_connections_requester_status
  ON connections (requester_id, status);

CREATE TRIGGER trg_connections_updated_at
  BEFORE UPDATE ON connections
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Topic Circles & Memberships
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS circles (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        VARCHAR(100) NOT NULL,
  slug        VARCHAR(120) NOT NULL UNIQUE,
  topic       VARCHAR(80) NOT NULL,
  description TEXT NOT NULL,
  creator_id  UUID REFERENCES users(id) ON DELETE SET NULL,
  is_private  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_circles_topic
  ON circles (topic);

CREATE TRIGGER trg_circles_updated_at
  BEFORE UPDATE ON circles
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS circle_members (
  circle_id UUID NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  user_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role      VARCHAR(20) NOT NULL DEFAULT 'member'
            CHECK (role IN ('owner', 'moderator', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (circle_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_circle_members_user
  ON circle_members (user_id);

-- -----------------------------------------------------------------------------
-- 5. Unified Messaging (1-on-1 DMs & Circle/Team Channels)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS conversations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type            VARCHAR(16) NOT NULL CHECK (type IN ('dm', 'circle')),
  circle_id       UUID UNIQUE REFERENCES circles(id) ON DELETE CASCADE,
  dm_key          VARCHAR(80) UNIQUE,
  last_message_at TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_conversations_target CHECK (
    (type = 'dm' AND dm_key IS NOT NULL AND circle_id IS NULL) OR
    (type = 'circle' AND circle_id IS NOT NULL AND dm_key IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_conversations_recent
  ON conversations (last_message_at DESC NULLS LAST);

CREATE TRIGGER trg_conversations_updated_at
  BEFORE UPDATE ON conversations
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS conversation_participants (
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  joined_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_conversation_participants_user
  ON conversation_participants (user_id);

CREATE TABLE IF NOT EXISTS messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id       UUID REFERENCES users(id) ON DELETE SET NULL,
  body            TEXT NOT NULL CHECK (char_length(trim(body)) > 0),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  edited_at       TIMESTAMPTZ,
  deleted_at      TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_time
  ON messages (conversation_id, created_at DESC);
