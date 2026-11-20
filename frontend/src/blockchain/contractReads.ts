import { createClient, http } from "viem";
import { readContract } from "viem/actions";
import { dataLicensingAbi } from "./abi";
import { dataLicensingAddress, sepolia } from "./config";

const publicClient = createClient({ chain: sepolia, transport: http() });
const contract = { abi: dataLicensingAbi, address: dataLicensingAddress } as const;

export async function readAssetPreview() {
  const [nextDataAssetId, [id, owner, dataHash, category, createdAt]] = await Promise.all([
    readContract(publicClient, { ...contract, functionName: "nextDataAssetId" }),
    readContract(publicClient, { ...contract, functionName: "dataAssets", args: [1n] }),
  ]);

  // Solidity mapping getters return zero-initialized fields for absent IDs.
  return {
    nextDataAssetId,
    asset: id === 0n ? null : { id, owner, dataHash, category, createdAt },
  };
}
