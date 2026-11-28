# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

- **Frontend:** Single responsive React (Vite) + Tailwind CSS web application (`client/`), mobile-first and PWA-ready, scaling cleanly to desktop. No duplicate web/native app folders.
- **Backend:** Node.js + Express + Socket.io (`server/`) with PostgreSQL (`server/db/schema.sql`), Render-ready deployment.
- **Configuration:** All API keys, database URLs, and JWT secrets strictly in `.env` with `.env.example` and fail-fast startup validation.

## Users

- **Primary Users:** University and college students, plus self-directed peer learners, who want to exchange practical skills 1-on-1 (teaching what they know, learning what they need) and collaborate in focused topic communities.
- **Operating Situation:** Used on mobile phones between classes or during study sessions (requiring fast, thumb-friendly native-app ergonomics) and on laptops during deep work, coding, or messaging sessions.

## Product Purpose

SkillMate v2 helps students discover complementary skill-swap partners, join topic-based learning circles, and communicate in real time across 1-on-1 DMs and circle channels without social-media noise. Success means a student signs up, states what they can teach and want to learn, finds a high-fit peer or circle in seconds, and starts an active conversation.

## Positioning

Unlike generic campus forums or broad social networks, SkillMate v2 pairs bidirectional skill-swap matching ("Skills I Have" vs. "Skills I Want to Learn") with compact topic circles and instant Socket.io messaging inside a calm, distraction-free workspace.

## Operating Context

- **Auth & Onboarding:** Fast signup/login followed by onboarding for "Skills I Have", "Skills I Want to Learn", College/City, and Bio.
- **Home Dashboard:** Compact greeting, 3-metric strip (Connections, Circles, Unread DMs), Match Pulse card, and recent active chats.
- **Discover:** Smart skill-swap matching with match percentage badges, horizontal complementary-skill rail, search + inline filters, and tactile Connect/Sent actions.
- **Topic Circles:** Compact header with segmented toggle (`My Circles` | `Explore`), zero marketing-hero bloat on mobile, and clean community cards.
- **Real-Time Messaging:** 1-on-1 DMs and Circle/Team channels powered by Socket.io with persistent PostgreSQL history and unread tracking.

## Capabilities and Constraints

- **Single Responsive Codebase:** One web codebase (`client/`) serving mobile (bottom navigation, frosted bottom sheets, compact headers, zero horizontal overflow) and desktop (left sidebar navigation, spacious grid).
- **Security & Runtime Hygiene:** Helmet/CSP configured cleanly for Google Fonts (`Plus Jakarta Sans`, `Playfair Display`), rate limiting on auth/API routes, strict environment validation on server boot.
- **Open Decisions (To Confirm in Later Steps):**
  - External file/avatar storage provider (e.g., URL/object storage vs. initials/generated avatars for MVP).
  - Email verification / password reset delivery provider (SMTP/Resend vs. local dev mode).

## Brand Commitments

- **Name:** SkillMate v2
- **Visual World:** "The Quiet Studio" — Obsidian (`#080B0A`) + Refined Sage (`#C5D9A9`), matte elevated cards (`#111614`), hairline borders, zero neon glow.
- **Tone:** Calm, capable, studio-grade peer learning—no hype, no gamified streak bloat, no marketing fluff inside app screens.

## Evidence on Hand

- Greenfield v2 build started from scratch (`client/` and `server/` scaffolded in Step 1).
- No pre-existing production metrics, user testimonials, or live screenshots exist yet; any demo/seed data added later must be explicitly labeled as seed/sample data.

## Product Principles

1. **Bidirectional Utility First:** Matching centers on mutual skill exchange—what you offer paired with what you want to learn.
2. **Mobile Native Feel, Desktop Clarity:** Mobile views behave like a focused native app with zero horizontal overflow; desktop views expand into structured multi-column workspace grids without duplicating codebases.
3. **Calm Signal over Noise:** Metrics (`tabular-nums`), match percentages, and online/verified indicators (`#34D399`) communicate state quietly without visual clutter.
4. **Fail-Loud Configuration:** Missing secrets, invalid environment variables, or schema mismatches fail immediately at startup rather than degrading silently.

## Accessibility & Inclusion

- Semantic HTML landmarks (`nav`, `main`, `header`), keyboard-accessible bottom sheets/dialogs, focus-visible outlines, and high-contrast text on `#080B0A` and `#111614` surfaces.
- `prefers-reduced-motion` respected for transitions and sheet animations; touch targets sized for comfortable thumb interaction on mobile (`>= 44px`).
