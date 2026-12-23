import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import pg from "pg";
import { getEnv } from "./env.js";

interface PrismaBundle {
  client: PrismaClient;
  pool: pg.Pool;
}

let bundle: PrismaBundle | undefined;

export interface PrismaPoolOptions {
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
}

export function createPrismaBundle(
  databaseUrl: string,
  poolOptions: PrismaPoolOptions = {},
): PrismaBundle {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: poolOptions.max ?? 10,
    idleTimeoutMillis: poolOptions.idleTimeoutMillis ?? 30_000,
    connectionTimeoutMillis: poolOptions.connectionTimeoutMillis ?? 5_000,
  });
  pool.on("error", (err) => {
    process.stderr.write(
      `${JSON.stringify({
        timestamp: new Date().toISOString(),
        level: "error",
        service: "lifeos-api",
        event: "db.pool.error",
        message: err.message,
      })}\n`,
    );
  });
  const adapter = new PrismaPg(pool);
  const client = new PrismaClient({ adapter });
  return { client, pool };
}

export function getPrismaClient(): PrismaClient {
  if (!bundle) {
    const env = getEnv();
    bundle = createPrismaBundle(env.databaseUrl, {
      max: env.dbPoolMax,
      idleTimeoutMillis: env.dbIdleTimeoutMs,
      connectionTimeoutMillis: env.dbConnectionTimeoutMs,
    });
  }
  return bundle.client;
}

export async function checkDatabaseHealth(
  prismaClient: PrismaClient = getPrismaClient(),
): Promise<boolean> {
  try {
    await prismaClient.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export async function disconnectPrisma(): Promise<void> {
  if (!bundle) {
    return;
  }
  const current = bundle;
  bundle = undefined;
  await current.client.$disconnect();
  await current.pool.end();
}
