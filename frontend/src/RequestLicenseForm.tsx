import { requestEligibility } from "./requestEligibility";
import type { RequestReadState } from "./LicenseRequestsPanel";
import { useState } from "react";
import type { FormEvent } from "react";
import { maxUint256 } from "viem";
import type { Address, EIP1193Provider } from "viem";
import type { LicensePurpose } from "./blockchain/config";
import { licensePurposes, secondsPerDay, sepolia } from "./blockchain/config";
import { submitLicenseRequest } from "./blockchain/contractWrites";
import type { RunTransaction } from "./hooks/useContractTransaction";

const maxDurationDays = maxUint256 / secondsPerDay;

export function RequestLicenseForm({ asset, requests, assetUnavailable, provider, address, chainId, blocked, run, onConfirmed }: {
  requests: RequestReadState;
  assetUnavailable: boolean;
  asset?: { id: bigint; category: string; owner: Address };
  provider?: EIP1193Provider;
  address?: Address;
  chainId?: number;
  blocked: boolean;
  run: RunTransaction;
  onConfirmed: () => void;
}) {
  const [purpose, setPurpose] = useState<LicensePurpose>(0);
  const [days, setDays] = useState("");
  const [error, setError] = useState<string>();
  const walletMessage = !provider || !address
    ? "Connect MetaMask to request a license."
    : chainId !== sepolia.id ? "Switch MetaMask to Sepolia to request a license." : undefined;

  const eligibility = asset ? requestEligibility(address, asset, requests) : undefined;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!asset || !provider || !address || walletMessage || blocked || !eligibility?.allowed) return;

    const durationInput = days.trim().replace(/^0+/, "");
    if (!/^[0-9]+$/.test(durationInput)) {
      setError("Enter a positive whole number of days.");
      return;
    }
    if (durationInput.length > maxDurationDays.toString().length) {
      setError("The requested duration is too large for the contract.");
      return;
    }
    const durationDays = BigInt(durationInput);
    if (durationDays > maxDurationDays) {
      setError("The requested duration is too large for the contract.");
      return;
    }
    if (!licensePurposes[purpose]) {
      setError("Select a license purpose.");
      return;
    }

    const duration = durationDays * secondsPerDay;
    setError(undefined);
    void run({
      account: address,
      operation: `Requesting a license for Asset #${asset.id}`,
      successMessage: "License request confirmed.",
      submit: (onWalletConfirmation) => submitLicenseRequest({
        provider, account: address, assetId: asset.id, purpose, duration, onWalletConfirmation,
      }),
      onConfirmed: () => {
        setPurpose(0);
        setDays("");
        onConfirmed();
      },
    });
  }

  return (
    <section className="panel registration-panel" id="request-license" aria-labelledby="request-license-title" tabIndex={-1}>
      <h2 id="request-license-title">Request License</h2>
      {asset ? <p className="selected-asset">Data Asset #{asset.id.toString()} · {asset.category}</p>
        : <p className="subtle">{assetUnavailable ? "The selected asset is temporarily unavailable. Refresh assets before submitting." : "Choose Request License on a data asset."}</p>}
      {blocked && <p className="feedback"><a href="#transaction-feedback">View transaction feedback</a></p>}
      <form className="registration-form" onSubmit={submit} noValidate>
        <label>
          Purpose
          <select name="purpose" value={purpose} disabled={blocked} onChange={(event) => {
            const value = Number(event.target.value);
            if (value === 0 || value === 1 || value === 2) setPurpose(value);
          }}>
            {licensePurposes.map((label, value) => <option key={label} value={value}>{label}</option>)}
          </select>
        </label>
        <label>
          Requested duration (days)
          <input
            name="durationDays" value={days} disabled={blocked} inputMode="numeric"
            onChange={(event) => setDays(event.target.value)} aria-describedby="license-duration-help" required
          />
        </label>
        <p id="license-duration-help" className="subtle">The license period starts when the owner approves the request.</p>
        {walletMessage && <p className="subtle">{walletMessage}</p>}
        {eligibility?.message && eligibility.message !== walletMessage && <p className="subtle">{eligibility.message}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={!eligibility?.allowed || Boolean(walletMessage) || blocked}>Submit request</button>
      </form>
    </section>
  );
}
