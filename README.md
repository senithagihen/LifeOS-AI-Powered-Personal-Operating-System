# LifeOS — AI-Powered Personal Operating System

LifeOS is an AI-powered personal operating system helping individuals manage tasks, projects, calendars, goals, habits, notes, and productivity analytics through a specialized multi-agent assistant powered by Google Gemini and the Model Context Protocol (MCP).

## Monorepo Structure

```text
LifeOS-AI-Powered-Personal-Operating-System/
├── apps/
│   ├── web/          # Next.js + TypeScript + Tailwind CSS
│   ├── mobile/       # Expo React Native + TypeScript + Expo Router
│   ├── api/          # Node.js + Express + TypeScript + Prisma (PostgreSQL)
│   └── mcp-server/   # Model Context Protocol (MCP) server & tool host
├── packages/
│   ├── shared/       # Shared Zod validation schemas, types & utilities (@lifeos/shared)
│   ├── ai/           # Gemini SDK adapter & multi-agent definitions (@lifeos/ai)
│   └── config/       # Shared TypeScript, ESLint & Prettier presets (@lifeos/config)
└── docs/             # PRD, Architecture, Database Schema & UI/UX Specifications
```

## Prerequisites (Windows 11 / PowerShell)

- **Node.js** `>= 20.19.0`
- **pnpm** `>= 10.0.0`
- **Docker** (recommended for local PostgreSQL)

## Quick Start (PowerShell)

```powershell
# 1. Copy environment template and fill in your credentials
Copy-Item .env.example .env

# 2. Install workspace dependencies
pnpm install

# 3. Verify types, lint, and builds across the monorepo
pnpm typecheck
pnpm lint
pnpm build
```

## Useful Scripts

- `pnpm dev` — Run development servers across workspaces via Turborepo
- `pnpm dev:web` — Start Next.js web app
- `pnpm dev:mobile` — Start Expo mobile dev server
- `pnpm dev:api` — Start Express API server
- `pnpm dev:mcp` — Start MCP server
- `pnpm build` — Build all packages and apps
- `pnpm typecheck` — Typecheck all packages and apps
- `pnpm lint` — Lint all workspaces
- `pnpm format` / `pnpm format:check` — Format or check formatting with Prettier
- `pnpm db:generate` / `pnpm db:validate` — Generate or validate Prisma client
