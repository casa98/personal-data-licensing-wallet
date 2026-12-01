import { isAddressEqual } from "viem";
import type { Address, EIP1193Provider } from "viem";
import { operationFeedback } from "./writeAvailability";
import type { WriteBlock } from "./writeAvailability";
import { AccountAddress } from "./AccountAddress";
import { licensePurposes, requestStatus, requestStatusLabels, secondsPerDay, sepolia } from "./blockchain/config";
import type { RequestReadState, readLicenseRequests } from "./blockchain/contractReads";
import { submitLicenseReview } from "./blockchain/contractWrites";
import type { RunTransaction } from "./hooks/useContractTransaction";

type LicenseRequests = Awaited<ReturnType<typeof readLicenseRequests>>;

function formatDuration(seconds: bigint) {
  if (seconds % secondsPerDay !== 0n) return `${seconds} seconds`;
  const days = seconds / secondsPerDay;
  return `${days} ${days === 1n ? "day" : "days"}`;
}

export function LicenseRequestsPanel({ read, assets, assetReadStatus, provider, address, chainId, writeBlock, run, onRefresh, onApprovalConfirmed }: {
  read: RequestReadState;
  assetReadStatus: "loading" | "error" | "ready";
  assets: { id: bigint; owner: Address; category: string }[];
  provider?: EIP1193Provider;
  address?: Address;
  chainId?: number;
  writeBlock?: WriteBlock;
  run: RunTransaction;
  onRefresh: () => void;
  onApprovalConfirmed: () => void;
}) {
  function renderRequest(request: LicenseRequests[number], incoming: boolean) {
    const asset = assets.find(({ id }) => id === request.dataAssetId);
    const status = requestStatusLabels[request.status] ?? "Unknown";
    const createdAt = new Date(Number(request.createdAt) * 1000).toISOString();
    const ownsAsset = Boolean(asset && address && isAddressEqual(address, asset.owner));
    const reviewEligible = ownsAsset && request.status === requestStatus.pending;
    const feedback = operationFeedback(writeBlock, address,
      { type: "approveRequest", requestId: request.id },
      { type: "rejectRequest", requestId: request.id });
    const temporaryBlock = feedback ?? (!provider || !address
      ? { message: "Connect MetaMask to review this request.", target: "#wallet-panel" }
      : chainId !== sepolia.id
        ? { message: "Switch MetaMask to Sepolia to review this request.", target: "#wallet-panel" } : undefined);
    const canReview = reviewEligible && !temporaryBlock;
    const reviewExplanation = request.status !== requestStatus.pending ? undefined
      : !asset ? "Refresh assets to check ownership before reviewing."
      : !ownsAsset ? "Only the associated asset owner can approve or reject this request."
      : temporaryBlock ? undefined : "Approval creates a license awaiting acceptance.";

    function review(approve: boolean) {
      if (!canReview || !provider || !address) return;
      void run({
        identifier: { type: approve ? "approveRequest" : "rejectRequest", requestId: request.id },
        account: address,
        operation: `${approve ? "Approving" : "Rejecting"} Request #${request.id}`,
        successMessage: approve ? "Request approval confirmed." : "Request rejection confirmed.",
        submit: (onWalletConfirmation) => submitLicenseReview({
          provider, account: address, requestId: request.id, approve, onWalletConfirmation,
        }),
        onConfirmed: approve ? onApprovalConfirmed : onRefresh,
      });
    }

    return (
      <article className="asset-card" key={request.id.toString()}>
        <div className="request-heading">
          <h3>Request #{request.id.toString()}</h3>
          <span className={request.status === requestStatus.pending ? "badge badge-warning" : request.status === requestStatus.approved ? "badge" : request.status === requestStatus.rejected ? "badge badge-rejected" : "badge badge-neutral"}>
            {status}
          </span>
        </div>
        <p className="card-context">Data Asset #{request.dataAssetId.toString()}{asset && ` · ${asset.category}`}</p>
        <dl className="card-facts">
          <div><dt>Purpose</dt><dd>{licensePurposes[request.purpose] ?? "Unknown"}</dd></div>
          <div><dt>Requested duration</dt><dd>{formatDuration(request.requestedDuration)}</dd></div>
          {incoming
            ? <div><dt>Requester</dt><dd><AccountAddress address={request.requester} display="compact" /></dd></div>
            : <div><dt>Asset owner</dt><dd>{asset ? <AccountAddress address={asset.owner} display="compact" /> : "Unavailable"}</dd></div>}
        </dl>
        {!reviewEligible && reviewExplanation && <p className="subtle feedback">{reviewExplanation}</p>}
        {reviewEligible && temporaryBlock && <p className="subtle feedback"><a href={temporaryBlock.target}>{temporaryBlock.message}</a></p>}
        {reviewEligible && (
          <div className="wallet-actions request-actions">
            <button type="button" aria-label={`Approve Request #${request.id}`} disabled={!canReview} onClick={() => review(true)}>Approve</button>
            <button type="button" className="button-secondary" aria-label={`Reject Request #${request.id}`} disabled={!canReview} onClick={() => review(false)}>Reject</button>
          </div>
        )}
        <details className="card-details">
          <summary>Details</summary>
          <dl className="asset-details">
            {asset && <div><dt>Asset owner address</dt><dd><AccountAddress address={asset.owner} display="full" /></dd></div>}
            <div><dt>Requester address</dt><dd><AccountAddress address={request.requester} display="full" /></dd></div>
            <div><dt>Created at</dt><dd><time dateTime={createdAt}>{createdAt.replace("T", " ").replace(".000Z", " UTC")}</time></dd></div>
          </dl>
          {reviewEligible && reviewExplanation && <p className="subtle feedback">{reviewExplanation}</p>}
        </details>
      </article>
    );
  }

  const incoming = read.status === "ready" && address && assetReadStatus === "ready"
    ? read.requests.filter((request) => assets.some((asset) =>
      asset.id === request.dataAssetId && isAddressEqual(address, asset.owner)))
    : [];
  const outgoing = read.status === "ready" && address
    ? read.requests.filter((request) => isAddressEqual(address, request.requester))
    : [];

  return (
    <section id="license-requests" tabIndex={-1} className="panel asset-panel request-panel" aria-labelledby="license-requests-title" aria-busy={read.status === "loading"}>
      <div className="asset-heading">
        <h2 id="license-requests-title">My License Requests</h2>
        {address && read.status === "ready" && (
          <button type="button" className="button-secondary" onClick={onRefresh}>Refresh requests</button>
        )}
      </div>
      {!address && <p className="subtle">Connect MetaMask to see your license requests.</p>}
      {address && read.status === "loading" && <p className="subtle" role="status">Reading license requests from Sepolia…</p>}
      {address && read.status === "error" && (
        <>
          <p className="error" role="alert">Could not read license requests on Sepolia.</p>
          <button type="button" className="button-secondary" onClick={onRefresh}>Retry requests</button>
        </>
      )}

      {address && read.status === "ready" && (
        <>
          {assetReadStatus === "ready" && incoming.length === 0 && outgoing.length === 0 && <p className="subtle">No license requests associated with this account.</p>}
          {(assetReadStatus !== "ready" || incoming.length > 0) && <section className="request-group" aria-labelledby="incoming-requests-title">
            <h3 id="incoming-requests-title">Incoming requests</h3>
            {assetReadStatus === "loading" ? <p className="subtle">Loading assets to determine incoming requests…</p>
              : assetReadStatus === "error" ? <p className="subtle">Assets are unavailable. <a href="#data-assets">Retry the asset read</a> to determine incoming requests.</p>
              : incoming.map((request) => renderRequest(request, true))}
          </section>}
          {outgoing.length > 0 && <section className="request-group" aria-labelledby="outgoing-requests-title">
            <h3 id="outgoing-requests-title">Outgoing requests</h3>
            {outgoing.map((request) => renderRequest(request, false))}
          </section>}
        </>
      )}
    </section>
  );
}
