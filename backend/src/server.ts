import { createApp } from "./app.ts";
import { isLicenseValid, readAsset, readLicense } from "./contract-reads.ts";
import { createPool, readPort, readStoredDataset } from "./db.ts";

const host = "127.0.0.1";
const port = readPort("PORT", 3001);
const pool = createPool();

const app = createApp(() => pool.query("SELECT 1"), {
  readLicense,
  isLicenseValid,
  readAsset,
  readDataset: (assetId) => readStoredDataset(pool, assetId),
});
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
