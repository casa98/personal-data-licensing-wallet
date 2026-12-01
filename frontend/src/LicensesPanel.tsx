import { useEffect, useRef, useState } from "react";
import { isAddressEqual } from "viem";
import type { Address, EIP1193Provider } from "viem";
import { operationFeedback } from "./writeAvailability";
import type { WriteBlock } from "./writeAvailability";
import { AccountAddress } from "./AccountAddress";
import { licensePurposes, sepolia } from "./blockchain/config";
import { readLicenseValidity } from "./blockchain/contractReads";
import { submitLicenseAcceptance, submitLicenseRevocation } from "./blockchain/contractWrites";
import type { RunTransaction } from "./hooks/useContractTransaction";
import type { DatasetAccessProgress } from "./hooks/useDatasetAccess";
import { formatLicenseTimestamp, licenseStatus } from "./licenseStatus";
import type { License, LicenseReadState } from "./blockchain/contractReads";

type LicenseActions = {
  provider?: EIP1193Provider;
  address?: Address;
  chainId?: number;
  writeBlock?: WriteBlock;
  run: RunTransaction;
  onRefresh: () => void;
};
type Asset = { id: bigint; owner: Address; category: string };
type Validity = { status: "idle" | "checking" | "error" } | { status: "checked"; valid: boolean };
const accessFeedback = {
  challenge: "Requesting a dataset access challenge…",
  signature: "Waiting for your signature in MetaMask…",
  dataset: "Requesting the dataset…",
  downloaded: "Download initiated.",
};

function LicenseCard({ license, asset, timestamp, provider, address, chainId, writeBlock, run, onRefresh,
  datasetAccess, onAccessDataset, isReceived }: LicenseActions & {
  license: License;
  asset?: Asset;
  timestamp: bigint;
  isReceived: boolean;
  datasetAccess?: DatasetAccessProgress;
  onAccessDataset?: (licenseId: bigint) => void;
}) {
  const [validity, setValidity] = useState<Validity>({ status: "idle" });
  const checking = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const status = licenseStatus(license, timestamp);
  const isRecipient = Boolean(address && isAddressEqual(address, license.recipient));
  const isOwner = Boolean(asset && address && isAddressEqual(address, asset.owner));
  const acceptanceEligible = isRecipient && status === "Awaiting acceptance";
  const revocationEligible = isOwner && !license.revoked;
  const walletBlock = !provider || !address ? {
    message: "Connect MetaMask to continue.", target: "#wallet-panel",
  } : chainId !== sepolia.id ? {
    message: `Switch MetaMask to Sepolia to ${acceptanceEligible ? "accept" : "revoke"} this license.`,
    target: "#wallet-panel",
  } : undefined;
  const feedback = operationFeedback(writeBlock, address,
    { type: "acceptLicense", licenseId: license.id },
    { type: "revokeLicense", licenseId: license.id });
  const temporaryBlock = feedback ?? walletBlock;
  const canAccept = acceptanceEligible && !temporaryBlock;
  const canRevoke = revocationEligible && !temporaryBlock;
  const accessEligible = Boolean(onAccessDataset && isRecipient && status === "Active");
  const canAccess = accessEligible && Boolean(provider) && chainId === sepolia.id && !writeBlock;
  const revocationWarningId = `revoke-warning-${isReceived ? "received" : "granted"}-${license.id}`;

  function write(accept: boolean) {
    if (!provider || !address || (accept ? !canAccept : !canRevoke)) return;
    void run({
      identifier: { type: accept ? "acceptLicense" : "revokeLicense", licenseId: license.id },
      account: address,
      operation: `${accept ? "Accepting" : "Revoking"} License #${license.id}`,
      successMessage: accept ? "License acceptance confirmed." : "License revocation confirmed.",
      submit: (onWalletConfirmation) => {
        const args = { provider, account: address, licenseId: license.id, onWalletConfirmation };
        return accept ? submitLicenseAcceptance(args) : submitLicenseRevocation(args);
      },
      onConfirmed: onRefresh,
    });
  }

  async function checkValidity() {
    if (checking.current) return;
    checking.current = true;
    setValidity({ status: "checking" });
    try {
      const valid = await readLicenseValidity(license.id, license.recipient);
      if (mounted.current) setValidity({ status: "checked", valid });
    } catch {
      if (mounted.current) setValidity({ status: "error" });
    } finally {
      checking.current = false;
    }
  }

  return (
    <article className="asset-card">
      <div className="request-heading">
        <h3>License #{license.id.toString()}</h3>
        <span className={status === "Revoked" ? "badge badge-rejected" : status === "Active" ? "badge" : status === "Expired" ? "badge badge-neutral" : "badge badge-warning"}>{status}</span>
      </div>
      <p className="card-context">Data Asset #{license.dataAssetId.toString()}{asset && ` · ${asset.category}`}</p>
      <dl className="card-facts">
        <div><dt>Purpose</dt><dd>{licensePurposes[license.purpose] ?? "Unknown"}</dd></div>
        <div><dt>Expires at</dt><dd>{formatLicenseTimestamp(license.expiresAt)}</dd></div>
        {isReceived
          ? <div><dt>Asset owner</dt><dd>{asset ? <AccountAddress address={asset.owner} display="compact" /> : "Asset information unavailable"}</dd></div>
          : <div><dt>Recipient</dt><dd><AccountAddress address={license.recipient} display="compact" /></dd></div>}
      </dl>
      {revocationEligible && <p id={revocationWarningId} className="subtle feedback">Revocation cannot be undone for this license. It prevents future valid access, but cannot remove copies already obtained.</p>}
      <div className="wallet-actions request-actions">
        {acceptanceEligible && <button type="button" aria-label={`Accept License #${license.id}`} disabled={!canAccept} onClick={() => write(true)}>Accept License</button>}
        {revocationEligible && <button type="button" className="button-danger" aria-label={`Revoke License #${license.id}`}
          aria-describedby={revocationWarningId} disabled={!canRevoke} onClick={() => write(false)}>Revoke License</button>}
        <button type="button" className="button-secondary" aria-label={`Check validity of License #${license.id}`} disabled={validity.status === "checking"} onClick={checkValidity}>
          Check validity
        </button>
        {accessEligible && <button type="button" aria-label={`Access Dataset for License #${license.id}`}
          disabled={!canAccess} onClick={() => { if (canAccess) onAccessDataset?.(license.id); }}>
          Access Dataset
        </button>}
      </div>
      {(acceptanceEligible || revocationEligible) && temporaryBlock && (
        <p className="subtle feedback"><a href={temporaryBlock.target}>{temporaryBlock.message}</a></p>
      )}
      {accessEligible && provider && chainId !== sepolia.id && (
        <p className="subtle feedback"><a href="#wallet-panel">Switch MetaMask to Sepolia to access the dataset.</a></p>
      )}
      {datasetAccess && <p className={datasetAccess.status === "error" ? "error feedback" : "feedback"} role="status" aria-atomic="true">
        {datasetAccess.status === "error" ? datasetAccess.message : accessFeedback[datasetAccess.status]}
      </p>}
      <div className={`feedback validity-result ${validity.status === "error" ? "error" : validity.status === "checked" ? (validity.valid ? "validity-positive" : "validity-neutral") : ""}`} role="status">
        {validity.status === "checking" && "Checking validity…"}
        {validity.status === "error" && "Unable to check validity. Use Check validity to retry."}
        {validity.status === "checked" && (
          <>
            <p>{validity.valid ? "Valid" : "Not valid"} for the specified recipient.</p>
            <AccountAddress address={license.recipient} />
            <p className="subtle">Contract result at the time of this check. Displayed license fields may be older.</p>
          </>
        )}
      </div>
      <details className="card-details">
        <summary>Details</summary>
        <dl className="asset-details">
          <div><dt>Asset owner address</dt><dd>{asset ? <AccountAddress address={asset.owner} display="full" /> : "Asset information unavailable"}</dd></div>
          <div><dt>Recipient address</dt><dd><AccountAddress address={license.recipient} display="full" /></dd></div>
          <div><dt>Granted at</dt><dd>{formatLicenseTimestamp(license.createdAt)}</dd></div>
          <div><dt>Accepted</dt><dd>{license.accepted ? "Yes" : "No"}</dd></div>
          <div><dt>Revoked</dt><dd>{license.revoked ? "Yes" : "No"}</dd></div>
        </dl>
      </details>
    </article>
  );
}

export function LicensesPanel({ read, assets, assetReadStatus, datasetAccess, onAccessDataset, ...actions }: LicenseActions & {
  read: LicenseReadState;
  assets: Asset[];
  assetReadStatus: "loading" | "error" | "ready";
  datasetAccess: DatasetAccessProgress;
  onAccessDataset: (licenseId: bigint) => void;
}) {
  const { address, onRefresh } = actions;
  const received = read.status === "ready" && address
    ? read.licenses.filter((license) => isAddressEqual(address, license.recipient)) : [];
  const granted = read.status === "ready" && address && assetReadStatus === "ready"
    ? read.licenses.filter((license) => assets.some((asset) => asset.id === license.dataAssetId && isAddressEqual(address, asset.owner))) : [];
  function card(license: License, isReceived: boolean) {
    if (read.status !== "ready") return null;
    const showAccessProgress = isReceived && datasetAccess?.licenseId === license.id && address &&
      isAddressEqual(datasetAccess.account, address);
    return <LicenseCard key={license.id.toString()} license={license} timestamp={read.timestamp} isReceived={isReceived}
      asset={assets.find(({ id }) => id === license.dataAssetId)} {...actions}
      onAccessDataset={isReceived ? onAccessDataset : undefined}
      datasetAccess={showAccessProgress ? datasetAccess : undefined} />;
  }
  return (
    <section id="licenses" tabIndex={-1} className="panel asset-panel request-panel" aria-labelledby="licenses-title" aria-busy={read.status === "loading"}>
      <div className="asset-heading">
        <h2 id="licenses-title">My Licenses</h2>
        {address && read.status === "ready" && <button type="button" className="button-secondary" onClick={onRefresh}>Refresh licenses</button>}
      </div>
      {!address && <p className="subtle">Connect MetaMask to see your licenses.</p>}
      {address && read.status === "loading" && <p className="subtle" role="status">Loading licenses from Sepolia…</p>}
      {address && read.status === "error" && <><p className="error" role="alert">Could not read licenses on Sepolia.</p>
        <button type="button" className="button-secondary" onClick={onRefresh}>Retry licenses</button></>}
      {address && read.status === "ready" && (
        <>
          <p className="subtle feedback">Retrieved block timestamp: {formatLicenseTimestamp(read.timestamp)}</p>
          <details className="card-details">
            <summary>About license timing</summary>
            <p className="subtle feedback">Lifecycle status uses the latest retrieved blockchain timestamp. Refresh to update it. Expiration begins at grant.</p>
          </details>
          {(assetReadStatus !== "ready" || granted.length > 0) && <section className="request-group" aria-labelledby="granted-licenses-title">
            <h3 id="granted-licenses-title">Granted licenses</h3>
            {assetReadStatus === "loading" ? <p>Loading assets to determine granted licenses…</p>
              : assetReadStatus === "error" ? <p>Assets are unavailable. <a href="#data-assets">Retry the asset read</a> to determine granted licenses.</p>
              : granted.map((license) => card(license, false))}
          </section>}
          {received.length > 0 && <section className="request-group" aria-labelledby="received-licenses-title">
            <h3 id="received-licenses-title">Received licenses</h3>{received.map((license) => card(license, true))}
          </section>}
          {assetReadStatus === "ready" && granted.length === 0 && received.length === 0 && <p className="feedback">No licenses associated with this account.</p>}
        </>
      )}
    </section>
  );
}
