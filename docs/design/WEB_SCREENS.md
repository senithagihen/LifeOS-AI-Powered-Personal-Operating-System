# LifeOS — Web Screen Specifications (`Next.js`)

**Document Version:** 1.0.0  
**Design System Reference:** [DESIGN_SYSTEM.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/design/DESIGN_SYSTEM.md)  
**PRD Reference:** [FEATURES.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/product/FEATURES.md)

Every Web screen lives inside the shared App Shell (`Left Navigation Rail` + `Top Context Header` + optional `Docked AI Drawer`) except Landing and Authentication.

---

## 1. Landing Page (`/`)

- **Purpose:** Communicate LifeOS's unified personal operating system value proposition with clarity and editorial restraint.
- **Layout:** Top sticky navbar (Logo, Product, Multi-Agent AI, Security, `Sign In`, `Get Started`), centered Hero (bold display headline, concise subcopy, dual CTA, interactive tabbed product preview frame), 3-column Core Pillars (Connected Graph, Time-Blocking + Habits, Approval-Gated Multi-Agent AI), visual "Prompt -> Multi-Agent -> Approved Plan" interactive walkthrough card, Web + Mobile continuity section, clean footer.
- **States:** Responsive single-column collapse below `768px`; static/ISR rendering with zero auth gating.

## 2. Authentication & Onboarding (`/sign-in`, `/sign-up`, `/onboarding`)

- **Authentication Screens:** Centered single-card Clerk component styled with LifeOS surface/border/indigo tokens alongside subtle brand mark and security assurance caption; automatic redirect to `/dashboard` or `/onboarding`.
- **Onboarding Wizard (`/onboarding`):** Focused 3-step centered stepper (`max-width: 560px`) with progress indicator:
  1. _Profile & Timezone:_ Display name + auto-detected IANA timezone selector.
  2. _Daily Rhythm:_ Working hours slider/pickers (`09:00–17:30`) + Week start (`Mon`/`Sun`).
  3. _Focus Areas:_ Multi-select chips (`Work`, `Learning`, `Health`, `Finance`, `Personal`) + optional starter habit/goal creation.
- **States:** Inline Zod validation errors; skip-safe defaults if user closes optional step 3.

## 3. Main Dashboard (`/dashboard`)

- **Purpose:** Calm daily command center answering what matters today.
- **Layout (`12-column` Bento Grid):**
  - **Top Header:** Greeting + Today's date (`Asia/Colombo` or user TZ) + `Quick Capture (⌘K)` trigger + Notification bell.
  - **AI Daily Brief Banner (`12 cols`):** Dismissible/collapsible `ai.surface` card summarizing top 3 priorities, schedule conflicts, and at-risk streaks, with `"Plan my day"` button that opens the AI Drawer.
  - **Left/Main Column (`7 cols`):**
    - _Priority & Due Tasks Card:_ Overdue section (collapsed/badged) + Today's tasks with 1-click completion checkboxes and inline `+ Add task`.
    - _Habit Check-In Strip:_ Horizontal row of today's due habits with instant toggle pills and streak counts.
  - **Right Column (`5 cols`):**
    - _Today's Schedule Timeline:_ Vertical mini-agenda of today's `CalendarEvent` blocks with live current-time line and next-block countdown.
    - _Active Goals & Projects Snapshot:_ Compact progress bars for pinned goals/projects.
- **Empty / Loading / Error:** Guided setup card if zero items exist; skeleton grid on load; if AI Brief fails, domain cards still render normally with an isolated retry button inside the Brief banner.

## 4. Task Management (`/tasks`)

- **Layout:** Left sub-view tabs (`Inbox`, `Today`, `Upcoming`, `All`, `Completed`), top Filter & Sort bar (`Project`, `Priority`, `Tag`, `Overdue`), bulk-selection floating action bar when checkboxes are selected, and main Task List grouped by section.
- **Task Detail Slide-Over Drawer (`460px`):** Opens on row click without losing list context—editable title, Markdown description, status/priority pills, due date & `estimatedMinutes`, Project selector, 1-level Subtasks checklist (`+ Add subtask`), Linked Notes chips, and **"Schedule Time Block"** button.
- **Keyboard Shortcuts:** `C` quick-create task, `Space` complete focused task, `↑/↓` move selection.
- **States:** Clean Inbox Zero illustration when Inbox is empty; optimistic completion with undo toast (`5s`).

## 5. Project Management (`/projects` & `/projects/[id]`)

- **Project Index (`/projects`):** View toggle (`Grid` / `List`), status filter (`Active`, `Planning`, `On Hold`, `Completed`, `Archived`), `+ New Project` button. Each card shows color dot, title, linked Goal pill, progress bar (`%` tasks complete), milestone count, and target date.
- **Project Workspace (`/projects/[id]`):**
  - Header: Project title, status dropdown, linked Goal badge, progress bar, target dates, `Archive` / `Settings` menu.
  - Sub-tabs: **Board (Kanban)** (`TODO`, `IN_PROGRESS`, `DONE` columns with drag-and-drop), **List**, **Milestones** (checkable timeline), **Notes** (linked `Note` cards), **Schedule** (`CalendarEvent` blocks linked to this project).
- **States:** Prompt modal on `Delete Project` asking whether to move tasks to Inbox or delete them; empty Kanban columns show subtle `+ Add task` dropzones.

## 6. Calendar (`/calendar`)

- **Layout:** Top toolbar (`Today`, `< / >` navigation, `Day | Week` switcher, timezone badge, unscheduled **Task Backlog Drawer** toggle).
- **Main Grid:** Time-axis (`00:00–23:59`) with shaded non-working hours outside `workHoursStart–workHoursEnd`, 15-minute snap slots, current-time indicator line, and color-coded `CalendarEvent` blocks.
- **Interactions:** Click-and-drag on empty grid to create a block; drag tasks from the Backlog Drawer directly onto a time slot (defaults duration to `task.estimatedMinutes`); overlapping events render side-by-side with a warning stripe and conflict tooltip.
- **States:** Skeleton time grid on week change; inline popover validation if `endAt <= startAt`.

## 7. Goals (`/goals` & `/goals/[id]`)

- **Layout:** Filter by timeframe (`Quarterly`, `Annual`, `All`) and status (`Active`, `Achieved`). Cards grouped or gridded (`3 cols` wide, `2 cols` desktop) displaying category pill, title, motivation snippet, circular/linear progress (`%` or `current/target unit`), confidence badge (`On Track` / `At Risk` / `Off Track`), and linked Project/Habit counts.
- **Goal Detail & Check-In Modal/Page:** Shows linked Projects and Habits, metric update input (for `NUMERIC` goals), and chronological `GoalCheckIn` reflection timeline with `+ Log Check-In` form.

## 8. Habits (`/habits`)

- **Layout:** Top summary strip (`Today's Completion 3/5`, `Best Active Streak`, `30-Day Adherence %`).
- **Main View:** Habit rows showing title, preferred window (`Morning`/`Evening`), cadence badge (`Daily`, `Mon/Wed/Fri`, `3x/wk`), today's interactive check-in toggle (or `+1 / target` stepper for counted habits), current & longest streak, and a compact **30-day consistency heatmap** inline (expandable to 90-day modal with 7-day backfill capability).
- **States:** Clicking a past cell within 7 days opens a quick backfill toggle/note popover.

## 9. Notes & Knowledge Management (`/notes`)

- **Layout (3-Column Split on Desktop):**
  - _Left Pane (`220px`):_ Views (`All Notes`, `Pinned`, `Archived`, `Trash`), Folders, `NoteTag` list with counts.
  - _Middle Pane (`300px`):_ Instant full-text search input (`TSVECTOR`), sortable note list showing title, 2-line preview, tag pills, and `updatedAt`.
  - _Right Pane (Flex):_ Distraction-free Markdown editor with toolbar/preview toggle, tag picker, Pin/Archive/Delete actions, and a collapsible **Linked Entities** footer (`Link to Task / Project / Goal`).
- **States:** Trash view displays 30-day retention countdown with **Restore** and **Delete Permanently** actions.

## 10. AI Assistant Workspace (`/assistant` & Global Slide-Over Drawer)

- **Layout:**
  - Full-page `/assistant` includes a Conversation History sidebar (`Conversations` list + `+ New Chat`), central streaming thread, and contextual prompt starters.
  - Global Slide-Over Drawer (`400px`) mirrors the active conversation without leaving the current page (e.g., Calendar or Project).
- **Key Thread Elements:**
  - **User Bubble:** Right-aligned clean neutral card.
  - **Agent Trace Pill:** Expandable chip (`Orchestrator -> Task -> Calendar • 2 tools`) linking directly to the AI Agent Activity Panel.
  - **Assistant Prose:** Streamed Markdown with clickable deep-link chips (`[Task: Draft launch checklist]`).
  - **Interactive `ApprovalRequest` Card:** `ai.surface` card listing every proposed mutation (`Create Project`, `Create 3 Tasks`, `Schedule Focus Block`), expiry countdown, **Approve & Execute** button, and **Reject** button.
- **States:** Graceful degraded banner on Gemini timeout/rate-limit; expired plans clearly badged with `"Re-evaluate with AI"` action.

## 11. AI Agent Activity Panel (`/activity` or Slide-Over Inspector)

- **Purpose:** Full transparency and auditability over everything LifeOS AI agents have inspected or executed.
- **Layout:** Filter bar (`Agent Name`, `Tool Status`, `Date Range`), split Master-Detail view:
  - _Left List:_ Chronological `AgentRun` cards showing timestamp, intent summary, participating agents, total tokens/duration, and final status (`COMPLETED`, `AWAITING_APPROVAL`, `FAILED`).
  - _Right Detail Timeline:_ Step-by-step `AgentExecution` tree (`ORCHESTRATOR` -> specialist steps) expanding into individual `ToolCall` records (`mcpToolName`, `approvalTier`, sanitized JSON input/output, affected entity link, and `ApprovalRequest` reference).

## 12. Productivity Analytics (`/analytics`)

- **Layout:** Top controls (`Last 7 Days | Last 30 Days | Quarter-to-Date` + `"Generate AI Weekly Review"` CTA).
- **Visualizations:**
  - _KPI Row (4 cards):_ Tasks Completed, Focus Hours Scheduled, Habit Adherence `%`, Active Goal Health.
  - _Charts Grid:_ Grouped bar chart (`Tasks Planned vs Completed`), stacked bar/area chart (`Time Allocation: Focus vs Meeting vs Personal vs Habit`), and 90-day Habit Consistency Heatmap.
  - _AI Weekly Review Panel:_ `ai.surface` narrative card highlighting wins, schedule bottlenecks, and 1-click **"Turn recommendations into a plan"** button.

## 13. Settings (`/settings`)

- **Layout:** Left settings sub-nav (`Profile & Rhythm`, `Appearance`, `Notifications`, `Integrations`, `Privacy & Data`).
- **Sections:**
  - _Profile & Rhythm:_ Display name, IANA timezone picker, `weekStartsOn`, `workHoursStart–workHoursEnd`, focus areas.
  - _Appearance:_ Theme selector (`Light`, `Dark`, `System`) with live preview.
  - _Notifications:_ Per-`NotificationType` In-App & Push toggles, `leadTimeMinutes`, `quietHoursStart–quietHoursEnd`.
  - _Integrations:_ Read-only Phase 2 preview/status list for `IntegrationConnection` (Google Calendar, Notion, GitHub — clearly marked _Coming Soon_ in MVP).
  - _Privacy & Data:_ **"Export My Data (JSON)"** download trigger and danger-zone **"Delete Account Permanently"** workflow with re-authentication confirmation.
