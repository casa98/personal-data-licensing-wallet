import { readContract } from "viem/actions";
import { dataLicensingAbi } from "./abi";
import { dataLicensingAddress } from "./config";
import { publicClient } from "./publicClient";

const contract = { abi: dataLicensingAbi, address: dataLicensingAddress } as const;

export async function readAssets() {
  const nextDataAssetId = await readContract(publicClient, {
    ...contract, functionName: "nextDataAssetId",
  });

  const reads = [];
  for (let assetId = 1n; assetId < nextDataAssetId; assetId++) {
    reads.push(readContract(publicClient, {
      ...contract, functionName: "dataAssets", args: [assetId],
    }));
  }

  const entries = await Promise.all(reads);
  // Solidity mapping getters return zero-initialized fields for absent IDs.
  const assets = entries
    .filter(([id]) => id !== 0n)
    .map(([id, owner, dataHash, category, createdAt]) => ({ id, owner, dataHash, category, createdAt }));

  return { nextDataAssetId, assets };
}
