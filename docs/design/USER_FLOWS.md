# LifeOS — End-to-End User Flows

**Document Version:** 1.0.0  
**Design System Reference:** [DESIGN_SYSTEM.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/design/DESIGN_SYSTEM.md)  
**Screen Specs:** [WEB_SCREENS.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/design/WEB_SCREENS.md) | [MOBILE_SCREENS.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/design/MOBILE_SCREENS.md)

---

## 1. First-Time Onboarding Flow (Web & Mobile)

```mermaid
flowchart TD
    Start["User opens LifeOS"] --> AuthCheck{"Valid Clerk Session?"}
    AuthCheck -->|No| AuthScreen["Sign In or Sign Up via Clerk"]
    AuthScreen --> Provision["API verifies JWT and upserts UserProfile"]
    AuthCheck -->|Yes| Provision
    Provision --> OnboardCheck{"onboardingCompleted == true?"}
    OnboardCheck -->|Yes| Dashboard["Route to Today Dashboard"]
    OnboardCheck -->|No| Step1["Step 1: Confirm Display Name and IANA Timezone"]
    Step1 --> Step2["Step 2: Set Working Hours and Week Start"]
    Step2 --> Step3["Step 3: Choose Focus Areas and Optional Push Opt-In"]
    Step3 --> SaveOnboard["Persist Preferences and Mark Onboarding Complete"]
    SaveOnboard --> Dashboard
```

---

## 2. Universal Quick Capture & Cross-Domain Triage

```mermaid
flowchart TD
    Trigger["User presses Cmd+K on Web or + FAB on Mobile"] --> Input["Enter Text in Quick Capture"]
    Input --> Choice{"Select Target Action"}
    Choice -->|Create Task| SaveTask["POST /api/tasks to Inbox or Selected Project"]
    SaveTask --> Toast["Show Confirmation Toast with Open Link"]
    Choice -->|Create Note| SaveNote["POST /api/notes"]
    SaveNote --> Toast
    Choice -->|Ask AI| OpenAI["Open AI Drawer or Chat Tab with Prompt"]
    OpenAI --> Stream["Stream Orchestrator Response"]
```

---

## 3. Task-to-Calendar Time-Blocking & Conflict Detection

```mermaid
flowchart TD
    SelectTask["User opens Task or Backlog Drawer"] --> PickSlot["Drag onto Calendar Grid or Tap Block Time"]
    PickSlot --> Preview["Compute Start and End using estimatedMinutes"]
    Preview --> OverlapCheck{"Overlaps Existing CalendarEvent?"}
    OverlapCheck -->|No| CreateBlock["POST /api/calendar/events"]
    OverlapCheck -->|Yes| WarnConflict["Show Overlap Warning and Side-by-Side Preview"]
    WarnConflict --> UserDecision{"User Choice"}
    UserDecision -->|Adjust Time| PickSlot
    UserDecision -->|Keep Both| CreateBlock
    CreateBlock --> Refresh["Invalidate Calendar and Dashboard Queries"]
```

---

## 4. Habit Check-In, Streak Calculation & Backfill

```mermaid
flowchart TD
    OpenToday["User views Habit on Dashboard or Habits Screen"] --> TapCheck["Tap Check-In Button"]
    TapCheck --> Optimistic["Update UI Immediately + Haptic Feedback"]
    Optimistic --> SendLog["PUT /api/habits/:id/logs/:localDate"]
    SendLog --> ServerEval["Evaluate HabitLog in User IANA Timezone"]
    ServerEval --> StreakUpdate["Recalculate Current and Longest Streak"]
    StreakUpdate --> ApiResult{"API Succeeded?"}
    ApiResult -->|Yes| ConfirmUI["Sync Confirmed Streak Count"]
    ApiResult -->|No| Rollback["Rollback Optimistic State and Show Retry Toast"]

    MissedDay["User opens 30-Day Habit Grid"] --> SelectPast["Tap Missed Day within 7-Day Window"]
    SelectPast --> Backfill["Log Past Check-In and Recalculate Streak"]
```

---

## 5. Multi-Agent AI Planning & Human Approval Flow

```mermaid
stateDiagram-v2
    [*] --> PromptSubmitted: User sends natural-language request
    PromptSubmitted --> Orchestrating: Orchestrator classifies intent and time context
    Orchestrating --> ReadingContext: Specialist agents run Tier-0 MCP read tools
    ReadingContext --> AnswerOnly: No mutations needed
    ReadingContext --> PlanProposed: Mutations needed, creates ApprovalRequest (15m TTL)
    AnswerOnly --> [*]: Render streamed explanation + entity links

    PlanProposed --> AwaitingUser: Render interactive Proposal Card
    AwaitingUser --> Approved: User clicks Approve
    AwaitingUser --> Rejected: User clicks Reject
    AwaitingUser --> Expired: 15-minute TTL elapsed

    Approved --> ExecutingTools: Atomic idempotent execution of approved MCP tools
    ExecutingTools --> Executed: All mutations succeed + AuditLog saved
    ExecutingTools --> PartiallyFailed: Step fails -> Report exact successes and errors
    Executed --> [*]: Render summary + clickable entity chips
    Rejected --> [*]: Zero mutations applied
    Expired --> [*]: Prompt user to re-evaluate plan
```

---

## 6. Weekly Review & Goal Course Correction

```mermaid
flowchart TD
    OpenAnalytics["User opens Productivity Analytics"] --> SelectRange["Select 7d or 30d Range"]
    SelectRange --> ViewCharts["Inspect Task, Focus Hour, and Habit Charts"]
    ViewCharts --> ClickReview["Tap Generate AI Weekly Review"]
    ClickReview --> ReviewAgent["Review Agent reads Analytics Summary via MCP"]
    ReviewAgent --> PresentInsights["Display Wins, Bottlenecks, and Suggestions"]
    PresentInsights --> NextAction{"User Wants to Apply Suggestions?"}
    NextAction -->|Yes| Handoff["Orchestrator drafts ApprovalRequest for Schedule/Goal Updates"]
    NextAction -->|No| ManualCheckIn["User logs GoalCheckIn Confidence Manually"]
```

---

## 7. Account Export & Permanent Deletion Flow

```mermaid
flowchart TD
    Settings["User navigates to Privacy and Data Settings"] --> Action{"Selected Action"}
    Action -->|Export Data| ExportAPI["GET /api/users/me/export"]
    ExportAPI --> Download["Download JSON Archive of All Personal Entities"]
    Action -->|Delete Account| ConfirmModal["Show Irreversible Deletion Warning"]
    ConfirmModal --> ReAuth["Require Recent Clerk Session Verification"]
    ReAuth --> DeleteAPI["DELETE /api/users/me"]
    DeleteAPI --> CascadeDB["Transactional Cascade Delete in PostgreSQL"]
    CascadeDB --> RevokeClerk["Delete/Unlink Clerk User and Deactivate PushDevices"]
    RevokeClerk --> SignedOut["Redirect to Landing Page"]
```
