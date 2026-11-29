import type { License } from "./blockchain/contractReads";

export function licenseStatus(license: License, timestamp: bigint) {
  if (license.revoked) return "Revoked";
  if (timestamp >= license.expiresAt) return "Expired";
  return license.accepted ? "Active" : "Awaiting acceptance";
}

export function formatLicenseTimestamp(timestamp: bigint) {
  // Date supports at most 8.64e15 milliseconds.
  if (timestamp < 0n || timestamp > 8_640_000_000_000n) return `Unix timestamp ${timestamp}`;
  return new Date(Number(timestamp) * 1000).toISOString().replace("T", " ").replace(".000Z", " UTC");
}
