# LifeOS — Design System Specification

**Document Version:** 1.0.0  
**Status:** Draft UI/UX Specification (Pre-Implementation)  
**Platforms:** Web (`Next.js` + Tailwind CSS) & Mobile (`Expo React Native`)  
**Related Documents:** [WEB_SCREENS.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/design/WEB_SCREENS.md) | [MOBILE_SCREENS.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/design/MOBILE_SCREENS.md) | [USER_FLOWS.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/design/USER_FLOWS.md)

---

## 1. Design Philosophy & Aesthetic Direction

LifeOS is a **calm, high-craft Personal Operating System** inspired by the precision of Linear, the tactile clarity of Things/Cron, and the spatial restraint of modern minimalist SaaS products.

- **Signal Over Chrome:** Avoid heavy drop shadows, neon gradients, and cluttered admin-template widgets. Use crisp `1px` hairline borders, subtle tonal elevation shifts, and generous whitespace.
- **Typography-First Hierarchy:** Scannable headings, tabular numbers (`tabular-nums`) for durations, dates, streaks, and metrics, and clear visual weight separation between metadata and primary content.
- **Purposeful AI Presence:** AI surfaces (Daily Briefs, Assistant Drawer, Approval Cards, Agent Traces) use a restrained **Iridescent Indigo/Violet** signature accent so users always distinguish AI proposals from committed personal records.
- **Dual-Theme Parity:** Both **Light** (crisp warm-alabaster canvas) and **Dark** (deep obsidian slate, never harsh `#000000` everywhere) are first-class citizens with `System` auto-switching.

---

## 2. Design Tokens & Color Palette

All colors are defined as semantic tokens (`CSS Custom Properties` on Web, typed `ThemeTokens` object on Expo Mobile).

### 2.1 Surface, Text & Border Tokens

| Token            | Light Theme           | Dark Theme         | Usage                                            |
| :--------------- | :-------------------- | :----------------- | :----------------------------------------------- |
| `bg.canvas`      | `#FAFAFA`             | `#0B0D11`          | App background canvas                            |
| `bg.surface`     | `#FFFFFF`             | `#12151C`          | Primary cards, sidebars, panels                  |
| `bg.elevated`    | `#F4F5F7`             | `#1A1E27`          | Hover states, nested containers, input wells     |
| `bg.overlay`     | `rgba(15,23,42,0.45)` | `rgba(0,0,0,0.65)` | Modal/drawer backdrops                           |
| `text.primary`   | `#0F172A`             | `#F1F5F9`          | Headings, task titles, primary prose             |
| `text.secondary` | `#475569`             | `#94A3B8`          | Subtitles, metadata, timestamps                  |
| `text.muted`     | `#94A3B8`             | `#64748B`          | Placeholders, disabled labels, hairline captions |
| `border.subtle`  | `#E2E8F0`             | `#232834`          | Hairline card borders, dividers                  |
| `border.strong`  | `#CBD5E1`             | `#334155`          | Focused inputs, active card outlines             |

### 2.2 Brand, AI & Semantic Tokens

| Token                  | Light Theme            | Dark Theme              | Usage                                                 |
| :--------------------- | :--------------------- | :---------------------- | :---------------------------------------------------- |
| `accent.primary`       | `#4F46E5` (Indigo 600) | `#6366F1` (Indigo 500)  | Primary CTAs, active nav indicators, focus rings      |
| `accent.primarySubtle` | `#EEF2FF`              | `rgba(99,102,241,0.14)` | Selected pills, active calendar highlight             |
| `ai.accent`            | `#7C3AED` (Violet 600) | `#A78BFA` (Violet 400)  | AI Assistant badge, agent pills, proposal borders     |
| `ai.surface`           | `#F5F3FF`              | `rgba(124,58,237,0.12)` | AI Daily Brief & `ApprovalRequest` container tint     |
| `status.success`       | `#059669`              | `#34D399`               | Completed tasks, active streaks, `ON_TRACK` goals     |
| `status.warning`       | `#D97706`              | `#FBBF24`               | `AT_RISK` goals, schedule overlaps, approaching due   |
| `status.danger`        | `#DC2626`              | `#F87171`               | Overdue tasks, `URGENT` priority, destructive confirm |
| `status.info`          | `#0284C7`              | `#38BDF8`               | Informational notices, neutral calendar blocks        |

### 2.3 Domain Category & Calendar Block Tints

- `FOCUS`: Indigo (`#4F46E5` border / `10%` fill)
- `MEETING`: Sky (`#0284C7` border / `10%` fill)
- `HABIT`: Emerald (`#059669` border / `10%` fill)
- `PERSONAL`: Amber (`#D97706` border / `10%` fill)
- `BREAK`: Neutral Slate (`#64748B` dashed border / `8%` fill)

---

## 3. Typography System

- **Primary Sans-Serif:** `Inter` (Web via `next/font/google`; Mobile system SF Pro / Roboto fallback or bundled `Inter`)
- **Monospace:** `JetBrains Mono` (keyboard shortcuts `⌘K`, durations `45m`, ISO dates, MCP tool names)
- **Numeric Style:** Apply `font-variant-numeric: tabular-nums` on all timers, clocks, analytics values, and streak counters.

| Token             | Web Size / Line Height | Mobile Size / Line Height | Weight | Tracking   | Usage                                 |
| :---------------- | :--------------------- | :------------------------ | :----: | :--------- | :------------------------------------ |
| `type.display`    | `36px / 44px`          | `28px / 34px`             | `700`  | `-0.025em` | Landing hero, onboarding titles       |
| `type.h1`         | `24px / 32px`          | `22px / 28px`             | `600`  | `-0.02em`  | Page headers (`Today`, `Projects`)    |
| `type.h2`         | `18px / 26px`          | `18px / 24px`             | `600`  | `-0.015em` | Section & card headers                |
| `type.h3`         | `15px / 22px`          | `16px / 22px`             | `600`  | `-0.01em`  | Sub-panel headers, modal titles       |
| `type.body`       | `14px / 22px`          | `15px / 22px`             | `400`  | `0`        | Task descriptions, notes, chat prose  |
| `type.bodyMedium` | `14px / 20px`          | `15px / 20px`             | `500`  | `0`        | Task titles, button labels, nav items |
| `type.caption`    | `12px / 16px`          | `12px / 16px`             | `500`  | `0.01em`   | Metadata chips, timestamps, badges    |
| `type.mono`       | `12px / 16px`          | `12px / 16px`             | `500`  | `0`        | Shortcuts (`⌘K`), durations, tool IDs |

---

## 4. Spacing, Radius, Elevation & Motion

### 4.1 Spacing Scale (`4px` Base Grid)

- `space.1`: `4px` (inline icon gap, tight chip padding)
- `space.2`: `8px` (compact row spacing, badge gaps)
- `space.3`: `12px` (form field vertical rhythm, card internal gap)
- `space.4`: `16px` (standard card padding on Mobile, grid gutter)
- `space.5`: `20px` (standard card padding on Web)
- `space.6`: `24px` (section separation)
- `space.8`: `32px` (page top/bottom padding)
- `space.12`: `48px` (landing / empty-state breathing room)

### 4.2 Border Radius & Elevation

- **Radius:** `radius.sm = 6px` (buttons, inputs, badges), `radius.md = 10px` (cards, dropdowns), `radius.lg = 14px` (modals, AI proposal cards, mobile sheets), `radius.full = 9999px` (pills, avatars).
- **Elevation:**
  - `elevation.flat`: `1px solid border.subtle`, no shadow (default cards).
  - `elevation.floating`: `1px solid border.subtle` + subtle `0 8px 24px -4px rgba(15,23,42,0.08)` (light) / `0 8px 24px -4px rgba(0,0,0,0.45)` (dark) for popovers, command palette, and drawers.

### 4.3 Motion & Micro-Interactions

- **Durations:** `120ms` (hover/press), `180ms` (checkbox strike-through, drawer slide), `260ms` (modal/sheet enter).
- **Curve:** `cubic-bezier(0.16, 1, 0.3, 1)` (snappy ease-out).
- **Reduced Motion:** Honor `prefers-reduced-motion: reduce` on Web and `AccessibilityInfo.isReduceMotionEnabled` on Mobile by replacing translations with subtle opacity fades.

---

## 5. Core Component Library

| Component                                | Key Anatomy & States                                                                                                                                                                                                                                              |
| :--------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Button**                               | Variants: `Primary` (`accent.primary`), `Secondary` (`bg.surface` + hairline border), `Ghost`, `Destructive`, `AI` (`ai.accent` tint). Sizes: `sm (32px)`, `md (36px)`, `lg (42px)`. Supports loading spinner & leading icon.                                     |
| **Command Palette (`⌘K` / `Ctrl+K`)**    | Global Web modal for instant navigation, task/note quick capture, or direct AI prompt handoff.                                                                                                                                                                    |
| **Task Row**                             | Animated priority-ring checkbox, title, optional project dot, due-date pill (rose if overdue), estimated duration badge (`30m`), subtask counter (`2/4`), hover quick-schedule icon.                                                                              |
| **Kanban Card**                          | Compact vertical card (`Title`, priority tag, due date, subtask pill, linked calendar icon) with keyboard-accessible drag-and-drop.                                                                                                                               |
| **Calendar Time-Block**                  | Left vertical color bar (`3px`), title, time range (`tabular-nums`), linked task/habit icon, dashed conflict stripe + warning badge if overlapping.                                                                                                               |
| **Habit Matrix Tile**                    | Interactive today toggle button (optimistic + haptic on Mobile), current streak flame/count, 7-day or 30-day dot/heatmap row.                                                                                                                                     |
| **Goal Progress Card**                   | Category badge, title, SVG progress ring or linear bar, numeric/rollup readout (`12 / 20`), confidence pill (`On Track`, `At Risk`, `Off Track`).                                                                                                                 |
| **AI Proposal Card (`ApprovalRequest`)** | Distinct `ai.surface` container listing proposed MCP operations grouped by domain (`+1 Project`, `+3 Tasks`, `+1 Calendar Event`), expiration countdown (`15m`), **Approve & Execute** (`Primary`), **Reject** (`Secondary`), and expandable JSON/detail preview. |
| **Agent Trace Pill**                     | Compact collapsible badge above AI messages showing participating agents (`Orchestrator -> Task -> Calendar`) and tool count (`3 read, 2 proposed`).                                                                                                              |
| **Data Visualizations**                  | Minimalist SVG/chart library (`Recharts` on Web, `Victory Native` / custom SVG on Mobile) with clean dashed gridlines, rounded bar tops, and interactive tooltips.                                                                                                |

---

## 6. Navigation Architecture

- **Web (`Next.js`):**
  - **Left Navigation Rail (`240px` expanded / `64px` collapsed):** Workspace header, Search/Quick Capture (`⌘K`), Primary Views (`Dashboard`, `Tasks`, `Projects`, `Calendar`, `Goals`, `Habits`, `Notes`, `Analytics`), Bottom Utilities (`Agent Activity`, `Notifications`, `Settings`, Clerk `UserButton`).
  - **Global Right AI Drawer (`400px` resizable/collapsible):** Persistent assistant accessible from any page with context awareness of the current screen.
- **Mobile (`Expo`):**
  - **5-Tab Bottom Bar:** `Today` (Dashboard), `Tasks`, `Calendar`, `Habits` (Goals & Habits), `Assistant` (AI Chat).
  - **Global Floating `+` Button:** Quick-capture modal (`Task`, `Note`, `Ask AI`).
  - **Secondary Stack Screens:** Accessed cleanly from Today/Profile hubs (`Projects`, `Notes`, `Analytics`, `Notifications`, `Settings`).

---

## 7. Standard System States (Empty, Loading, Error)

1. **Empty States:** Never show a blank white box. Render a centered `40px` muted icon, 1-line value statement, primary CTA (`+ Create your first project`), and an optional **"Ask AI to set this up"** ghost button.
2. **Loading States:**
   - Initial route loads use **layout-matched shimmer skeletons** (no full-screen blocking spinners).
   - Optimistic updates apply immediately on task completion and habit check-ins, rolling back with an error toast if the API fails.
   - AI streaming shows pulsing agent status pills (`"Checking Tuesday availability..."`) before token prose arrives.
3. **Error States:**
   - **Form / Inline Validation:** Field-level border highlight (`status.danger`) + concise message from shared Zod schema.
   - **Network / API Error:** Non-blocking top banner or toast with **Retry** action and correlation ID reference.
   - **AI Degraded Fallback:** If Gemini is unavailable, only the AI Brief/Chat card shows a calm `"Assistant temporarily unavailable — your tasks and schedule remain fully usable"` card with **Retry**.

---

## 8. Responsive Breakpoints & Accessibility

### 8.1 Web Breakpoints

| Breakpoint | Width             | Layout Behavior                                                              |
| :--------- | :---------------- | :--------------------------------------------------------------------------- |
| `mobile`   | `< 640px`         | Single-column stack, bottom/slide-out nav drawer, compact agenda list        |
| `tablet`   | `640px – 1023px`  | Collapsed icon rail (`64px`), 2-column dashboard grid, full-width AI overlay |
| `desktop`  | `1024px – 1279px` | Expanded left rail (`240px`), 2–3 column grids, overlay AI drawer            |
| `wide`     | `>= 1280px`       | Expanded left rail + main canvas + docked side-by-side AI drawer (`400px`)   |

### 8.2 Accessibility Standards (WCAG 2.1 AA)

- **Contrast:** Minimum `4.5:1` for body text and `3:1` for UI borders/icons across both Light and Dark themes.
- **Keyboard & Focus:** Every interactive element reachable via `Tab`; visible `2px` `accent.primary` focus ring (`:focus-visible`); `Esc` closes drawers/modals; `J/K` list navigation on Tasks/Notes.
- **Screen Readers:** Semantic landmarks (`<nav>`, `<main>`, `<aside>`), `aria-live="polite"` regions for AI streaming completion and toast notifications, descriptive `aria-label` on icon-only buttons and habit check-in cells.
- **Mobile Touch & Font Scaling:** Minimum `44x44pt` hit slop on all interactive controls; layouts flex cleanly up to `200%` OS dynamic font scaling.
