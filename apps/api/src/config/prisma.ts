import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import pg from "pg";
import { getEnv } from "./env.js";

interface PrismaBundle {
  client: PrismaClient;
  pool: pg.Pool;
}

let bundle: PrismaBundle | undefined;

export function createPrismaBundle(databaseUrl: string): PrismaBundle {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
  });
  const adapter = new PrismaPg(pool);
  const client = new PrismaClient({ adapter });
  return { client, pool };
}

export function getPrismaClient(): PrismaClient {
  if (!bundle) {
    const env = getEnv();
    bundle = createPrismaBundle(env.databaseUrl);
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
