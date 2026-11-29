import { expect, it } from "vitest";
import type { Address } from "viem";
import type { OperationIdentifier, TransactionState } from "./hooks/useContractTransaction";
import { operationFeedback, writeAvailability } from "./writeAvailability";

const account = "0xAD5B0D21d65b8A5148b5d182aC6638bbA9DcB89c";
const other = "0x0000000000000000000000000000000000000123";
const identifiers: OperationIdentifier[] = [
  { type: "registerAsset" },
  { type: "requestLicense", assetId: 2n },
  { type: "approveRequest", requestId: 2n },
  { type: "rejectRequest", requestId: 2n },
  { type: "acceptLicense", licenseId: 2n },
  { type: "revokeLicense", licenseId: 2n },
];

it.each(identifiers)("identifies the initiating operation using type, entity ID and account (%o)", (identifier) => {
  const state: TransactionState = { status: "wallet", identifier, account, operation: "Display text" };
  const block = writeAvailability(undefined, state, true);
  expect(operationFeedback(block, account.toLowerCase() as Address, identifier)?.message).toBe("Waiting for MetaMask.");
  expect(operationFeedback(block, other, identifier)?.message).toBe("Another transaction is in progress.");
  for (const different of identifiers.filter((entry) => entry.type !== identifier.type)) {
    expect(operationFeedback(block, account, different)?.message).toBe("Another transaction is in progress.");
  }
});

it("distinguishes matching operation types on different entities", () => {
  const state: TransactionState = {
    status: "confirming", account, identifier: { type: "revokeLicense", licenseId: 2n },
    operation: "Revoking License #2", hash: "0xab",
  };
  const block = writeAvailability(undefined, state, true);
  expect(operationFeedback(block, account, { type: "revokeLicense", licenseId: 1n })?.message).toBe("Another transaction is in progress.");
  expect(operationFeedback(block, account, { type: "revokeLicense", licenseId: 2n })?.message).toBe("Waiting for Sepolia confirmation…");
});

it("keeps acknowledgement and wallet activity explanations distinct", () => {
  const state: TransactionState = {
    status: "unconfirmed", account, identifier: { type: "registerAsset" },
    operation: "Registering an asset", hash: "0xab", acknowledged: false,
  };
  const block = writeAvailability(undefined, state, true);
  expect(operationFeedback(block, other, { type: "registerAsset" })?.message).toContain("acknowledge");
  expect(operationFeedback(block, account, { type: "registerAsset" })?.message).toContain("acknowledge");
  const wallet = operationFeedback(writeAvailability("switch", { status: "idle" }, false), account, { type: "registerAsset" });
  expect(wallet).toEqual({ message: "Waiting for MetaMask.", target: "#wallet-panel" });
});
