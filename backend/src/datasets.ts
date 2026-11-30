import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";

const maxAssetId = (1n << 256n) - 1n;

export function parseAssetId(value: string): bigint {
  if (!/^[1-9][0-9]{0,77}$/.test(value)) {
    throw new Error("Asset ID must be a positive decimal integer without leading zeros");
  }

  const assetId = BigInt(value);
  if (assetId > maxAssetId) throw new Error("Asset ID exceeds the uint256 maximum");
  return assetId;
}

export function hashDataset(content: Uint8Array): `0x${string}` {
  return `0x${createHash("sha256").update(content).digest("hex")}`;
}

export async function storeDataset(
  assetIdInput: string,
  path: string,
  readAsset: (assetId: bigint) => Promise<{ id: bigint; dataHash: string }>,
  db: { query(sql: string, values: [string, string, Buffer]): Promise<{ rowCount: number | null }> },
) {
  const assetId = parseAssetId(assetIdInput);
  const content = await readFile(path);
  const hash = hashDataset(content);
  const asset = await readAsset(assetId);

  if (asset.id === 0n) throw new Error(`Asset ${assetId} does not exist on Sepolia`);
  if (asset.id !== assetId) throw new Error(`Sepolia returned a different ID for asset ${assetId}`);
  if (asset.dataHash.toLowerCase() !== hash) {
    throw new Error(`File SHA-256 does not match the registered hash for asset ${assetId}`);
  }

  const { rowCount } = await db.query(
    `INSERT INTO datasets (asset_id, filename, content)
     VALUES ($1, $2, $3)
     ON CONFLICT (asset_id) DO NOTHING`,
    [assetId.toString(), basename(path), content],
  );
  if (rowCount === 0) throw new Error(`A dataset already exists for asset ${assetId}`);
}
