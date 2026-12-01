import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { AssetPanel } from "./AssetPanel";
import { AuditHistoryPanel } from "./AuditHistoryPanel";
import { WalletPanel } from "./WalletPanel";
import { LicensesPanel } from "./LicensesPanel";
import { LicenseRequestsPanel } from "./LicenseRequestsPanel";
import { RequestLicenseForm } from "./RequestLicenseForm";
import { RegisterAssetForm } from "./RegisterAssetForm";
import { TransactionFeedback } from "./TransactionFeedback";
import { dataLicensingAddress, explorerAddressUrl, sepolia } from "./blockchain/config";
import { readAssets, readLicenseRequests, readLicenses } from "./blockchain/contractReads";
import type { AssetReadState, LicenseReadState, RequestReadState } from "./blockchain/contractReads";
import { useContractTransaction } from "./hooks/useContractTransaction";
import type { RunTransaction } from "./hooks/useContractTransaction";
import { useDatasetAccess } from "./hooks/useDatasetAccess";
import { useWallet } from "./hooks/useWallet";
import { writeAvailability } from "./writeAvailability";
import type { WriteBlock } from "./writeAvailability";

const tabs = [
  { id: "wallet", label: "Licensing Wallet" },
  { id: "audit", label: "Audit History" },
] as const;
type TabId = typeof tabs[number]["id"];

export default function App() {
  const wallet = useWallet();
  const { transaction, blocked, run: runTransaction, acknowledge } = useContractTransaction();
  const datasetAccess = useDatasetAccess();
  const walletOperation = useRef(false);
  const writeBlock: WriteBlock | undefined = writeAvailability(wallet.pending, transaction, blocked) ??
    (datasetAccess.busy ? { message: "Dataset access is in progress.", target: "#licenses" } : undefined);
  const [selectedTab, setSelectedTab] = useState<TabId>("wallet");
  const [focusedTab, setFocusedTab] = useState<TabId>();
  const [auditMounted, setAuditMounted] = useState(false);
  const [read, setRead] = useState<AssetReadState>({ status: "loading" });
  const [refreshCount, setRefreshCount] = useState(0);
  const [requests, setRequests] = useState<RequestReadState>({ status: "loading" });
  const [requestRefreshCount, setRequestRefreshCount] = useState(0);
  const [licenses, setLicenses] = useState<LicenseReadState>({ status: "loading" });
  const [licenseRefreshCount, setLicenseRefreshCount] = useState(0);
  const [selectedAssetId, setSelectedAssetId] = useState<bigint>();
  const assets = read.status === "ready" ? read.list.assets : [];
  const selectedAsset = assets.find(({ id }) => id === selectedAssetId);

  async function withWalletOperation(action: () => Promise<void>) {
    if (walletOperation.current) return;
    walletOperation.current = true;
    try {
      await action();
    } finally {
      walletOperation.current = false;
    }
  }

  const run: RunTransaction = (operation) => withWalletOperation(() => runTransaction(operation));

  function accessDataset(licenseId: bigint) {
    const { provider, address, chainId } = wallet;
    if (!provider || !address || chainId !== sepolia.id || writeBlock) return;
    void withWalletOperation(() => datasetAccess.run(licenseId, address, provider));
  }

  function activateTab(tab: TabId) {
    setSelectedTab(tab);
    if (tab === "audit") setAuditMounted(true);
  }

  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>, tab: TabId) {
    let target: TabId;
    switch (event.key) {
      case "Enter":
      case " ":
        event.preventDefault();
        activateTab(tab);
        return;
      case "ArrowLeft":
      case "ArrowRight":
        target = tab === "wallet" ? "audit" : "wallet";
        break;
      case "Home":
        target = "wallet";
        break;
      case "End":
        target = "audit";
        break;
      default:
        return;
    }
    event.preventDefault();
    document.getElementById(`${target}-tab`)?.focus({ preventScroll: true });
  }

  function refreshAssets() {
    setRead({ status: "loading" });
    setRefreshCount((count) => count + 1);
  }

  function refreshRequests() {
    setRequests({ status: "loading" });
    setRequestRefreshCount((count) => count + 1);
  }

  function refreshLicenses() {
    setLicenses({ status: "loading" });
    setLicenseRefreshCount((count) => count + 1);
  }

  function approvalConfirmed() {
    refreshRequests();
    refreshLicenses();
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

  useEffect(() => {
    let active = true;
    void readLicenses().then(
      (snapshot) => {
        if (active) setLicenses({ status: "ready", ...snapshot });
      },
      () => {
        if (active) setLicenses({ status: "error" });
      },
    );
    return () => { active = false; };
  }, [licenseRefreshCount]);

  return (
    <main className="layout">
      <header className="page-header">
        <div className="contract-meta">
          <span className="badge">Sepolia testnet</span>
          <a href={`${explorerAddressUrl}${dataLicensingAddress}`} target="_blank" rel="noopener noreferrer">View contract on Etherscan ↗</a>
        </div>
        <h1>Personal Data Licensing Wallet</h1>
        <p className="subtle">Browse assets on Sepolia. Connect your wallet to see your requests and licenses.</p>
      </header>
      <div className="app-tabs" role="tablist" aria-label="Wallet sections" onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocusedTab(undefined);
      }}>
        {tabs.map(({ id, label }) => (
          <button
            key={id} id={`${id}-tab`} type="button" role="tab" aria-controls={`${id}-tabpanel`}
            aria-selected={selectedTab === id} tabIndex={(focusedTab ?? selectedTab) === id ? 0 : -1}
            className={selectedTab === id ? undefined : "button-secondary"}
            onFocus={() => setFocusedTab(id)} onKeyDown={(event) => handleTabKey(event, id)}
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true });
              activateTab(id);
            }}
          >{label}</button>
        ))}
      </div>
      <TransactionFeedback transaction={transaction} onAcknowledge={acknowledge} />
      <div id="wallet-tabpanel" className="panels tab-panel" role="tabpanel" aria-labelledby="wallet-tab"
        hidden={selectedTab !== "wallet"} tabIndex={0}>
        <div className="panel-column">
          <AssetPanel
            read={read} requests={requests} licenses={licenses}
            address={wallet.address} writeBlock={writeBlock}
            onRefresh={refreshAssets} onRequest={selectAsset}
          />
          <LicenseRequestsPanel
            read={requests} assets={assets} assetReadStatus={read.status}
            provider={wallet.provider} address={wallet.address} chainId={wallet.chainId}
            writeBlock={writeBlock} run={run}
            onRefresh={refreshRequests} onApprovalConfirmed={approvalConfirmed}
          />
          <LicensesPanel
            read={licenses} assets={assets} assetReadStatus={read.status}
            provider={wallet.provider} address={wallet.address} chainId={wallet.chainId}
            writeBlock={writeBlock} run={run} onRefresh={refreshLicenses}
            datasetAccess={datasetAccess.progress} onAccessDataset={accessDataset}
          />
        </div>
        <div className="panel-column">
          <WalletPanel {...wallet} transactionBusy={blocked && transaction.status !== "unconfirmed"}
            datasetAccessBusy={datasetAccess.busy}
            connect={() => withWalletOperation(wallet.connect)}
            switchToSepolia={() => withWalletOperation(wallet.switchToSepolia)}
          />
          <RegisterAssetForm
            provider={wallet.provider}
            address={wallet.address}
            chainId={wallet.chainId}
            writeBlock={writeBlock}
            run={run}
            onConfirmed={refreshAssets}
          />
          <RequestLicenseForm
            licenses={licenses} requests={requests} asset={selectedAsset}
            assetUnavailable={selectedAssetId !== undefined && !selectedAsset}
            provider={wallet.provider} address={wallet.address} chainId={wallet.chainId}
            writeBlock={writeBlock} run={run} onConfirmed={requestConfirmed}
          />
        </div>
      </div>
      <div id="audit-tabpanel" className="tab-panel" role="tabpanel" aria-labelledby="audit-tab"
        hidden={selectedTab !== "audit"} tabIndex={0}>
        {auditMounted && <AuditHistoryPanel />}
      </div>
    </main>
  );
}
