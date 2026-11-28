---
name: SkillMate v2
description: "Carbon & Electric Indigo — A sharp, Linear/Raycast-inspired peer skill-matching, topic-circles, and real-time messaging web app."
colors:
  carbon-canvas: "#09090B"
  zinc-card: "#121215"
  zinc-elevated: "#18181B"
  indigo-primary: "#6366F1"
  indigo-hover: "#4F46E5"
  indigo-soft: "#818CF8"
  indigo-muted: "rgba(99, 102, 241, 0.14)"
  ink-on-indigo: "#FFFFFF"
  ink-primary: "#FAFAFA"
  ink-secondary: "#A1A1AA"
  ink-muted: "#71717A"
  emerald-indicator: "#10B981"
  border-hairline: "rgba(255, 255, 255, 0.08)"
  border-top-catch: "rgba(255, 255, 255, 0.12)"
  danger: "#F87171"
typography:
  display:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "0em"
  label:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.01em"
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.indigo-primary}"
    textColor: "{colors.ink-on-indigo}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "10px 18px"
  button-primary-hover:
    backgroundColor: "{colors.indigo-hover}"
  button-secondary:
    backgroundColor: "{colors.zinc-elevated}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "10px 18px"
  card-matte:
    backgroundColor: "{colors.zinc-card}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.lg}"
    padding: "16px"
  input-field:
    backgroundColor: "{colors.carbon-canvas}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "10px 14px"
  chip-skill:
    backgroundColor: "{colors.indigo-muted}"
    textColor: "{colors.indigo-soft}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
---

# Design System: SkillMate v2

## Overview

**Creative North Star: "Carbon & Electric Indigo"**

SkillMate v2 pairs a crisp, Linear- and Raycast-inspired Deep Carbon canvas (`#09090B`) with Matte Zinc cards (`#121215`) and a subtle top-of-page ambient indigo glow. Visual hierarchy relies on tight tonal stepping, `1px` hairline borders (`rgba(255, 255, 255, 0.08)`), and a subtle top-edge light catch (`rgba(255, 255, 255, 0.12)`) rather than heavy drop shadows.

Electric Indigo (`#6366F1`) anchors primary calls to action, sent message bubbles, and active segmented tabs with crisp `#FFFFFF` ink, while soft Indigo (`#818CF8`) highlights tinted chips and active navigation labels. Emerald (`#10B981`) is strictly scoped to real-time status: online indicators, verified student badges, and strong match `%` badges.

**Key Characteristics:**
- **Carbon + Matte Zinc Depth:** `#121215` cards and `#18181B` elevated surfaces over `#09090B` carbon, edged with `rgba(255, 255, 255, 0.08)` hairlines and a subtle `border-t-white/12` top catch.
- **Electric Indigo Accent:** Focused `#6366F1` action fills (`#4F46E5` hover) and `#818CF8` soft highlights; paired with an indigo-to-violet gradient fill inside the Match Pulse bar.
- **Unified Precision Typography:** `Plus Jakarta Sans` across all headings, controls, chat threads, and `tabular-nums` metrics, using tight negative letter-spacing on headings.
- **Frosted Chrome & Single Responsive Shell:** Mobile sticky headers and bottom navigation use `bg-[#09090B]/80 backdrop-blur-xl border-white/10`, scaling smoothly into a persistent desktop left sidebar.

## Colors

### Primary
- **Electric Indigo** (`#6366F1`): Primary action buttons, sent chat message bubbles, active segmented control pills, and primary focus accents, paired with crisp White (`#FFFFFF`) text.
- **Indigo Hover** (`#4F46E5`): Hover state for primary indigo actions.
- **Indigo Soft Highlight** (`#818CF8`): Text color for tinted skill chips, active sidebar navigation labels, and inline focus highlights.
- **Indigo Muted** (`rgba(99, 102, 241, 0.14)`): Tinted fill for active navigation items and complementary skill chips.

### Secondary
- **Signal Emerald** (`#10B981`): Strictly reserved for online presence dots, verified student badges, typing indicators, and strong match `%` badges.
- **Alert Coral** (`#F87171`): Validation errors and destructive actions.

### Neutral
- **Deep Carbon Canvas** (`#09090B`): Root viewport background and recessed input wells, paired with a subtle top radial ambient glow.
- **Matte Zinc Card** (`#121215`): Primary card containers, desktop sidebar, and frosted bottom sheets.
- **Elevated Zinc** (`#18181B`): Secondary buttons, received chat bubbles, hover rows, and badge pills.
- **Hairline Border** (`rgba(255, 255, 255, 0.08)`): Universal 1px container border.
- **Top-Edge Light Catch** (`rgba(255, 255, 255, 0.12)`): Subtle top border accent (`border-t-white/12`) on cards for crisp machined depth.
- **Primary Ink** (`#FAFAFA`): Headings, body copy, and primary metrics.
- **Secondary Ink** (`#A1A1AA`): Descriptions, metadata, timestamps, and inactive navigation items.
- **Muted Ink** (`#71717A`): Placeholders and subtle helper captions.

### Named Rules
**The Machined Hairline Rule.** Cards use `#121215` over `#09090B` with `1px solid rgba(255, 255, 255, 0.08)` and a subtle `border-t-white/12` top-edge catch—never heavy diffuse shadows or neon outer halos.
**The Emerald Scope Rule.** Emerald (`#10B981`) appears only on online dots, verified indicators, typing signals, and match `%` badges.

## Typography

**Display & UI Font:** `Plus Jakarta Sans` (with `system-ui, -apple-system, sans-serif` fallback) across the entire product.

### Hierarchy
- **Display** (600, `1.875rem`, `1.15` line-height, `-0.025em` tracking): Page hero titles and auth/onboarding headings.
- **Headline** (600, `1.25rem`, `1.25` line-height, `-0.02em` tracking): Section titles and sheet headers.
- **Title** (600, `1rem`, `1.35` line-height, `-0.015em` tracking): Card titles, peer names, and thread headers.
- **Body** (400, `0.9375rem`, `1.55` line-height): Bios, chat messages, and descriptions.
- **Label / Metric** (600, `0.75rem`, `1.2` line-height, `tabular-nums`): Metrics, match percentages, skill chips, and timestamps.

### Named Rules
**The Tabular Metrics Rule.** All counts (Connections, My Circles, Unread DMs), match percentages, and message timestamps must set `font-variant-numeric: tabular-nums`.

## Layout

Single responsive React codebase (`client/`):
- **Mobile (`< 768px`):** Compact frosted header and fixed frosted bottom navigation bar (`bg-[#09090B]/80 backdrop-blur-xl border-white/10`), automatically hidden when inside an active chat thread so the sticky message composer sits cleanly above `env(safe-area-inset-bottom)`.
- **Desktop (`>= 768px`):** Persistent left sidebar (`256px`) on `#121215`, spacious 2–3 column grids, and split-pane inbox + chat thread.

## Elevation & Depth

- **Layer 0 (Canvas):** `#09090B` with a subtle top radial indigo ambient glow (`rgba(99, 102, 241, 0.11)`).
- **Layer 1 (Matte Zinc):** `#121215` with `1px` `rgba(255, 255, 255, 0.08)` border and `border-t-white/12` top catch.
- **Layer 2 (Elevated Zinc):** `#18181B` for secondary buttons, active chips, and received message bubbles.
- **Layer 3 (Frosted Chrome):** `rgba(9, 9, 11, 0.80)` with `backdrop-blur-xl` for sticky headers and bottom navigation; `rgba(18, 18, 21, 0.94)` for bottom sheets.

## Shapes

- Cards: `16px` (`rounded-2xl`)
- Inputs: `12px` (`rounded-xl`)
- Buttons, search bars, and skill chips: full pills (`9999px`)
- Bottom sheets: `20px` top radius on mobile, `16px` on desktop

## Components

- **Buttons:** Primary `#6366F1` (`hover:bg-[#4F46E5]`, `#FFFFFF` ink); Secondary `#18181B` with `border-white/[0.08]`; smooth `transition-colors` and `active:scale-[0.98]`.
- **Match Pulse Card:** Matte `#121215` card featuring an indigo-to-violet gradient progress bar (`from-[#6366F1] via-[#7C3AED] to-[#8B5CF6]`) and single-row horizontally scrollable skill chips.
- **Message Bubbles:** Sent messages in `#6366F1` with crisp `#FFFFFF` text; received messages in `#18181B` with `border-white/[0.08]`.

## Do's and Don'ts

### Do:
- **Do** enforce `border-white/[0.08]` + `border-t-white/[0.12]` on `#121215` cards over `#09090B`.
- **Do** keep `tabular-nums` on every metric, badge, and timestamp.
- **Do** preserve `server/`, API routes, Socket.io events, and database schema untouched during UI theme updates.

### Don't:
- **Don't** reintroduce legacy olive, sage, or off-palette hex tokens into `client/` or `DESIGN.md`.
- **Don't** allow horizontal overflow on mobile viewports (`375px+`).
