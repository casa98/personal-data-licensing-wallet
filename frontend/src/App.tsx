import type { Address } from "viem";
import { requestEligibility } from "./requestEligibility";
import { useEffect, useState } from "react";
import { mainnet } from "viem/chains";
import { dataLicensingAddress, explorerAddressUrl, sepolia } from "./blockchain/config";
import { readAssets, readLicenseRequests } from "./blockchain/contractReads";
import { LicenseRequestsPanel } from "./LicenseRequestsPanel";
import type { RequestReadState } from "./LicenseRequestsPanel";
import { RequestLicenseForm } from "./RequestLicenseForm";
import { TransactionFeedback } from "./TransactionFeedback";
import { useContractTransaction } from "./hooks/useContractTransaction";
import { useWallet } from "./hooks/useWallet";
import { AccountAddress } from "./AccountAddress";
import { RegisterAssetForm } from "./RegisterAssetForm";

type AssetList = Awaited<ReturnType<typeof readAssets>>;
type ReadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; list: AssetList };

function CopyValue({ label, value, displayValue = value }: {
  label: string;
  value: string;
  displayValue?: React.ReactNode;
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

function WalletPanel({ available, address, chainId, pending, error, connect, switchToSepolia }: ReturnType<typeof useWallet>) {
  const isSepolia = chainId === sepolia.id;
  const wrongNetwork = chainId !== undefined && !isSepolia;
  const network = chainId === mainnet.id ? "Ethereum Mainnet" : `Chain ${chainId}`;

  return (
    <section className="panel wallet-panel" aria-labelledby="wallet-title">
      <h2 id="wallet-title">MetaMask wallet</h2>
      <dl className="wallet-details">
        <div>
          <dt className="wallet-account-label">Connected account</dt>
          <dd>
            {address ? (
              <AccountAddress address={address} />
            ) : available ? "Disconnected" : "MetaMask unavailable"}
          </dd>
        </div>
        <div>
          <dt>Wallet network</dt>
          <dd>
            <span className={isSepolia ? "badge" : wrongNetwork ? "badge badge-warning" : "badge badge-neutral"}>
              {isSepolia ? sepolia.name : wrongNetwork ? `Wrong network · ${network}` : "Network unknown"}
            </span>
          </dd>
        </div>
      </dl>
      <div className="wallet-actions">
        {available && !address && (
          <button type="button" onClick={connect} disabled={Boolean(pending)}>
            {pending === "connect" ? "Waiting for MetaMask…" : "Connect MetaMask"}
          </button>
        )}
        {available && wrongNetwork && (
          <button type="button" className={address ? undefined : "button-secondary"} onClick={switchToSepolia} disabled={Boolean(pending)}>
            {pending === "switch" ? "Waiting for MetaMask…" : "Switch to Sepolia"}
          </button>
        )}
        {!available && <a href="https://metamask.io/download/">Install MetaMask</a>}
      </div>
      {error && <p className="error feedback" role="alert">{error}</p>}
    </section>
  );
}

function AssetCard({ asset, onRequest, blocked, address, requests }: {
  address?: Address;
  requests: RequestReadState;
  asset: AssetList["assets"][number];
  onRequest: (id: bigint) => void;
  blocked: boolean;
}) {
  const eligibility = requestEligibility(address, asset, requests);
  const createdAt = new Date(Number(asset.createdAt) * 1000).toISOString();
  return (
    <article className="asset-card">
      <h3>Data Asset #{asset.id.toString()}</h3>
      <dl className="asset-details">
        <div><dt>Category</dt><dd>{asset.category}</dd></div>
        <div>
          <dt>Owner</dt>
          <dd><CopyValue label="Owner address" value={asset.owner} displayValue={<AccountAddress address={asset.owner} />} /></dd>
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
      {eligibility.message && <p className="subtle feedback">{eligibility.message}</p>}
      {eligibility.allowed && <button
        type="button" className="button-secondary request-actions" aria-controls="request-license"
        aria-label={`Request License for Data Asset #${asset.id}`} disabled={blocked} onClick={() => onRequest(asset.id)}
      >
        Request License
      </button>}
    </article>
  );
}

function AssetPanel({ read, onRefresh, onRequest, blocked, address, requests }: {
  address?: Address;
  requests: RequestReadState;
  read: ReadState;
  onRefresh: () => void;
  onRequest: (id: bigint) => void;
  blocked: boolean;
}) {
  const list = read.status === "ready" ? read.list : undefined;
  return (
    <section className="panel asset-panel" aria-labelledby="asset-title" aria-busy={read.status === "loading"}>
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
        <AssetCard key={asset.id.toString()} asset={asset} onRequest={onRequest} blocked={blocked} address={address} requests={requests} />
      ))}
    </section>
  );
}

export default function App() {
  const wallet = useWallet();
  const { transaction, blocked, run, acknowledge } = useContractTransaction();
  const writeBlocked = blocked || Boolean(wallet.pending);
  const [read, setRead] = useState<ReadState>({ status: "loading" });
  const [refreshCount, setRefreshCount] = useState(0);
  const [requests, setRequests] = useState<RequestReadState>({ status: "loading" });
  const [requestRefreshCount, setRequestRefreshCount] = useState(0);
  const [selectedAssetId, setSelectedAssetId] = useState<bigint>();
  const assets = read.status === "ready" ? read.list.assets : [];
  const selectedAsset = assets.find(({ id }) => id === selectedAssetId);

  function refreshAssets() {
    setRead({ status: "loading" });
    setRefreshCount((count) => count + 1);
  }

  function refreshRequests() {
    setRequests({ status: "loading" });
    setRequestRefreshCount((count) => count + 1);
  }

  function selectAsset(id: bigint) {
    setSelectedAssetId(id);
    document.getElementById("request-license")?.focus();
  }

  function requestConfirmed() {
    setSelectedAssetId(undefined);
    refreshRequests();
  }

  useEffect(() => {
    let active = true;
    void readAssets().then(
      (list) => {
        if (active) setRead({ status: "ready", list });
      },
      () => {
        if (active) setRead({ status: "error" });
      },
    );
    return () => {
      active = false;
    };
  }, [refreshCount]);

  useEffect(() => {
    let active = true;
    void readLicenseRequests().then(
      (requests) => {
        if (active) setRequests({ status: "ready", requests });
      },
      () => {
        if (active) setRequests({ status: "error" });
      },
    );
    return () => {
      active = false;
    };
  }, [requestRefreshCount]);

  return (
    <main className="layout">
      <header className="page-header">
        <div className="contract-meta">
          <span className="badge">Sepolia testnet</span>
          <a href={`${explorerAddressUrl}${dataLicensingAddress}`} target="_blank" rel="noopener noreferrer">View contract on Etherscan ↗</a>
        </div>
        <h1>Personal Data Licensing Wallet</h1>
        <p className="subtle">Browse assets on Sepolia. Connect your wallet to see your incoming and outgoing license requests.</p>
      </header>
      <TransactionFeedback transaction={transaction} onAcknowledge={acknowledge} />
      <div className="panels">
        <div className="panel-column">
          <AssetPanel read={read} onRefresh={refreshAssets} blocked={writeBlocked} onRequest={selectAsset} address={wallet.address} requests={requests} />
          <LicenseRequestsPanel
            read={requests} assets={assets} assetReadStatus={read.status} provider={wallet.provider} address={wallet.address} chainId={wallet.chainId}
            blocked={writeBlocked} run={run} onRefresh={refreshRequests}
          />
        </div>
        <div className="panel-column">
          <WalletPanel {...wallet} />
          <RegisterAssetForm
            provider={wallet.provider}
            address={wallet.address}
            chainId={wallet.chainId}
            blocked={writeBlocked}
            run={run}
            onConfirmed={refreshAssets}
          />
          <RequestLicenseForm
            requests={requests} asset={selectedAsset} assetUnavailable={selectedAssetId !== undefined && !selectedAsset} provider={wallet.provider} address={wallet.address} chainId={wallet.chainId}
            blocked={writeBlocked} run={run} onConfirmed={requestConfirmed}
          />
        </div>
      </div>
    </main>
  );
}
