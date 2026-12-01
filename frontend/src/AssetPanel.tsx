import { useState } from "react";
import type { ReactNode } from "react";
import type { Address } from "viem";
import { operationFeedback } from "./writeAvailability";
import type { WriteBlock } from "./writeAvailability";
import { AccountAddress } from "./AccountAddress";
import type { AssetReadState, LicenseReadState, RequestReadState, readAssets } from "./blockchain/contractReads";
import { requestEligibility } from "./requestEligibility";

type AssetList = Awaited<ReturnType<typeof readAssets>>;

function CopyValue({ label, value, displayValue = value }: {
  label: string;
  value: string;
  displayValue?: ReactNode;
}) {
  const [copyStatus, setCopyStatus] = useState<"copied" | "failed">();

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  }

  return (
    <>
      <div className="copy-value">
        {copyStatus === "failed" || typeof displayValue === "string"
          ? <code title={value}>{copyStatus === "failed" ? value : displayValue}</code>
          : displayValue}
        <button type="button" className="button-secondary" onClick={copy} aria-label={`Copy ${label}`}>
          Copy
        </button>
      </div>
      {copyStatus && (
        <p className="subtle feedback" role="status">
          {copyStatus === "copied" ? `${label} copied.` : "Could not copy. Select the value to copy it manually."}
        </p>
      )}
    </>
  );
}

function AssetCard({ asset, onRequest, writeBlock, address, requests, licenses }: {
  address?: Address;
  requests: RequestReadState;
  licenses: LicenseReadState;
  asset: AssetList["assets"][number];
  onRequest: (id: bigint) => void;
  writeBlock?: WriteBlock;
}) {
  const blocked = Boolean(writeBlock);
  const feedback = operationFeedback(writeBlock, address, { type: "requestLicense", assetId: asset.id });
  const eligibility = requestEligibility(address, asset, requests, licenses);
  const createdAt = new Date(Number(asset.createdAt) * 1000).toISOString();
  return (
    <article className="asset-card">
      <h3>Data Asset #{asset.id.toString()}</h3>
      <p className="card-context">{asset.category} · Owned by <AccountAddress address={asset.owner} display="compact" /></p>
      {eligibility.message && <p className="subtle feedback">
        {eligibility.target ? <a href={eligibility.target}>{eligibility.message}</a> : eligibility.message}
      </p>}
      {eligibility.allowed && feedback && <p className="subtle feedback"><a href={feedback.target}>{feedback.message}</a></p>}
      {eligibility.allowed && <button
        id={`request-asset-${asset.id}`} type="button" className="button-secondary request-actions" aria-controls="request-license"
        aria-label={`Request License for Data Asset #${asset.id}`} disabled={blocked} onClick={() => onRequest(asset.id)}
      >
        Request License
      </button>}
      <details className="card-details">
        <summary>Details</summary>
        <dl className="asset-details">
          <div>
            <dt>Owner address</dt>
            <dd><CopyValue label="Owner address" value={asset.owner} displayValue={<AccountAddress address={asset.owner} display="full" />} /></dd>
          </div>
          <div>
            <dt>Data hash</dt>
            <dd><CopyValue label="Data hash" value={asset.dataHash} /></dd>
          </div>
          <div>
            <dt>Created at</dt>
            <dd><time dateTime={createdAt}>{createdAt.replace("T", " ").replace(".000Z", " UTC")}</time></dd>
          </div>
        </dl>
      </details>
    </article>
  );
}

export function AssetPanel({ read, onRefresh, onRequest, writeBlock, address, requests, licenses }: {
  address?: Address;
  requests: RequestReadState;
  licenses: LicenseReadState;
  read: AssetReadState;
  onRefresh: () => void;
  onRequest: (id: bigint) => void;
  writeBlock?: WriteBlock;
}) {
  const list = read.status === "ready" ? read.list : undefined;
  return (
    <section id="data-assets" tabIndex={-1} className="panel asset-panel" aria-labelledby="asset-title" aria-busy={read.status === "loading"}>
      <div className="asset-heading">
        <h2 id="asset-title">Registered Data Assets</h2>
        {list && (
          <dl className="counter">
            <dt>Next data asset ID</dt>
            <dd>{list.nextDataAssetId.toString()}</dd>
          </dl>
        )}
        {list && <button type="button" className="button-secondary" onClick={onRefresh}>Refresh assets</button>}
      </div>
      {read.status === "loading" && <p className="subtle" role="status">Reading from Sepolia…</p>}
      {read.status === "error" && (
        <>
          <p className="error" role="alert">Could not read the DataLicensing contract on Sepolia.</p>
          <button type="button" className="button-secondary" onClick={onRefresh}>Retry read</button>
        </>
      )}
      {list?.assets.length === 0 && <p className="subtle">No data assets have been registered yet.</p>}
      {list?.assets.map((asset) => (
        <AssetCard key={asset.id.toString()} asset={asset} onRequest={onRequest} writeBlock={writeBlock} address={address} requests={requests} licenses={licenses} />
      ))}
    </section>
  );
}
