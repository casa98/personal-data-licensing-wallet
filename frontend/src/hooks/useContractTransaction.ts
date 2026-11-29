import { useRef, useState } from "react";
import type { Address, Hash } from "viem";
import { confirmContractTransaction } from "../blockchain/contractWrites";

export type OperationIdentifier =
  | { type: "registerAsset" }
  | { type: "requestLicense"; assetId: bigint }
  | { type: "approveRequest"; requestId: bigint }
  | { type: "rejectRequest"; requestId: bigint }
  | { type: "acceptLicense"; licenseId: bigint }
  | { type: "revokeLicense"; licenseId: bigint };

type TransactionContext = { operation: string; account: Address; identifier: OperationIdentifier };

export type TransactionState =
  | { status: "idle" }
  | (TransactionContext & { status: "simulating" | "wallet" })
  | (TransactionContext & { status: "confirming"; hash: Hash })
  | (TransactionContext & { status: "confirmed"; hash: Hash; message: string })
  | (TransactionContext & { status: "error"; message: string; hash?: Hash })
  | (TransactionContext & { status: "unconfirmed"; hash: Hash; acknowledged: boolean });

type TransactionOperation = {
  identifier: OperationIdentifier;
  account: Address;
  operation: string;
  successMessage: string;
  submit: (onWalletConfirmation: () => void) => Promise<Hash>;
  onConfirmed: () => void;
};

export function useContractTransaction() {
  const [transaction, setTransaction] = useState<TransactionState>({ status: "idle" });
  const locked = useRef(false);
  const { status } = transaction;
  const blocked = status === "simulating" || status === "wallet" || status === "confirming" ||
    (status === "unconfirmed" && !transaction.acknowledged);

  async function run({ identifier, account, operation, successMessage, submit, onConfirmed }: TransactionOperation) {
    if (locked.current) return;
    locked.current = true;
    const context = { identifier, operation, account };
    setTransaction({ status: "simulating", ...context });

    let hash: Hash;
    try {
      hash = await submit(() => setTransaction({ status: "wallet", ...context }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not submit the transaction.";
      setTransaction({ status: "error", ...context, message });
      locked.current = false;
      return;
    }

    setTransaction({ status: "confirming", ...context, hash });
    let confirmation: Awaited<ReturnType<typeof confirmContractTransaction>>;
    try {
      confirmation = await confirmContractTransaction(hash, (updatedHash) => {
        hash = updatedHash;
        setTransaction({ status: "confirming", ...context, hash });
      });
    } catch {
      setTransaction({ status: "unconfirmed", ...context, hash, acknowledged: false });
      return;
    }

    locked.current = false;
    hash = confirmation.transactionHash;
    if (confirmation.replacementReason || confirmation.status !== "success") {
      const message = confirmation.replacementReason
        ? `The transaction was ${confirmation.replacementReason} in MetaMask.`
        : "The transaction reverted on Sepolia.";
      setTransaction({ status: "error", ...context, hash, message });
      return;
    }

    setTransaction({ status: "confirmed", ...context, hash, message: successMessage });
    onConfirmed();
  }

  function acknowledge() {
    if (transaction.status !== "unconfirmed" || transaction.acknowledged) return;
    locked.current = false;
    setTransaction({ ...transaction, acknowledged: true });
  }

  return { transaction, blocked, run, acknowledge };
}

export type RunTransaction = ReturnType<typeof useContractTransaction>["run"];
