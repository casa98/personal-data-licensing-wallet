import pg from "pg";
import { createApp } from "./app.ts";

function readPort(name: string, fallback: number) {
  const value = process.env[name] || String(fallback);
  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    throw new Error(`${name} must be an integer from 1 to 65535`);
  }
  return port;
}

const { POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD } = process.env;
if (!POSTGRES_DB || !POSTGRES_USER || !POSTGRES_PASSWORD) {
  throw new Error("Set POSTGRES_DB, POSTGRES_USER and POSTGRES_PASSWORD");
}

const host = "127.0.0.1";
const port = readPort("PORT", 3001);
const pool = new pg.Pool({
  host,
  port: readPort("POSTGRES_PORT", 5432),
  database: POSTGRES_DB,
  user: POSTGRES_USER,
  password: POSTGRES_PASSWORD,
  connectionTimeoutMillis: 2000,
  query_timeout: 2000,
});

pool.on("error", () => console.error("An idle PostgreSQL connection was lost"));

const app = createApp(() => pool.query("SELECT 1"));
const server = app.listen(port, host, (error) => {
  if (error) {
    console.error(`Could not listen on ${host}:${port}`, error.message);
    process.exitCode = 1;
    shutdown();
    return;
  }
  console.log(`Backend listening at http://${host}:${port}`);
});

let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;

  server.close(() => {
    void pool.end().catch(() => {
      console.error("Could not close the PostgreSQL pool");
      process.exitCode = 1;
    });
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
