import { isAddressEqual } from "viem";
import type { Address } from "viem";
import type { OperationIdentifier, TransactionState } from "./hooks/useContractTransaction";

export type WriteBlock = {
  message: string;
  target: "#wallet-panel" | "#transaction-feedback" | "#licenses";
  transaction?: Exclude<TransactionState, { status: "idle" }>;
};

export function writeAvailability(
  walletPending: "connect" | "switch" | undefined,
  transaction: TransactionState,
  transactionBlocked: boolean,
): WriteBlock | undefined {
  if (transactionBlocked) {
    return {
      message: transaction.status === "unconfirmed"
        ? "Check and acknowledge the unconfirmed transaction before continuing."
        : "Another transaction is in progress.",
      target: "#transaction-feedback",
      transaction: transaction.status === "idle" ? undefined : transaction,
    };
  }
  if (walletPending) return { message: "Waiting for MetaMask.", target: "#wallet-panel" };
  return undefined;
}

function sameOperation(left: OperationIdentifier, right: OperationIdentifier) {
  if (left.type !== right.type) return false;
  if ("assetId" in left) return "assetId" in right && left.assetId === right.assetId;
  if ("requestId" in left) return "requestId" in right && left.requestId === right.requestId;
  if ("licenseId" in left) return "licenseId" in right && left.licenseId === right.licenseId;
  return true;
}

export function operationFeedback(
  block: WriteBlock | undefined,
  account: Address | undefined,
  ...operations: OperationIdentifier[]
): WriteBlock | undefined {
  const transaction = block?.transaction;
  if (!transaction || !account || !isAddressEqual(account, transaction.account) ||
    !operations.some((operation) => sameOperation(operation, transaction.identifier))) return block;

  let message: string;
  switch (transaction.status) {
    case "simulating": message = "Simulating transaction…"; break;
    case "wallet": message = "Waiting for MetaMask."; break;
    case "confirming": message = "Waiting for Sepolia confirmation…"; break;
    default: return block;
  }
  return {
    ...block,
    target: "#transaction-feedback",
    message: operations.length > 1 ? `${transaction.operation} · ${message}` : message,
  };
}
