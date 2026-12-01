import { useState } from "react";
import type { FormEvent } from "react";
import type { Address, EIP1193Provider, Hash } from "viem";
import { operationFeedback } from "./writeAvailability";
import type { WriteBlock } from "./writeAvailability";
import { sepolia } from "./blockchain/config";
import { submitAssetRegistration } from "./blockchain/contractWrites";
import type { RunTransaction } from "./hooks/useContractTransaction";

export function RegisterAssetForm({ hidden, provider, address, chainId, writeBlock, run, onConfirmed }: {
  hidden: boolean;
  provider?: EIP1193Provider;
  address?: Address;
  chainId?: number;
  writeBlock?: WriteBlock;
  run: RunTransaction;
  onConfirmed: () => void;
}) {
  const blocked = Boolean(writeBlock);
  const feedback = operationFeedback(writeBlock, address, { type: "registerAsset" });
  const [category, setCategory] = useState("");
  const [dataHash, setDataHash] = useState("");
  const [error, setError] = useState<string>();
  const walletMessage = !provider || !address
    ? "Connect MetaMask to register an asset."
    : chainId !== sepolia.id ? "Switch MetaMask to Sepolia to register an asset." : undefined;

  function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!provider || !address || walletMessage || blocked) return;

    const trimmedCategory = category.trim();
    if (!trimmedCategory) {
      setError("Enter a category.");
      return;
    }
    if (!/^0x[0-9a-fA-F]{64}$/.test(dataHash)) {
      setError("Enter 0x followed by exactly 64 hexadecimal characters.");
      return;
    }
    if (/^0x0{64}$/.test(dataHash)) {
      setError("The data hash cannot be all zeros.");
      return;
    }

    setError(undefined);
    void run({
      identifier: { type: "registerAsset" },
      account: address,
      operation: "Registering a data asset",
      successMessage: "Registration confirmed.",
      submit: (onWalletConfirmation) => submitAssetRegistration({
        provider, account: address, dataHash: dataHash as Hash, category: trimmedCategory, onWalletConfirmation,
      }),
      onConfirmed: () => {
        setCategory("");
        setDataHash("");
        onConfirmed();
      },
    });
  }

  return (
    <section id="register-asset" hidden={hidden} className="panel registration-panel" aria-labelledby="registration-title">
      <h2 id="registration-title">Register Data Asset</h2>
      <p id="registration-help" className="subtle">
        Use a synthetic test hash and keep the dataset off-chain.
      </p>

      <form className="registration-form" onSubmit={register} noValidate>
        <label>
          Category
          <input name="category" value={category} disabled={blocked} onChange={(event) => setCategory(event.target.value)} required />
        </label>
        <label>
          Data hash
          <input
            name="dataHash" value={dataHash} disabled={blocked} onChange={(event) => setDataHash(event.target.value)}
            spellCheck={false} autoCapitalize="none" autoComplete="off" aria-describedby="registration-help" required
          />
        </label>
        {feedback ? <p className="subtle"><a href={feedback.target}>{feedback.message}</a></p>
          : walletMessage && <p className="subtle"><a href="#wallet-panel">{walletMessage}</a></p>}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={Boolean(walletMessage) || blocked}>Register Asset</button>
      </form>
    </section>
  );
}
