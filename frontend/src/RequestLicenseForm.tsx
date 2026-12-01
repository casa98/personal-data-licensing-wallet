import { useState } from "react";
import type { FormEvent } from "react";
import { maxUint256 } from "viem";
import type { Address, EIP1193Provider } from "viem";
import { operationFeedback } from "./writeAvailability";
import type { WriteBlock } from "./writeAvailability";
import { requestEligibility } from "./requestEligibility";
import type { LicenseReadState, RequestReadState } from "./blockchain/contractReads";
import type { LicensePurpose } from "./blockchain/config";
import { licensePurposes, secondsPerDay, sepolia } from "./blockchain/config";
import { submitLicenseRequest } from "./blockchain/contractWrites";
import type { RunTransaction } from "./hooks/useContractTransaction";

const maxDurationDays = maxUint256 / secondsPerDay;

export function RequestLicenseForm({ hidden, onDismiss, asset, licenses, requests, assetUnavailable, provider, address, chainId, writeBlock, run, onConfirmed }: {
  hidden: boolean;
  onDismiss: () => void;
  requests: RequestReadState;
  licenses: LicenseReadState;
  assetUnavailable: boolean;
  asset?: { id: bigint; category: string; owner: Address };
  provider?: EIP1193Provider;
  address?: Address;
  chainId?: number;
  writeBlock?: WriteBlock;
  run: RunTransaction;
  onConfirmed: () => void;
}) {
  const blocked = Boolean(writeBlock);
  const [purpose, setPurpose] = useState<LicensePurpose>(0);
  const [days, setDays] = useState("");
  const [error, setError] = useState<string>();
  const walletMessage = !provider || !address
    ? "Connect MetaMask to request a license."
    : chainId !== sepolia.id ? "Switch MetaMask to Sepolia to request a license." : undefined;

  const eligibility = asset ? requestEligibility(address, asset, requests, licenses) : undefined;

  const feedback = asset ? operationFeedback(writeBlock, address, { type: "requestLicense", assetId: asset.id }) : writeBlock;
  const notice = eligibility && !eligibility.allowed ? eligibility
    : feedback ?? (walletMessage ? { message: walletMessage, target: "#wallet-panel" } : eligibility);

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
      identifier: { type: "requestLicense", assetId: asset.id },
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
    <section hidden={hidden} className="panel registration-panel" id="request-license" aria-labelledby="request-license-title" tabIndex={-1}>
      <div className="form-heading">
        <h2 id="request-license-title">Request License</h2>
        <button type="button" className="button-secondary" onClick={onDismiss}>Dismiss</button>
      </div>
      {asset ? <p className="selected-asset">Data Asset #{asset.id.toString()} · {asset.category}</p>
        : assetUnavailable && <p className="subtle">The selected asset is temporarily unavailable. Refresh assets before submitting.</p>}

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
        {notice?.message && <p className="subtle">
          {notice.target ? <a href={notice.target}>{notice.message}</a> : notice.message}
        </p>}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={!eligibility?.allowed || Boolean(walletMessage) || blocked}>Submit request</button>
      </form>
    </section>
  );
}
