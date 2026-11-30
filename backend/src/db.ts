import pg from "pg";
import type { Pool } from "pg";

export function readPort(name: string, fallback: number) {
  const value = process.env[name] || String(fallback);
  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    throw new Error(`${name} must be an integer from 1 to 65535`);
  }
  return port;
}

export function createPool() {
  const { POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD } = process.env;
  if (!POSTGRES_DB || !POSTGRES_USER || !POSTGRES_PASSWORD) {
    throw new Error("Set POSTGRES_DB, POSTGRES_USER and POSTGRES_PASSWORD");
  }

  const pool = new pg.Pool({
    host: "127.0.0.1",
    port: readPort("POSTGRES_PORT", 5432),
    database: POSTGRES_DB,
    user: POSTGRES_USER,
    password: POSTGRES_PASSWORD,
    connectionTimeoutMillis: 2000,
    query_timeout: 2000,
  });

  pool.on("error", () => console.error("An idle PostgreSQL connection was lost"));
  return pool;
}

export async function readStoredDataset(pool: Pool, assetId: bigint) {
  const { rows } = await pool.query<{ filename: string; content: Buffer }>(
    "SELECT filename, content FROM datasets WHERE asset_id = $1",
    [assetId.toString()],
  );
  return rows[0] ?? null;
}
