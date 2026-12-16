import { pool } from '../config/db.js';

const DEFAULT_GLOBAL_STICKERS = [
  {
    name: 'Ship It',
    keywords: ['ship', 'deploy', 'launch', 'rocket', 'done'],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#18181B"/><circle cx="64" cy="64" r="46" fill="#6366F1" fill-opacity="0.18" stroke="#6366F1" stroke-width="3"/><text x="64" y="58" text-anchor="middle" fill="#FAFAFA" font-family="system-ui,sans-serif" font-size="22" font-weight="800">SHIP</text><text x="64" y="84" text-anchor="middle" fill="#818CF8" font-family="system-ui,sans-serif" font-size="20" font-weight="700">IT!</text></svg>`,
  },
  {
    name: 'GG',
    keywords: ['gg', 'good', 'win', 'nice', 'grats'],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#18181B"/><circle cx="64" cy="64" r="46" fill="#10B981" fill-opacity="0.16" stroke="#10B981" stroke-width="3"/><text x="64" y="75" text-anchor="middle" fill="#10B981" font-family="system-ui,sans-serif" font-size="38" font-weight="900">GG</text></svg>`,
  },
  {
    name: '100%',
    keywords: ['100', 'perfect', 'agree', 'facts', 'yes'],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#18181B"/><rect x="14" y="28" width="100" height="72" rx="18" fill="#6366F1" fill-opacity="0.2" stroke="#818CF8" stroke-width="3"/><text x="64" y="76" text-anchor="middle" fill="#FAFAFA" font-family="system-ui,sans-serif" font-size="32" font-weight="900">100%</text></svg>`,
  },
  {
    name: 'Debug Mode',
    keywords: ['bug', 'debug', 'fix', 'code', 'dev'],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#18181B"/><circle cx="64" cy="64" r="46" fill="#F43F5E" fill-opacity="0.16" stroke="#F43F5E" stroke-width="3"/><text x="64" y="58" text-anchor="middle" fill="#FAFAFA" font-family="system-ui,sans-serif" font-size="19" font-weight="800">DEBUG</text><text x="64" y="82" text-anchor="middle" fill="#FDA4AF" font-family="system-ui,sans-serif" font-size="16" font-weight="700">MODE</text></svg>`,
  },
  {
    name: 'Big Brain',
    keywords: ['idea', 'smart', 'brain', 'think', 'aha'],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#18181B"/><circle cx="64" cy="64" r="46" fill="#F59E0B" fill-opacity="0.16" stroke="#F59E0B" stroke-width="3"/><text x="64" y="60" text-anchor="middle" fill="#FAFAFA" font-family="system-ui,sans-serif" font-size="20" font-weight="800">AHA!</text><text x="64" y="83" text-anchor="middle" fill="#FCD34D" font-family="system-ui,sans-serif" font-size="15" font-weight="700">IDEA</text></svg>`,
  },
  {
    name: 'Study Grind',
    keywords: ['study', 'focus', 'coffee', 'grind', 'learn'],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#18181B"/><rect x="16" y="24" width="96" height="80" rx="20" fill="#6366F1" fill-opacity="0.14" stroke="#6366F1" stroke-width="3"/><text x="64" y="59" text-anchor="middle" fill="#FAFAFA" font-family="system-ui,sans-serif" font-size="18" font-weight="800">FOCUS</text><text x="64" y="83" text-anchor="middle" fill="#818CF8" font-family="system-ui,sans-serif" font-size="16" font-weight="700">TIME</text></svg>`,
  },
];

/**
 * Idempotently creates/extends Discord-grade server, channel, thread, rich message,
 * reaction, bookmark, sticker, poll, and automod tables on server boot.
 */
export async function ensureDiscordTables() {
  await pool.query(`
    CREATE OR REPLACE FUNCTION set_updated_at()
    RETURNS TRIGGER AS $$
    BEGIN
      NEW.updated_at = NOW();
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    -- -------------------------------------------------------------------------
    -- 1. Servers, Roles, Members
    -- -------------------------------------------------------------------------
    CREATE TABLE IF NOT EXISTS servers (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name            VARCHAR(100) NOT NULL,
      description     TEXT NOT NULL DEFAULT '',
      icon_url        TEXT,
      owner_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      is_discoverable BOOLEAN NOT NULL DEFAULT FALSE,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_servers_owner_id ON servers (owner_id);
    CREATE INDEX IF NOT EXISTS idx_servers_discoverable
      ON servers (is_discoverable, created_at DESC)
      WHERE is_discoverable = TRUE;

    CREATE TABLE IF NOT EXISTS server_roles (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      server_id   UUID NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
      name        VARCHAR(60) NOT NULL,
      color       VARCHAR(20),
      position    INT NOT NULL DEFAULT 0,
      is_default  BOOLEAN NOT NULL DEFAULT FALSE,
      permissions JSONB NOT NULL DEFAULT '{
        "manage_channels": false,
        "manage_messages": false,
        "manage_threads": false,
        "send_messages": true,
        "pin_messages": false,
        "create_announcements": false,
        "automod_bypass": false
      }'::jsonb,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_server_roles_server
      ON server_roles (server_id, position DESC);

    CREATE TABLE IF NOT EXISTS server_members (
      server_id  UUID NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
      user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role_id    UUID REFERENCES server_roles(id) ON DELETE SET NULL,
      role_ids   UUID[] NOT NULL DEFAULT '{}',
      nickname   VARCHAR(60),
      joined_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (server_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_server_members_user
      ON server_members (user_id);

    -- -------------------------------------------------------------------------
    -- 2. Channels & Announcement Followers
    -- -------------------------------------------------------------------------
    CREATE TABLE IF NOT EXISTS channels (
      id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      server_id              UUID NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
      name                   VARCHAR(100) NOT NULL,
      topic                  TEXT NOT NULL DEFAULT '',
      type                   VARCHAR(20) NOT NULL DEFAULT 'text'
                             CHECK (type IN ('text', 'voice', 'stage', 'forum', 'announcement')),
      permission_overrides   JSONB NOT NULL DEFAULT '{}'::jsonb,
      guidelines             TEXT NOT NULL DEFAULT '',
      default_reaction_emoji VARCHAR(32),
      forum_layout           VARCHAR(16) NOT NULL DEFAULT 'list'
                             CHECK (forum_layout IN ('list', 'gallery')),
      is_discoverable        BOOLEAN NOT NULL DEFAULT FALSE,
      position               INT NOT NULL DEFAULT 0,
      created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_channels_server_pos
      ON channels (server_id, position ASC, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_channels_discoverable
      ON channels (server_id, is_discoverable)
      WHERE is_discoverable = TRUE;

    CREATE TABLE IF NOT EXISTS channel_followers (
      id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      source_channel_id UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
      target_channel_id UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
      created_by        UUID REFERENCES users(id) ON DELETE SET NULL,
      created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (source_channel_id, target_channel_id),
      CHECK (source_channel_id <> target_channel_id)
    );

    CREATE INDEX IF NOT EXISTS idx_channel_followers_source
      ON channel_followers (source_channel_id);
    CREATE INDEX IF NOT EXISTS idx_channel_followers_target
      ON channel_followers (target_channel_id);

    -- -------------------------------------------------------------------------
    -- 3. Threads & Thread Members
    -- -------------------------------------------------------------------------
    CREATE TABLE IF NOT EXISTS threads (
      id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      channel_id           UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
      parent_message_id    UUID REFERENCES messages(id) ON DELETE SET NULL,
      title                VARCHAR(180) NOT NULL,
      is_private           BOOLEAN NOT NULL DEFAULT FALSE,
      is_locked            BOOLEAN NOT NULL DEFAULT FALSE,
      is_archived          BOOLEAN NOT NULL DEFAULT FALSE,
      auto_archive_minutes INT NOT NULL DEFAULT 1440
                           CHECK (auto_archive_minutes IN (60, 1440, 4320, 10080)),
      tags                 JSONB NOT NULL DEFAULT '[]'::jsonb,
      last_activity_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by           UUID REFERENCES users(id) ON DELETE SET NULL,
      created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_threads_channel_activity
      ON threads (channel_id, is_archived, last_activity_at DESC);
    CREATE INDEX IF NOT EXISTS idx_threads_tags_gin
      ON threads USING GIN (tags);

    CREATE TABLE IF NOT EXISTS thread_members (
      thread_id         UUID NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      notification_pref VARCHAR(16) NOT NULL DEFAULT 'all'
                        CHECK (notification_pref IN ('all', 'mentions', 'mute')),
      joined_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (thread_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_thread_members_user
      ON thread_members (user_id);

    -- -------------------------------------------------------------------------
    -- 4. Stickers (created before messages.sticker_id FK)
    -- -------------------------------------------------------------------------
    CREATE TABLE IF NOT EXISTS stickers (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      server_id  UUID REFERENCES servers(id) ON DELETE CASCADE,
      name       VARCHAR(80) NOT NULL,
      keywords   TEXT[] NOT NULL DEFAULT '{}',
      image_url  TEXT NOT NULL,
      created_by UUID REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_stickers_server
      ON stickers (server_id);
    CREATE INDEX IF NOT EXISTS idx_stickers_keywords_gin
      ON stickers USING GIN (keywords);
  `);

  // ---------------------------------------------------------------------------
  // 5. Extend existing `messages` table idempotently & non-destructively
  // ---------------------------------------------------------------------------
  await pool.query(`
    DO $$
    DECLARE
      c_name TEXT;
    BEGIN
      FOR c_name IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'messages'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%char_length%'
      LOOP
        EXECUTE format('ALTER TABLE messages DROP CONSTRAINT IF EXISTS %I', c_name);
      END LOOP;
    END $$;

    ALTER TABLE messages ALTER COLUMN conversation_id DROP NOT NULL;
    ALTER TABLE messages ALTER COLUMN body DROP NOT NULL;
    ALTER TABLE messages ALTER COLUMN body SET DEFAULT '';

    ALTER TABLE messages ADD COLUMN IF NOT EXISTS channel_id UUID REFERENCES channels(id) ON DELETE CASCADE;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS thread_id UUID REFERENCES threads(id) ON DELETE CASCADE;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS dm_room_id UUID REFERENCES conversations(id) ON DELETE CASCADE;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS content TEXT NOT NULL DEFAULT '';
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_tts BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS suppress_embeds BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS link_previews JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS sticker_id UUID REFERENCES stickers(id) ON DELETE SET NULL;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS source_channel_id UUID REFERENCES channels(id) ON DELETE SET NULL;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS source_message_id UUID REFERENCES messages(id) ON DELETE SET NULL;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS pinned_by UUID REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_flagged BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS flag_reason TEXT;

    UPDATE messages
    SET content = body
    WHERE content = '' AND body IS NOT NULL AND body <> '';

    UPDATE messages m
    SET dm_room_id = m.conversation_id
    FROM conversations c
    WHERE m.conversation_id = c.id
      AND c.type = 'dm'
      AND m.dm_room_id IS NULL;

    CREATE INDEX IF NOT EXISTS idx_messages_channel_time
      ON messages (channel_id, created_at DESC)
      WHERE channel_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_messages_thread_time
      ON messages (thread_id, created_at DESC)
      WHERE thread_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_messages_dm_time
      ON messages (dm_room_id, created_at DESC)
      WHERE dm_room_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_messages_pinned
      ON messages (channel_id, thread_id, conversation_id, pinned_at DESC)
      WHERE is_pinned = TRUE;
    CREATE INDEX IF NOT EXISTS idx_messages_content_search
      ON messages USING GIN (to_tsvector('english', COALESCE(NULLIF(content, ''), body, '')));
  `);

  // ---------------------------------------------------------------------------
  // 6. Reactions, Bookmarks, Polls, AutoMod Rules
  // ---------------------------------------------------------------------------
  await pool.query(`
    CREATE TABLE IF NOT EXISTS message_reactions (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji      VARCHAR(64) NOT NULL,
      is_super   BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (message_id, user_id, emoji, is_super)
    );

    CREATE INDEX IF NOT EXISTS idx_message_reactions_message
      ON message_reactions (message_id, is_super, emoji);

    CREATE TABLE IF NOT EXISTS bookmarks (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message_id    UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      reminder_at   TIMESTAMPTZ,
      reminder_sent BOOLEAN NOT NULL DEFAULT FALSE,
      note          TEXT NOT NULL DEFAULT '',
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (user_id, message_id)
    );

    CREATE INDEX IF NOT EXISTS idx_bookmarks_user
      ON bookmarks (user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_bookmarks_reminders_due
      ON bookmarks (reminder_at)
      WHERE reminder_at IS NOT NULL AND reminder_sent = FALSE;

    CREATE TABLE IF NOT EXISTS polls (
      id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      message_id        UUID UNIQUE REFERENCES messages(id) ON DELETE CASCADE,
      channel_id        UUID REFERENCES channels(id) ON DELETE CASCADE,
      thread_id         UUID REFERENCES threads(id) ON DELETE CASCADE,
      conversation_id   UUID REFERENCES conversations(id) ON DELETE CASCADE,
      created_by        UUID REFERENCES users(id) ON DELETE SET NULL,
      question          TEXT NOT NULL,
      allow_multiselect BOOLEAN NOT NULL DEFAULT FALSE,
      expires_at        TIMESTAMPTZ NOT NULL,
      closed_at         TIMESTAMPTZ,
      created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_polls_message ON polls (message_id);

    CREATE TABLE IF NOT EXISTS poll_options (
      id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      poll_id  UUID NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
      position INT NOT NULL CHECK (position >= 0 AND position < 10),
      emoji    VARCHAR(32),
      label    VARCHAR(120) NOT NULL,
      UNIQUE (poll_id, position)
    );

    CREATE TABLE IF NOT EXISTS poll_votes (
      poll_id    UUID NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
      option_id  UUID NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
      user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (poll_id, option_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_poll_votes_poll
      ON poll_votes (poll_id, option_id);

    CREATE TABLE IF NOT EXISTS automod_rules (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      server_id        UUID NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
      name             VARCHAR(100) NOT NULL DEFAULT 'Default AutoMod',
      blocked_keywords TEXT[] NOT NULL DEFAULT '{}',
      block_spam_rate  INT NOT NULL DEFAULT 0 CHECK (block_spam_rate >= 0),
      action           VARCHAR(16) NOT NULL DEFAULT 'block'
                       CHECK (action IN ('block', 'flag', 'delete')),
      enabled          BOOLEAN NOT NULL DEFAULT TRUE,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_automod_rules_server
      ON automod_rules (server_id)
      WHERE enabled = TRUE;
  `);

  // Idempotent updated_at triggers for new tables
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_servers_updated_at') THEN
        CREATE TRIGGER trg_servers_updated_at
          BEFORE UPDATE ON servers FOR EACH ROW EXECUTE FUNCTION set_updated_at();
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_channels_updated_at') THEN
        CREATE TRIGGER trg_channels_updated_at
          BEFORE UPDATE ON channels FOR EACH ROW EXECUTE FUNCTION set_updated_at();
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_automod_rules_updated_at') THEN
        CREATE TRIGGER trg_automod_rules_updated_at
          BEFORE UPDATE ON automod_rules FOR EACH ROW EXECUTE FUNCTION set_updated_at();
      END IF;
    END $$;
  `);

  // Seed clean default global stickers if none exist
  const stickerRes = await pool.query(
    `SELECT 1 FROM stickers WHERE server_id IS NULL LIMIT 1`
  );
  if (stickerRes.rowCount === 0) {
    for (const s of DEFAULT_GLOBAL_STICKERS) {
      const imageUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s.svg)}`;
      await pool.query(
        `INSERT INTO stickers (server_id, name, keywords, image_url)
         VALUES (NULL, $1, $2, $3)`,
        [s.name, s.keywords, imageUrl]
      );
    }
  }
}
