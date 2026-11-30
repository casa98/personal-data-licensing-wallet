import { randomBytes } from "node:crypto";
import { getAddress, isAddress, isAddressEqual, recoverMessageAddress, zeroAddress } from "viem";
import type { Address } from "viem";
import { parsePositiveUint256 } from "./ids.ts";
import { dataLicensingAddress, sepolia } from "./sepolia.ts";

export const datasetAccessOperation = "dataset:access";
const challengeTtlMs = 5 * 60 * 1000;
const maxOutstandingChallenges = 500;

type Challenge = {
  message: string;
  address: Address;
  licenseId: bigint;
  operation: typeof datasetAccessOperation;
  expiresAtMs: number;
};

export function createWalletAuth() {
  const challenges = new Map<string, Challenge>();

  function issueChallenge(licenseIdInput: unknown, addressInput: unknown) {
    if (typeof addressInput !== "string" || !isAddress(addressInput) || addressInput === zeroAddress) {
      return { ok: false, error: "invalid_input" } as const;
    }
    const address = getAddress(addressInput);

    let licenseId: bigint;
    try {
      licenseId = parsePositiveUint256(licenseIdInput, "License ID");
    } catch {
      return { ok: false, error: "invalid_input" } as const;
    }

    const now = Date.now();
    for (const [id, challenge] of challenges) {
      if (challenge.expiresAtMs <= now) challenges.delete(id);
    }
    if (challenges.size >= maxOutstandingChallenges) {
      return { ok: false, error: "challenge_capacity" } as const;
    }

    const challengeId = randomBytes(32).toString("hex");
    const expiresAtMs = now + challengeTtlMs;
    const expiresAt = new Date(expiresAtMs).toISOString();
    const message = [
      "Personal Data Licensing Wallet",
      `Operation: ${datasetAccessOperation}`,
      `License ID: ${licenseId}`,
      `Wallet address: ${address}`,
      `Chain ID: ${sepolia.id}`,
      `Contract: ${dataLicensingAddress}`,
      `Challenge ID: ${challengeId}`,
      `Expires at: ${expiresAt}`,
    ].join("\n");

    challenges.set(challengeId, { message, address, licenseId, operation: datasetAccessOperation, expiresAtMs });
    return { ok: true, challenge: { challengeId, message, expiresAt } } as const;
  }

  async function verifyChallenge(
    challengeId: unknown,
    signature: unknown,
    expected: { licenseId: bigint; operation: string },
  ) {
    if (typeof challengeId !== "string") return null;
    const challenge = challenges.get(challengeId);
    if (!challenge) return null;
    if (challenge.expiresAtMs <= Date.now()) {
      challenges.delete(challengeId);
      return null;
    }

    if (challenge.licenseId !== expected.licenseId || challenge.operation !== expected.operation) return null;
    if (!isMessageSignature(signature)) return null;

    // Consume synchronously before recovery so concurrent calls cannot reuse the challenge.
    challenges.delete(challengeId);
    let address: Address;
    try {
      address = await recoverMessageAddress({ message: challenge.message, signature });
    } catch {
      return null;
    }

    if (challenge.expiresAtMs <= Date.now() || !isAddressEqual(address, challenge.address)) return null;
    return { address, licenseId: challenge.licenseId, operation: challenge.operation };
  }

  return { issueChallenge, verifyChallenge };
}

export function isMessageSignature(value: unknown): value is `0x${string}` {
  return typeof value === "string" && /^0x[0-9a-fA-F]{130}$/.test(value);
}
