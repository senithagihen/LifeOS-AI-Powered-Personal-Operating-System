# syntax=docker/dockerfile:1.7

FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.34.10 --activate
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json turbo.json ./
COPY packages/config/package.json packages/config/
COPY packages/shared/package.json packages/shared/
COPY apps/mcp-server/package.json apps/mcp-server/

RUN pnpm install --frozen-lockfile --filter @lifeos/mcp-server...

COPY packages/config packages/config
COPY packages/shared packages/shared
COPY apps/mcp-server apps/mcp-server

RUN pnpm --filter @lifeos/shared build && pnpm --filter @lifeos/mcp-server build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
ENV MCP_TRANSPORT=http
ENV MCP_HTTP_HOST=0.0.0.0
ENV MCP_HTTP_PORT=4100
WORKDIR /app

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/shared ./packages/shared
COPY --from=build /app/apps/mcp-server/node_modules ./apps/mcp-server/node_modules
COPY --from=build /app/apps/mcp-server/package.json ./apps/mcp-server/package.json
COPY --from=build /app/apps/mcp-server/dist ./apps/mcp-server/dist

USER node
EXPOSE 4100

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.MCP_HTTP_PORT || 4100) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/mcp-server/dist/cli.js"]
