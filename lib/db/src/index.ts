import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.warn(
    "DATABASE_URL is not set; starting in temporary guest-only mode without saved accounts or profiles.",
  );
}

export const pool = new Pool(
  connectionString
    ? { connectionString }
    : {
        host: "127.0.0.1",
        port: 1,
        connectionTimeoutMillis: 500,
        idleTimeoutMillis: 1_000,
        max: 1,
      },
);
export const db = drizzle(pool, { schema });

export * from "./schema";
