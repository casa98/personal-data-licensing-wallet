import { getBlock, readContract } from "viem/actions";
import type { Address } from "viem";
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

export async function readLicenseRequests() {
  const nextRequestId = await readContract(publicClient, {
    ...contract, functionName: "nextRequestId",
  });

  const reads = [];
  for (let requestId = 1n; requestId < nextRequestId; requestId++) {
    reads.push(readContract(publicClient, {
      ...contract, functionName: "licenseRequests", args: [requestId],
    }));
  }

  return (await Promise.all(reads))
    .filter(([id]) => id !== 0n)
    .map(([id, dataAssetId, requester, purpose, requestedDuration, status, createdAt]) => ({
      id, dataAssetId, requester, purpose, requestedDuration, status, createdAt,
    }));
}

export async function readLicenses() {
  const [nextLicenseId, block] = await Promise.all([
    readContract(publicClient, { ...contract, functionName: "nextLicenseId" }),
    getBlock(publicClient, { blockTag: "latest" }),
  ]);
  const reads = [];
  for (let id = 1n; id < nextLicenseId; id++) {
    reads.push(readContract(publicClient, { ...contract, functionName: "licenses", args: [id] }));
  }
  const licenses = (await Promise.all(reads))
    .filter(([id]) => id !== 0n)
    .map(([id, dataAssetId, recipient, purpose, expiresAt, accepted, revoked, createdAt]) => ({
      id, dataAssetId, recipient, purpose, expiresAt, accepted, revoked, createdAt,
    }));
  return { licenses, timestamp: block.timestamp };
}

export function readLicenseValidity(licenseId: bigint, recipient: Address) {
  return readContract(publicClient, {
    ...contract, functionName: "isLicenseValid", args: [licenseId, recipient],
  });
}

export type AssetReadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; list: Awaited<ReturnType<typeof readAssets>> };

export type RequestReadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; requests: Awaited<ReturnType<typeof readLicenseRequests>> };

export type License = Awaited<ReturnType<typeof readLicenses>>["licenses"][number];
export type LicenseReadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; licenses: License[]; timestamp: bigint };
