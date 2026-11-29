import { AccountAddress } from "./AccountAddress";
import { isAddressEqual } from "viem";
import type { Address, EIP1193Provider } from "viem";
import { licensePurposes, requestStatus, requestStatusLabels, secondsPerDay, sepolia } from "./blockchain/config";
import type { readLicenseRequests } from "./blockchain/contractReads";
import { submitLicenseReview } from "./blockchain/contractWrites";
import type { RunTransaction } from "./hooks/useContractTransaction";

type LicenseRequests = Awaited<ReturnType<typeof readLicenseRequests>>;
export type RequestReadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; requests: LicenseRequests };


function formatDuration(seconds: bigint) {
  if (seconds % secondsPerDay !== 0n) return `${seconds} seconds`;
  const days = seconds / secondsPerDay;
  return `${days} ${days === 1n ? "day" : "days"}`;
}

export function LicenseRequestsPanel({ read, assets, assetReadStatus, provider, address, chainId, blocked, run, onRefresh }: {
  read: RequestReadState;
  assetReadStatus: "loading" | "error" | "ready";
  assets: { id: bigint; owner: Address; category: string }[];
  provider?: EIP1193Provider;
  address?: Address;
  chainId?: number;
  blocked: boolean;
  run: RunTransaction;
  onRefresh: () => void;
}) {
  function renderRequest(request: LicenseRequests[number]) {
    const asset = assets.find(({ id }) => id === request.dataAssetId);
    const status = requestStatusLabels[request.status] ?? "Unknown";
    const createdAt = new Date(Number(request.createdAt) * 1000).toISOString();
    const canReview = request.status === requestStatus.pending && asset && address && provider &&
      chainId === sepolia.id && !blocked && isAddressEqual(address, asset.owner);

    const reviewExplanation = request.status !== requestStatus.pending ? undefined
      : !asset ? "Refresh assets to check ownership before reviewing."
      : !provider || !address ? "Connect the asset owner’s wallet to review this request."
      : !isAddressEqual(address, asset.owner) ? "Only the associated asset owner can approve or reject this request."
      : chainId !== sepolia.id ? "Switch to Sepolia to review this request."
      : blocked ? "Review is temporarily unavailable. Check the transaction feedback above."
      : "Approval creates a license awaiting acceptance.";

    function review(approve: boolean) {
      if (!canReview || !provider || !address) return;
      void run({
        account: address,
        operation: `${approve ? "Approving" : "Rejecting"} Request #${request.id}`,
        successMessage: approve ? "Request approval confirmed." : "Request rejection confirmed.",
        submit: (onWalletConfirmation) => submitLicenseReview({
          provider, account: address, requestId: request.id, approve, onWalletConfirmation,
        }),
        onConfirmed: onRefresh,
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
        <dl className="asset-details request-details">
          <div className="request-detail-wide"><dt>Data asset</dt><dd>Data Asset #{request.dataAssetId.toString()}{asset && ` · ${asset.category}`}</dd></div>
          {asset && <div><dt>Asset owner</dt><dd><AccountAddress address={asset.owner} /></dd></div>}
          <div className={asset ? undefined : "request-detail-wide"}>
            <dt>Requester</dt>
            <dd><AccountAddress address={request.requester} /></dd>
          </div>
          <div><dt>Purpose</dt><dd>{licensePurposes[request.purpose] ?? "Unknown"}</dd></div>
          <div><dt>Requested duration</dt><dd>{formatDuration(request.requestedDuration)}</dd></div>
          <div className="request-detail-wide">
            <dt>Created at</dt>
            <dd><time dateTime={createdAt}>{createdAt.replace("T", " ").replace(".000Z", " UTC")}</time></dd>
          </div>
        </dl>
        {reviewExplanation && <p className="subtle feedback">{reviewExplanation}</p>}
        {blocked && request.status === requestStatus.pending && <p className="feedback"><a href="#transaction-feedback">View transaction feedback</a></p>}
        {canReview && (
          <div className="wallet-actions request-actions">
            <button type="button" aria-label={`Approve Request #${request.id}`} onClick={() => review(true)}>Approve</button>
            <button type="button" className="button-secondary" aria-label={`Reject Request #${request.id}`} onClick={() => review(false)}>Reject</button>
          </div>
        )}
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
    <section className="panel asset-panel request-panel" aria-labelledby="license-requests-title" aria-busy={read.status === "loading"}>
      <div className="asset-heading">
        <h2 id="license-requests-title">My License Requests</h2>
        {read.status === "ready" && (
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
          {(assetReadStatus !== "ready" || incoming.length > 0) && <section className="request-group" aria-labelledby="incoming-requests-title">
            <h3 id="incoming-requests-title">Incoming requests</h3>
            {assetReadStatus === "loading" ? <p className="subtle">Loading assets to determine incoming requests…</p>
              : assetReadStatus === "error" ? <p className="subtle">Assets are unavailable. Retry the asset read to determine incoming requests.</p>
              : incoming.map(renderRequest)}
          </section>}
          {outgoing.length > 0 && <section className="request-group" aria-labelledby="outgoing-requests-title">
            <h3 id="outgoing-requests-title">Outgoing requests</h3>
            {outgoing.map(renderRequest)}
          </section>}
        </>
      )}
    </section>
  );
}
