import { explorerTransactionUrl } from "./blockchain/config";
import { AccountAddress } from "./AccountAddress";
import type { TransactionState } from "./hooks/useContractTransaction";

function statusMessage(transaction: TransactionState) {
  switch (transaction.status) {
    case "idle": return "";
    case "simulating": return "Simulating transaction…";
    case "wallet": return "Confirm the transaction in MetaMask.";
    case "confirming": return "Transaction submitted. Waiting for Sepolia confirmation…";
    case "confirmed":
    case "error": return transaction.message;
    case "unconfirmed": return transaction.acknowledged
      ? "Confirmation is still unverified."
      : "Could not verify confirmation. Check Etherscan before submitting another transaction.";
  }
}

export function TransactionFeedback({ transaction, onAcknowledge }: {
  transaction: TransactionState;
  onAcknowledge: () => void;
}) {
  const message = statusMessage(transaction);
  const hash = "hash" in transaction ? transaction.hash : undefined;
  return (
    <div id="transaction-feedback" tabIndex={-1} className={transaction.status === "idle" ? undefined : "panel transaction-panel"}>
      {transaction.status !== "idle" && (
        <>
          <h2>{transaction.operation}</h2>
          <p className="feedback">Initiating account</p>
          <AccountAddress address={transaction.account} />
        </>
      )}
      <p className={transaction.status === "error" ? "error feedback" : "feedback"} role="status" aria-atomic="true">
        {transaction.status !== "idle" && <span className="sr-only">{transaction.operation}. </span>}
        {message}
      </p>
      {hash && (
        <p className="feedback">
          <a href={`${explorerTransactionUrl}${hash}`} target="_blank" rel="noopener noreferrer" aria-label={`View transaction ${hash} on Sepolia Etherscan`}>
            <code>{hash}</code>
          </a>
        </p>
      )}
      {transaction.status === "unconfirmed" && !transaction.acknowledged && (
        <button className="button-secondary feedback" type="button" onClick={onAcknowledge}>
          I’ve checked the transaction
        </button>
      )}
    </div>
  );
}
