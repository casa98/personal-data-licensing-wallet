import { useState } from "react";
import type { FormEvent } from "react";
import type { Address, EIP1193Provider, Hash } from "viem";
import { explorerTransactionUrl, sepolia } from "./blockchain/config";
import { confirmAssetRegistration, submitAssetRegistration } from "./blockchain/contractWrites";

type Registration =
  | { status: "idle" | "simulating" | "wallet" }
  | { status: "confirming" | "confirmed"; hash: Hash }
  | { status: "unconfirmed"; hash: Hash; acknowledged: boolean }
  | { status: "error"; message: string; hash?: Hash };

export function RegisterAssetForm({ provider, address, chainId, onConfirmed }: {
  provider?: EIP1193Provider;
  address?: Address;
  chainId?: number;
  onConfirmed: () => void;
}) {
  const [category, setCategory] = useState("");
  const [dataHash, setDataHash] = useState("");
  const [registration, setRegistration] = useState<Registration>({ status: "idle" });
  const { status } = registration;
  const pending = status === "simulating" || status === "wallet" || status === "confirming";
  const needsAcknowledgement = status === "unconfirmed" && !registration.acknowledged;
  const walletMessage = !provider || !address
    ? "Connect MetaMask to register an asset."
    : chainId !== sepolia.id ? "Switch MetaMask to Sepolia to register an asset." : undefined;
  const hash = "hash" in registration ? registration.hash : undefined;

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!provider || !address || walletMessage || pending || needsAcknowledgement) return;

    const trimmedCategory = category.trim();
    if (!trimmedCategory) {
      setRegistration({ status: "error", message: "Enter a category." });
      return;
    }
    if (!/^0x[0-9a-fA-F]{64}$/.test(dataHash)) {
      setRegistration({ status: "error", message: "Enter 0x followed by exactly 64 hexadecimal characters." });
      return;
    }
    if (/^0x0{64}$/.test(dataHash)) {
      setRegistration({ status: "error", message: "The data hash cannot be all zeros." });
      return;
    }

    setRegistration({ status: "simulating" });
    let transactionHash: Hash;
    try {
      transactionHash = await submitAssetRegistration({
        provider, account: address, dataHash: dataHash as Hash, category: trimmedCategory,
        onWalletConfirmation: () => setRegistration({ status: "wallet" }),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not submit the registration.";
      setRegistration({ status: "error", message });
      return;
    }

    setRegistration({ status: "confirming", hash: transactionHash });
    try {
      const confirmation = await confirmAssetRegistration(transactionHash, (updatedHash) => {
        transactionHash = updatedHash;
        setRegistration({ status: "confirming", hash: transactionHash });
      });
      if (confirmation.replacementReason || confirmation.status !== "success") {
        const message = confirmation.replacementReason
          ? `The registration transaction was ${confirmation.replacementReason} in MetaMask.`
          : "The registration transaction reverted on Sepolia.";
        setRegistration({ status: "error", message, hash: confirmation.transactionHash });
        return;
      }

      setRegistration({ status: "confirmed", hash: confirmation.transactionHash });
      setCategory("");
      setDataHash("");
      onConfirmed();
    } catch {
      setRegistration({ status: "unconfirmed", hash: transactionHash, acknowledged: false });
    }
  }

  return (
    <section className="panel registration-panel" aria-labelledby="registration-title">
      <h2 id="registration-title">Register Data Asset</h2>
      <p id="registration-help" className="subtle">
        Use a synthetic test hash and keep the dataset off-chain.
      </p>
      <form className="registration-form" onSubmit={register} noValidate>
        <label>
          Category
          <input name="category" value={category} disabled={pending} onChange={(event) => setCategory(event.target.value)} required />
        </label>
        <label>
          Data hash
          <input
            name="dataHash" value={dataHash} disabled={pending} onChange={(event) => setDataHash(event.target.value)}
            spellCheck={false} autoCapitalize="none" autoComplete="off" aria-describedby="registration-help" required
          />
        </label>
        {walletMessage && <p className="subtle">{walletMessage}</p>}
        <button type="submit" disabled={Boolean(walletMessage) || pending || needsAcknowledgement}>Register Asset</button>
      </form>
      {status === "simulating" && <p className="feedback" role="status">Simulating registration…</p>}
      {status === "wallet" && <p className="feedback" role="status">Confirm the transaction in MetaMask.</p>}
      {status === "confirming" && <p className="feedback" role="status">Transaction submitted. Waiting for Sepolia confirmation…</p>}
      {status === "confirmed" && <p className="feedback" role="status">Registration confirmed.</p>}
      {status === "error" && <p className="error feedback" role="alert">{registration.message}</p>}
      {status === "unconfirmed" && (
        <p className="feedback" role="status">
          {needsAcknowledgement
            ? "Could not verify confirmation. Check Etherscan before submitting another registration."
            : "Confirmation is still unverified."}
        </p>
      )}
      {hash && (
        <p className="transaction-link feedback">
          <a href={`${explorerTransactionUrl}${hash}`} aria-label={`View transaction ${hash} on Sepolia Etherscan`}>
            <code>{hash}</code>
          </a>
        </p>
      )}
      {status === "unconfirmed" && needsAcknowledgement && (
        <button
          className="button-secondary feedback"
          type="button"
          onClick={() => setRegistration({ ...registration, acknowledged: true })}
        >
          I’ve checked the transaction
        </button>
      )}
    </section>
  );
}
