# LifeOS MCP Server — Client Connection & Testing Guide

**Package:** `@lifeos/mcp-server` (`apps/mcp-server`)  
**SDK:** `@modelcontextprotocol/sdk` (`1.32.3`)  
**Architecture Model:** Read-only MCP host delegating strictly through authorized backend domain services (`apps/api`) with zero direct PostgreSQL or `@prisma/client` access.

---

## 1. Exposed MCP Capabilities

### Tools (Read-Only)

| Tool Name             | Description                                           | Scope & Privacy Controls                         |
| :-------------------- | :---------------------------------------------------- | :----------------------------------------------- |
| `search_tasks`        | Search/filter user tasks by view, priority, or status | User-owned + optional `approvedProjectIds` gate  |
| `get_task_details`    | Retrieve full details for one task UUID               | Redacts secret-like patterns; enforces ownership |
| `search_projects`     | Search projects, milestones, and completion progress  | Filters to user-owned & approved project IDs     |
| `get_calendar_events` | Fetch scheduled calendar blocks inside a time window  | Scoped to user's IANA timezone and `userId`      |
| `search_notes`        | Keyword/folder/tag search across personal notes       | Excludes archived by default; caps excerpts 500c |
| `get_goal_progress`   | Retrieve active/achieved goals and percentages        | User-owned read-only summary                     |

### Resources

- `lifeos://capabilities` — Static non-PII server capabilities and approval policy.
- `lifeos://tasks/metadata` — Authorized task enums, counts, and tag taxonomy.
- `lifeos://projects/{projectId}` — Parameterized resource template for user-approved projects.
- `lifeos://knowledge/notes/{noteId}` — Parameterized resource template for non-archived Markdown notes.

### Prompts

- `daily_planning`
- `weekly_review`
- `task_prioritization`
- `goal_progress_review`

---

## 2. Running & Connecting in STDIO Mode (Local Clients)

Build the workspace packages first:

```powershell
pnpm --filter @lifeos/shared build
pnpm --filter @lifeos/mcp-server build
```

Ensure the LifeOS API (`apps/api`) is running (`http://localhost:4000`), and obtain a valid Clerk session Bearer JWT for your account.

### Option A: Claude Desktop / Cursor / Windsurf (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "lifeos": {
      "command": "node",
      "args": [
        "C:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/mcp-server/dist/cli.js"
      ],
      "env": {
        "MCP_TRANSPORT": "stdio",
        "LIFEOS_API_BASE_URL": "http://localhost:4000",
        "LIFEOS_MCP_AUTH_TOKEN": "<YOUR_CLERK_BEARER_JWT>",
        "LIFEOS_MCP_APPROVED_PROJECT_IDS": ""
      }
    }
  }
}
```

### Option B: Official MCP Inspector (Development Testing)

```powershell
$env:MCP_TRANSPORT="stdio"
$env:LIFEOS_API_BASE_URL="http://localhost:4000"
$env:LIFEOS_MCP_AUTH_TOKEN="<YOUR_CLERK_BEARER_JWT>"
npx @modelcontextprotocol/inspector node apps/mcp-server/dist/cli.js
```

> [!NOTE]
> All operational audit logs in STDIO mode write strictly to `stderr` (`StderrMcpLogger`) with zero raw note bodies or bearer tokens so `stdout` stays reserved for JSON-RPC frames.

---

## 3. Running in Authenticated Streamable HTTP Mode

Start the server in HTTP mode for remote or browser-based MCP clients:

```powershell
$env:MCP_TRANSPORT="http"
$env:MCP_HTTP_HOST="127.0.0.1"
$env:MCP_HTTP_PORT="4100"
$env:LIFEOS_API_BASE_URL="http://localhost:4000"
$env:MCP_ALLOWED_ORIGINS="http://localhost:3000,http://localhost:6274"
pnpm --filter @lifeos/mcp-server start
```

- **Endpoint:** `http://127.0.0.1:4100/mcp` (and `/health` for readiness).
- **Required Header:** `Authorization: Bearer <CLERK_BEARER_JWT>` on every `POST`, `GET`, and `DELETE` call.
- **Session Isolation:** Each `mcp-session-id` is bound to the authenticated `userId` that initialized it; cross-user reuse returns HTTP `403 Forbidden`.

---

## 4. Automated Test Suite

Run the MCP SDK `InMemoryTransport` + `StreamableHTTPClientTransport` test suite:

```powershell
pnpm --filter @lifeos/mcp-server test
```
