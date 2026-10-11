import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";

import * as schema from "./schema.js";

export type Database = ReturnType<typeof createDatabase>["db"];

export function createDatabase(connectionString: string, options?: PoolConfig) {
  const pool = new Pool({
    ...options,
    connectionString,
  });

  return {
    db: drizzle(pool, { schema }),
    pool,
    async close() {
      await pool.end();
    },
  };
}
