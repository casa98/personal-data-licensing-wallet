import { readAsset } from "./contract-reads.ts";
import { storeDataset } from "./datasets.ts";
import { createPool } from "./db.ts";

const [assetId, path, ...extra] = process.argv.slice(2);

try {
  if (!assetId || !path || extra.length) {
    throw new Error("Usage: npm run dataset:store -- <asset-id> <file-path>");
  }

  const pool = createPool();
  try {
    await storeDataset(assetId, path, readAsset, pool);
  } finally {
    await pool.end();
  }
  console.log(`Stored the dataset for asset ${assetId}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
