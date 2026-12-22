# LifeOS — Mobile Screen Specifications (`Expo React Native`)

**Document Version:** 1.0.0  
**Design System Reference:** [DESIGN_SYSTEM.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/design/DESIGN_SYSTEM.md)  
**PRD Reference:** [FEATURES.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/product/FEATURES.md)

### Mobile Navigation Architecture

- **5-Tab Bottom Bar:** `Today` (`/`) | `Tasks` (`/tasks`) | `Calendar` (`/calendar`) | `Habits` (`/habits`) | `Assistant` (`/assistant`)
- **Persistent Quick Capture (`+` FAB):** Opens a native-feeling Bottom Sheet allowing 1-tap selection of **New Task**, **New Note**, or **Ask AI**.
- **Header Actions:** Notification Bell (unread badge) and Profile Avatar (opens Profile & Settings Stack).
- **Platform Craft:** Safe-area insets respected across notched iOS/Android devices; `expo-haptics` subtle tactile feedback on habit check-ins, task completions, and AI plan approvals; minimum `44x44pt` touch targets.

---

## 1. Onboarding (`/(auth)/onboarding` + Clerk Auth)

- **Flow:**
  1. _Welcome & Sign-In:_ Minimalist value-prop carousel (3 swipeable cards) -> Clerk Sign-In / Sign-Up (tokens stored securely in `expo-secure-store`).
  2. _Timezone & Rhythm:_ Auto-detected IANA timezone confirmation + quick Working Hours picker (`09:00–17:30`).
  3. _Focus Areas:_ Tap-to-select focus chips (`Work`, `Learning`, `Health`, `Finance`, `Personal`).
  4. _Notification Priming:_ Friendly pre-permission screen explaining reminders & quiet hours before triggering OS push permission prompt (`expo-notifications`).
- **States:** Clear skip option on optional steps; offline warning if initial profile sync cannot reach API.

## 2. Dashboard (`/(tabs)/index` — "Today")

- **Layout (Scrollable Single Column):**
  - _Top Bar:_ `"Good morning, Alex"` + local date + Notification Bell + Avatar.
  - _AI Daily Brief Pill Card:_ Compact `ai.surface` card (`2–3` lines) with `"Ask AI to plan today"` chip; degrades gracefully if Gemini is unavailable.
  - _Habit Check-In Strip:_ Horizontal `FlatList` of today's habits with 1-tap circular progress rings + streak flame count.
  - _Up Next Card:_ Highlights the active or next `CalendarEvent` with remaining minutes and `FOCUS`/`MEETING` tint bar.
  - _Today's Focus Tasks:_ Compact list of overdue + due-today tasks with left tap-to-complete rings.
  - _Quick Hubs Row:_ 2-up cards linking to **Projects**, **Notes**, and **Analytics** stack screens.
- **Gestures:** Pull-to-refresh; optimistic haptic toggle on habits and tasks.

## 3. Task List (`/(tabs)/tasks`)

- **Layout:**
  - _Top Segmented Filter Pills:_ `Today` | `Inbox` | `Upcoming` | `All`, plus horizontal Project/Priority filter chips.
  - _Sectioned List:_ Grouped by `Overdue`, `Today`, or `Project`. Each row displays priority-colored checkbox, title, due badge, `estimatedMinutes`, and subtask ratio (`2/4`).
- **Gestures:**
  - Swipe right -> Complete task (with 4s Undo snackbar).
  - Swipe left -> Quick Schedule (opens Today/Tomorrow/Time-Block picker sheet).
  - Tap row -> Navigates to **Task Details**.
- **States:** Skeleton rows on initial fetch; Inbox Zero empty state with Quick Capture trigger.

## 4. Task Details (`/tasks/[id]`)

- **Layout (Push Screen / Modal Sheet):**
  - Editable large title input + Status pill (`TODO`, `IN_PROGRESS`, `DONE`).
  - Metadata Action Grid (tap-friendly chips): **Due Date**, **Priority**, **Estimated Duration** (`15m`, `30m`, `60m`, `90m`), **Project**, **Tags**.
  - **Subtasks Section:** Interactive 1-level checklist with inline `+ Add subtask`.
  - **Schedule Time Block CTA:** Opens a time-slot picker on the user's Calendar for today/upcoming days.
  - **Description & Linked Notes:** Expandable Markdown editor/preview + linked `Note` chips (`+ Link Note`).
- **States:** Auto-save on blur/change with subtle `"Saved"` indicator; delete confirmation alert at bottom.

## 5. Calendar (`/(tabs)/calendar`)

- **Layout:**
  - _Sticky Week Strip:_ 7-day horizontal date selector showing small indicator dots beneath days with events; swipe left/right to change week.
  - _Day Timeline:_ Vertical 24-hour scroll view (`00:00–23:59`, scrolled to `08:00` or current time on open) with shaded non-working hours and live red/indigo current-time needle.
  - _Event Blocks:_ Rounded cards showing title, `tabular-nums` time range, category stripe, and conflict warning icon if overlapping.
- **Interactions:** Tap an empty hour slot or `+` to open **Create Time Block** sheet (optionally picking an unscheduled Task); tap an existing block to edit, mark `COMPLETED`, or delete.

## 6. Goals and Habits (`/(tabs)/habits`)

- **Layout:** Top segmented switcher toggling seamlessly between **Habits** and **Goals**.
- **Habits View:**
  - _Today Summary Pill:_ `"4 of 5 completed today"` + overall adherence %.
  - _Habit Cards:_ Title, preferred window badge, current streak (`7d`), 7-day mini dot row (`M T W T F S S`), and large right-side check-in button (or `+1 / 8` stepper for counted habits).
  - _Tap Habit:_ Opens Habit Detail sheet with 30-day consistency grid and **7-day Backfill** tap cells.
- **Goals View:**
  - Active Goals grouped by timeframe (`Quarterly`, `Annual`) with progress ring/bar, `current/target` metric, confidence badge (`On Track`, `At Risk`, `Off Track`), and 1-tap **"Log Check-In"** bottom sheet.

## 7. Notes (`/notes` & `/notes/[id]`)

- **Layout (Stack Hub accessed from Today/Quick Capture):**
  - _Index Screen:_ Sticky full-text search bar (`TSVECTOR`), horizontal `NoteTag` filter chips, `Pinned` section above `Recent Notes` cards, and `Trash (30d)` entry in overflow menu.
  - _Note Editor Screen (`/notes/[id]`):_ Clean distraction-free title + Markdown body editor with lightweight formatting bar (`Heading`, `Bold`, `Checklist`, `Code`, `Preview toggle`), tag assignment sheet, Pin toggle, and **Linked Tasks/Projects/Goals** chips at bottom.
- **States:** Keyboard-avoiding layout (`KeyboardAvoidingView` / `react-native-keyboard-controller`) so formatting bar stays docked cleanly above the soft keyboard.

## 8. AI Chat (`/(tabs)/assistant`)

- **Layout:**
  - _Top Header:_ Active conversation title dropdown (switch/create conversations) + **Agent Activity** history icon.
  - _Message Feed:_ Inverted/auto-scrolling thread with starter prompt chips (`"Plan my tomorrow"`, `"Summarize my week"`, `"Break down a goal"`).
  - _Streaming & Agent Traces:_ Real-time pulsing agent step pill (`Orchestrator -> Planning -> Calendar`) above streamed Markdown prose.
  - _Inline `ApprovalRequest` Card:_ High-contrast `ai.surface` card detailing proposed actions (`+1 Project`, `+3 Tasks`, `+1 Block`), expiry timer, and thumb-friendly **Approve & Run** / **Reject** buttons.
  - _Composer:_ Multi-line auto-growing input + Send button docked cleanly above keyboard.
- **States:** Graceful offline/Gemini-degraded banner with retry action; haptic confirmation when an `ApprovalRequest` completes.

## 9. Notifications (`/notifications`)

- **Layout (Modal/Push Screen from Bell Icon):**
  - Header with `"Mark all read"` action and Quiet Hours status indicator (`Quiet Hours: 22:00–07:00`).
  - Chronological list grouped by **Today** and **Earlier**, showing category icon (`TASK_DUE`, `EVENT_STARTING`, `HABIT_REMINDER`, `AI_ACTION_COMPLETED`), unread indigo dot, title, body, and relative timestamp.
- **Interactions:** Tap notification -> marks read and deep-links straight to the target Task, Calendar day, Habit, or AI Run; swipe left to dismiss/mark read.

## 10. Profile and Settings (`/settings`)

- **Layout (Grouped Inset List — iOS/Material Modern SaaS style):**
  - _Profile Card:_ Clerk avatar, display name, email, active timezone (`Asia/Colombo`).
  - _Preferences Group:_ Timezone & Working Hours, Week Start Day, Theme (`Light` / `Dark` / `System`).
  - _Notifications Group:_ Per-type Push & In-App toggles, Lead Time (`5m`, `15m`, `30m`), Quiet Hours pickers.
  - _AI & Privacy Group:_ **AI Agent Activity History** link, **Export My Data (JSON)**, and **Sign Out**.
  - _Danger Zone:_ **Delete Account Permanently** (requires explicit re-verification + typed/alert confirmation per Apple App Store 5.1.1(v)).
