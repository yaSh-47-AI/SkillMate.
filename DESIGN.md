---
name: SkillMate v2
description: "The Quiet Studio — A calm, obsidian-and-sage peer skill-matching, topic-circles, and real-time messaging web app."
colors:
  obsidian-canvas: "#080B0A"
  obsidian-elevated: "#111614"
  obsidian-subtle: "#171D1A"
  sage-primary: "#C5D9A9"
  sage-hover: "#D3E3BC"
  sage-muted: "rgba(197, 217, 169, 0.14)"
  ink-on-sage: "#080B0A"
  ink-primary: "#F2F5F3"
  ink-secondary: "#9CA8A2"
  ink-muted: "#6B7671"
  emerald-indicator: "#34D399"
  border-hairline: "rgba(255, 255, 255, 0.07)"
  border-strong: "rgba(255, 255, 255, 0.14)"
  danger: "#F87171"
typography:
  display:
    fontFamily: "Playfair Display, Georgia, serif"
    fontSize: "1.75rem"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.005em"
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
    letterSpacing: "0.02em"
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
    backgroundColor: "{colors.sage-primary}"
    textColor: "{colors.ink-on-sage}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "10px 18px"
  button-primary-hover:
    backgroundColor: "{colors.sage-hover}"
  button-secondary:
    backgroundColor: "{colors.obsidian-subtle}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "10px 18px"
  card-matte:
    backgroundColor: "{colors.obsidian-elevated}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.lg}"
    padding: "16px"
  input-field:
    backgroundColor: "{colors.obsidian-canvas}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "10px 14px"
  chip-skill:
    backgroundColor: "{colors.sage-muted}"
    textColor: "{colors.sage-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
---

# Design System: SkillMate v2

## Overview

**Creative North Star: "The Quiet Studio"**

SkillMate v2 is designed as a focused, late-evening study studio: deep obsidian surfaces recede so peer profiles, skill-swap signals, and live conversations stay legible without eye strain. Rather than bright gradients or glowing cyberpunk accents, visual hierarchy comes from clean tonal stepping between the Deep Obsidian Canvas (`#080B0A`) and Matte Elevated Cards (`#111614`), bounded by crisp `1px` hairline borders.

Refined Sage (`#C5D9A9`) carries primary interactive focus and tactile actions with dark ink (`#080B0A`) for high-legibility contrast, while Emerald (`#34D399`) is strictly reserved for live status: online presence, verified peers, and active match indicators.

**Key Characteristics:**
- **Obsidian + Matte Elevation:** Zero drop-shadow mud or neon glow; depth comes from surface stepping and `rgba(255, 255, 255, 0.07)` hairlines.
- **Restrained Sage Accent:** High-contrast `#C5D9A9` fills for primary actions paired with `#080B0A` ink; never used as noisy full-card decoration.
- **Editorial + Precision Pairing:** `Plus Jakarta Sans` handles all UI, navigation, chat, and `tabular-nums` metrics, while `Playfair Display` appears sparingly for key editorial headings.
- **Single Responsive Ergonomics:** Mobile-first native-app feel (compact headers, frosted bottom sheets, bottom tab bar, zero horizontal overflow) scaling cleanly into a desktop left-sidebar workspace.

## Colors

A dark, restrained tonal palette anchored by deep obsidian neutrals, a single sage action accent, and a tightly scoped emerald status signal.

### Primary
- **Refined Sage** (`#C5D9A9`): Primary buttons, active tab/segmented indicators, selected skill chips, and primary call-to-action fills, always paired with Deep Obsidian ink (`#080B0A`).
- **Sage Hover** (`#D3E3BC`): Hover state for primary sage buttons and active pill controls.
- **Sage Muted** (`rgba(197, 217, 169, 0.14)`): Soft tinted background for selected filter pills, "Skills I Have" badges, and subtle active nav highlights.

### Secondary
- **Signal Emerald** (`#34D399`): Strictly reserved for online presence dots, verified student badges, and high-compatibility match indicators. Never used for decorative borders, buttons, or card backgrounds.
- **Alert Coral** (`#F87171`): Validation errors, failed message states, and destructive confirmation actions.

### Neutral
- **Deep Obsidian Canvas** (`#080B0A`): Root application background, input field recessed wells, and dark ink on sage buttons.
- **Matte Elevated Card** (`#111614`): Primary card container, sidebar surface, bottom navigation bar, and frosted sheet base.
- **Subtle Elevated Surface** (`#171D1A`): Secondary buttons, hover rows, chat message bubbles (incoming), and segmented control track.
- **Hairline Border** (`rgba(255, 255, 255, 0.07)`): Universal 1px card, divider, and navigation boundary.
- **Strong Border** (`rgba(255, 255, 255, 0.14)`): Focused inputs, active chips, and pressed boundaries.
- **Primary Ink** (`#F2F5F3`): Headings, active labels, message text, and primary metric values.
- **Secondary Ink** (`#9CA8A2`): Bios, timestamps, metadata, and inactive navigation items.
- **Muted Ink** (`#6B7671`): Placeholders, helper captions, and subtle delimiters.

### Named Rules
**The Zero-Glow Rule.** Never apply neon box-shadows, radial accent glows, or saturated borders to cards or avatars. Depth is strictly matte (`#111614` over `#080B0A` with `1px solid rgba(255, 255, 255, 0.07)`).
**The Emerald Scope Rule.** Emerald (`#34D399`) appears only on online dots, verified checkmarks, and match indicators. Any other use dilutes real-time status trust.

## Typography

**Display Font:** `Playfair Display` (with `Georgia, serif` fallback) — used sparingly for key editorial headings (e.g., onboarding welcome, dashboard greeting headline, auth hero title).
**Body & UI Font:** `Plus Jakarta Sans` (with `system-ui, -apple-system, sans-serif` fallback) — used for all UI controls, navigation, chat messages, cards, and numeric metrics.

**Character:** Calm editorial warmth meets sharp operational legibility. `Playfair Display` provides quiet studio poise at key moments, while `Plus Jakarta Sans` keeps dense skill tags, match percentages, and real-time message threads fast to scan.

### Hierarchy
- **Display** (500, `1.75rem`, `1.2` line-height, `Playfair Display`): Editorial greeting and auth/onboarding headlines only.
- **Headline** (600, `1.25rem`, `1.3` line-height, `Plus Jakarta Sans`): Page section headers and sheet titles.
- **Title** (600, `1rem`, `1.4` line-height, `Plus Jakarta Sans`): Card titles, peer names, circle titles, and chat headers.
- **Body** (400, `0.9375rem`, `1.55` line-height, `Plus Jakarta Sans`): Bios, chat messages, circle descriptions (capped at `65ch` for readable prose).
- **Label / Metric** (600, `0.75rem` / `1.25rem` metrics, `1.2` line-height, `Plus Jakarta Sans` with `font-variant-numeric: tabular-nums`): 3-metric strip counts, match percentage badges, unread counters, skill chips, and timestamps.

### Named Rules
**The Editorial Restraint Rule.** `Playfair Display` is never used on buttons, form inputs, navigation items, chat bubbles, or numeric metrics.
**The Tabular Metrics Rule.** All counts (Connections, Circles, Unread DMs), match percentages, and message timestamps must set `font-variant-numeric: tabular-nums`.

## Layout

SkillMate v2 runs from a single responsive React codebase (`client/`) with mobile-first structural adaptation and zero horizontal overflow (`overflow-x: hidden` never masking broken layout widths).

- **Mobile (`< 768px`):** Native-app shell with a compact sticky top bar (`56px`), single-column scrollable content with `16px` horizontal gutters, horizontal scroll rails strictly contained inside their flex/grid parent (`min-w-0`), and a fixed bottom navigation bar (`64px` + `env(safe-area-inset-bottom)`). Secondary filters and detail drawers use frosted bottom sheets (`backdrop-filter: blur(16px)` over `rgba(17, 22, 20, 0.92)`).
- **Tablet & Desktop (`>= 768px` / `>= 1024px`):** Persistent left sidebar navigation (`240px`) anchored on `#111614` with a `1px` right hairline border, expanding the main canvas into spacious 2- or 3-column grids (`max-width: 1200px`) and split-pane messaging (`conversations list` + `active thread`).
- **Spacing Rhythm:** Base `4px` unit (`8px` tight gaps, `16px` card padding and mobile gutters, `24px` section breaks, `32px` desktop grid spacing).

## Elevation & Depth

Surfaces are flat-by-default and rely on tonal contrast plus `1px` hairline borders rather than drop shadows.

- **Layer 0 (Canvas):** `#080B0A` — base viewport and recessed input wells.
- **Layer 1 (Matte Card / Nav):** `#111614` with `1px solid rgba(255, 255, 255, 0.07)` — dashboard metrics, peer cards, circle cards, sidebar, and bottom nav.
- **Layer 2 (Interactive / Hover):** `#171D1A` with `1px solid rgba(255, 255, 255, 0.14)` — hovered cards, active chat rows, secondary controls.
- **Layer 3 (Frosted Sheet / Overlay):** `rgba(17, 22, 20, 0.88)` with `backdrop-filter: blur(16px)` and `1px` top/outer hairline — mobile bottom sheets, filter drawers, and confirmation dialogs.

### Named Rules
**The Matte Hairline Rule.** Cards do not float with blurred drop shadows; separation comes strictly from `#111614` over `#080B0A` and `1px solid rgba(255, 255, 255, 0.07)`.

## Shapes

Quietly rounded geometric containers (`16px` on cards, `12px` on inputs, full pills on buttons and skill chips) paired with `20px` top-corner radii on mobile frosted bottom sheets. Every interactive control maintains at least a `44px` touch target height on mobile.

## Components

Every component ships complete interactive states (`default`, `hover`, `focus-visible`, `active`, `disabled`, `loading`) with crisp `150ms–200ms` transitions.

### Buttons
- **Shape:** Full pill (`9999px` radius), minimum `40px` height (`44px` on mobile primary actions).
- **Primary (Connect / Submit):** Refined Sage (`#C5D9A9`) fill, `#080B0A` semibold text, transitions to `#D3E3BC` on hover and scales `0.98` on active press.
- **Secondary / Sent State:** Subtle Elevated (`#171D1A`) fill with `1px` hairline border and `#F2F5F3` text (or `#9CA8A2` for tactile `Sent` / `Pending` toggle states).

### Chips & Match Badges
- **Skill Chips:** Pill radius (`9999px`), compact `6px 12px` padding. "Skills I Have" use Sage Muted (`rgba(197, 217, 169, 0.14)`) with `#C5D9A9` text; "Skills I Want" use `#171D1A` with `1px` hairline border and `#F2F5F3` text.
- **Match % Badge:** `tabular-nums` pill featuring a subtle `#34D399` emerald indicator dot alongside `#F2F5F3` percentage text on `#171D1A`.

### Cards / Containers
- **Corner Style:** `16px` radius (`12px` for compact metric tiles).
- **Background & Border:** `#111614` matte fill with `1px solid rgba(255, 255, 255, 0.07)` hairline.
- **Internal Padding:** `16px` on mobile, `20px` on desktop.

### Inputs / Fields
- **Style:** Recessed `#080B0A` background, `12px` radius, `1px solid rgba(255, 255, 255, 0.07)` border.
- **Focus:** Border shifts to `rgba(197, 217, 169, 0.6)` with a crisp `2px` `#C5D9A9` focus-visible ring (`outline-offset: 2px`).
- **Error:** `#F87171` border and concise helper message directly beneath the field.

### Navigation
- **Mobile:** Compact top bar (brand mark + quick action/profile) and fixed bottom tab bar (Home, Discover, Circles, Messages) with Sage active icon/label and `#34D399` / `#C5D9A9` unread dot.
- **Desktop:** Left sidebar (`240px`) with clean icon + label rows, active Sage Muted pill highlight, and user mini-card pinned at bottom.

### Signature Components
- **Frosted Bottom Sheet:** Mobile modal/filter surface rising smoothly (`200ms cubic-bezier(0.22, 1, 0.36, 1)`) with a `36px × 4px` drag handle, `20px` top radius, and `rgba(17, 22, 20, 0.88)` frosted backdrop.
- **Match Pulse Card:** Compact Home Dashboard spotlight highlighting top live peer compatibility, shared complementary skills, and an immediate Connect / Message action.

## Do's and Don'ts

### Do:
- **Do** enforce `1px solid rgba(255, 255, 255, 0.07)` hairline borders on `#111614` matte cards over `#080B0A` canvas.
- **Do** use `tabular-nums` on every metric strip count, match percentage badge, and chat timestamp.
- **Do** keep mobile headers compact and Topic Circles directly actionable (`My Circles | Explore` segmented toggle) with zero marketing hero bloat.
- **Do** configure Helmet/CSP from day one to permit `https://fonts.googleapis.com` and `https://fonts.gstatic.com`.

### Don't:
- **Don't** add neon glows, saturated gradient borders, or heavy blur shadows anywhere in the UI.
- **Don't** allow horizontal page overflow on mobile viewports (`375px` and up); contain horizontal skill rails cleanly inside `min-w-0` containers.
- **Don't** use `Playfair Display` for UI labels, buttons, badges, or numeric stats.
- **Don't** create separate mobile and desktop component trees or duplicate `web/` and `app/` folders.
