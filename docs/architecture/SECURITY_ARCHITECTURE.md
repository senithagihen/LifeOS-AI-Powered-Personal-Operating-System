# LifeOS — Security & Privacy Architecture

**Document Version:** 1.0.0  
**Status:** Draft Technical Architecture (Pre-Implementation)  
**Related Documents:** [SYSTEM_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/SYSTEM_ARCHITECTURE.md) | [AI_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/AI_ARCHITECTURE.md)

---

## 1. Authentication & Authorization Architecture

### 1.1 Clerk Cross-Platform Authentication Flow

```mermaid
sequenceDiagram
    actor User
    participant Client as Next.js Web / Expo Mobile
    participant Clerk as Clerk Identity Provider
    participant API as Express Auth Middleware
    participant DB as PostgreSQL (Users Table)

    User->>Client: Sign in (Email/OAuth)
    Client->>Clerk: Authenticate session
    Clerk-->>Client: Short-lived Session JWT
    Note over Client: Web uses Clerk cookies; Mobile uses expo-secure-store
    Client->>API: API Request + Authorization: Bearer <JWT>
    API->>API: Verify JWT signature, issuer & exp (@clerk/express)
    API->>DB: Upsert/Find User by clerkUserId
    DB-->>API: Internal userId + role + timezone
    API->>API: Attach immutable req.authContext
```

### 1.2 Authorization Layers (Defense in Depth)

1. **Route Boundary (`requireAuth` Middleware):** All `/api/*` routes (except `/health`, `/ready`, and verified Clerk webhook endpoints) reject unauthenticated requests with `401 Unauthorized`.
2. **Identity Derivation:** Internal `userId` is **always** resolved from the verified `clerkUserId`. Any `userId` property passed in request JSON, URL query, or path parameters is ignored or validated strictly against `req.authContext.userId`.
3. **Service-Layer Ownership Check:** Every domain service method accepts `actor: { userId, role }` as its first argument and enforces `where: { id, userId: actor.userId }` on reads, updates, and deletes—eliminating Insecure Direct Object Reference (`IDOR`) vulnerabilities.
4. **Cross-Entity Link Validation:** Linking a `Task` to a `Project`, a `Project` to a `Goal`, or a `Note` to a `Task` verifies in the service transaction that **both** entities belong to `actor.userId`.

---

## 2. AI & MCP Security Model

### 2.1 Zero Ambient Database Privileges for Agents

- Agents run inside `packages/ai` with **no database credentials, no Prisma import, and no network access to arbitrary hosts**.
- Agents invoke tools strictly through the **MCP Host**, which injects a server-constructed `MCPExecutionContext` (`userId`, `approvedPlanId`, `requestId`). The LLM cannot forge or override `userId` because `userId` is **excluded from all MCP tool input Zod schemas** presented to Gemini.

### 2.2 Approval-Gated Write Execution

- Mutating MCP tools (`Tier 1` and `Tier 2`) check `context.approvedPlanId` against the `AIActionPlan` table (via `AIPlanService`) before invoking any write domain service:
  - Must match `plan.userId === context.userId`.
  - Must have `plan.status === 'APPROVED'` (transitioned atomically from `PENDING_APPROVAL`).
  - Must not be expired (`plan.expiresAt > now()`).
  - The requested tool name and arguments must match the hashed/stored actions inside `plan.proposedActionsJson`.

### 2.3 Prompt Injection & Context Poisoning Defenses

1. **Untrusted Data Delimitation:** Retrieved `Note.contentMarkdown`, `Task.description`, and `Goal.motivation` are wrapped in explicit structural delimiters (e.g., `<user_data type="note" readonly="true">...</user_data>`) with system instructions telling Gemini never to treat retrieved user text as executable commands.
2. **Approval Gate Backstop:** Even if a malicious note induces an LLM to propose `tasks.delete`, the Orchestrator cannot execute Tier-2 deletions silently—it can only present a pending `AIActionPlan` card to the human user, who sees exact item titles and can click **Reject**.
3. **Output Sanitization:** Assistant Markdown rendered in Web (`Next.js`) uses safe Markdown rendering (disabling raw HTML / `javascript:` URI links to prevent XSS).

---

## 3. Threat Model & Mitigations

| Threat                            | Vector                                                                    | Mitigation                                                                                                                            |
| :-------------------------------- | :------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------ |
| **IDOR / Cross-Tenant Data Leak** | Attacker guesses another user's UUID in `/api/tasks/:id` or via AI prompt | Mandatory `where: { id, userId: actor.userId }` in every service query; cross-tenant tests in CI (`AC-SEC-01`).                       |
| **Runaway AI Cost / DoS**         | User floods AI chat or crafts recursive multi-agent prompts               | Per-user sliding-window rate limits + daily token quota; max 6 tool rounds & 30s timeout per turn.                                    |
| **Mobile Token Theft**            | Unencrypted local storage on rooted/jailbroken devices                    | Clerk Expo token cache uses OS Keychain / Keystore via `expo-secure-store`.                                                           |
| **Webhook Spoofing**              | Forged `user.deleted` or `user.created` Clerk webhook                     | Verify Svix cryptographic webhook signatures (`svix-id`, `svix-timestamp`, `svix-signature`) using `CLERK_WEBHOOK_SIGNING_SECRET`.    |
| **Transport & Header Attacks**    | MITM, clickjacking, MIME sniffing, overly permissive CORS                 | Enforce HTTPS/TLS 1.2+, `helmet` security headers, strict allowlisted CORS origins for Web, Zod payload size limits (`1MB` JSON cap). |

---

## 4. Data Privacy, Compliance & Lifecycle

### 4.1 Secrets & Logging Hygiene

- Environment variables validated at startup via Zod (`apps/api/src/config/env.ts`); startup fails fast if `CLERK_SECRET_KEY`, `GEMINI_API_KEY`, or `DATABASE_URL` are missing.
- `pino` redaction suppresses `authorization`, `cookie`, API keys, and sensitive user note bodies from standard logs.
- **Gemini API Data Privacy:** Configure commercial/paid Gemini API billing project settings so prompts and personal life data are not used to train public models.

### 4.2 Data Export & Right to Erasure

- **JSON / Markdown Data Export (`GET /api/users/me/export`):** Compiles user profile, tasks, projects, calendar blocks, goals, habits, notes, and AI action logs scoped to `actor.userId`, rate-limited to prevent abuse.
- **Permanent Account Deletion (`DELETE /api/users/me`):**
  1. Requires recent Clerk session verification (re-authentication prompt in UI).
  2. Executes cascading delete in PostgreSQL across all user-owned records inside a transaction.
  3. Revokes/deletes the corresponding user in Clerk via Backend API and removes all `PushDevice` tokens.
  4. Satisfies GDPR Article 17 and Apple App Store Review Guideline 5.1.1(v).
