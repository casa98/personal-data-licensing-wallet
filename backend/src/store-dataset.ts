import { createPublicClient, http, parseAbi } from "viem";
import { sepolia } from "viem/chains";
import { storeDataset } from "./datasets.ts";
import { createPool } from "./db.ts";

// Getter signature from the checked-in Sepolia deployment artifact.
const abi = parseAbi([
  "function dataAssets(uint256) view returns (uint256 id, address owner, bytes32 dataHash, string category, uint256 createdAt)",
]);
const client = createPublicClient({ chain: sepolia, transport: http() });

async function readAsset(assetId: bigint) {
  const [id, , dataHash] = await client.readContract({
    address: "0x00776a5A8F03549808Cc6090Bb95278AB47491e3",
    abi,
    functionName: "dataAssets",
    args: [assetId],
  });
  return { id, dataHash };
}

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
