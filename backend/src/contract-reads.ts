import { createPublicClient, http, parseAbi } from "viem";
import type { Address } from "viem";
import { dataLicensingAddress, sepolia } from "./sepolia.ts";

// Signatures from the checked-in Sepolia deployment artifact.
const abi = parseAbi([
  "function licenses(uint256) view returns (uint256 id, uint256 dataAssetId, address recipient, uint8 purpose, uint256 expiresAt, bool accepted, bool revoked, uint256 createdAt)",
  "function isLicenseValid(uint256 licenseId, address recipient) view returns (bool)",
  "function dataAssets(uint256) view returns (uint256 id, address owner, bytes32 dataHash, string category, uint256 createdAt)",
]);
const client = createPublicClient({ chain: sepolia, transport: http(), cacheTime: 0 });
const contract = { address: dataLicensingAddress, abi, blockTag: "latest" } as const;

export async function readLicense(licenseId: bigint) {
  const [id, dataAssetId] = await client.readContract({
    ...contract,
    functionName: "licenses",
    args: [licenseId],
  });
  return { id, dataAssetId };
}

export function isLicenseValid(licenseId: bigint, recipient: Address) {
  return client.readContract({ ...contract, functionName: "isLicenseValid", args: [licenseId, recipient] });
}

export async function readAsset(assetId: bigint) {
  const [id, , dataHash] = await client.readContract({
    ...contract,
    functionName: "dataAssets",
    args: [assetId],
  });
  return { id, dataHash };
}
