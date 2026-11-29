import { useEffect, useState } from "react";
import { mainnet } from "viem/chains";
import { dataLicensingAddress, demoAccountLabels, explorerAddressUrl, sepolia } from "./blockchain/config";
import { readAssets } from "./blockchain/contractReads";
import { useWallet } from "./hooks/useWallet";
import { RegisterAssetForm } from "./RegisterAssetForm";

type AssetList = Awaited<ReturnType<typeof readAssets>>;
type ReadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; list: AssetList };

function shortenAddress(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function CopyValue({ label, value, displayValue = value }: {
  label: string;
  value: string;
  displayValue?: string;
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
        <code title={value}>{copyStatus === "failed" ? value : displayValue}</code>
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
  const demoLabel = address ? demoAccountLabels[address.toLowerCase()] : undefined;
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
              <>
                {demoLabel && <div>{demoLabel}</div>}
                <a href={`${explorerAddressUrl}${address}`} title={address}>
                  <code>{shortenAddress(address)}</code>
                </a>
              </>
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

function AssetCard({ asset }: { asset: AssetList["assets"][number] }) {
  const createdAt = new Date(Number(asset.createdAt) * 1000).toISOString();
  return (
    <article className="asset-card">
      <h3>Data Asset #{asset.id.toString()}</h3>
      <dl className="asset-details">
        <div><dt>Category</dt><dd>{asset.category}</dd></div>
        <div>
          <dt>Owner</dt>
          <dd><CopyValue label="Owner address" value={asset.owner} displayValue={shortenAddress(asset.owner)} /></dd>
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
    </article>
  );
}

function AssetPanel({ read, onRefresh }: { read: ReadState; onRefresh: () => void }) {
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
      {list?.assets.map((asset) => <AssetCard key={asset.id.toString()} asset={asset} />)}
    </section>
  );
}

export default function App() {
  const wallet = useWallet();
  const [read, setRead] = useState<ReadState>({ status: "loading" });
  const [refreshCount, setRefreshCount] = useState(0);

  function refreshAssets() {
    setRead({ status: "loading" });
    setRefreshCount((count) => count + 1);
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

  return (
    <main className="layout">
      <header className="page-header">
        <div className="contract-meta">
          <span className="badge">Sepolia testnet</span>
          <a href={`${explorerAddressUrl}${dataLicensingAddress}`}>View contract on Etherscan ↗</a>
        </div>
        <h1>Personal Data Licensing Wallet</h1>
        <p className="subtle">Browse registered assets on Sepolia without connecting a wallet.</p>
      </header>
      <div className="panels">
        <AssetPanel read={read} onRefresh={refreshAssets} />
        <div className="wallet-column">
          <WalletPanel {...wallet} />
          <RegisterAssetForm
            provider={wallet.provider}
            address={wallet.address}
            chainId={wallet.chainId}
            onConfirmed={refreshAssets}
          />
        </div>
      </div>
    </main>
  );
}
