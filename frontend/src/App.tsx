import { useEffect, useState } from "react";
import { AssetPanel } from "./AssetPanel";
import { WalletPanel } from "./WalletPanel";
import { LicensesPanel } from "./LicensesPanel";
import { LicenseRequestsPanel } from "./LicenseRequestsPanel";
import { RequestLicenseForm } from "./RequestLicenseForm";
import { RegisterAssetForm } from "./RegisterAssetForm";
import { TransactionFeedback } from "./TransactionFeedback";
import { dataLicensingAddress, explorerAddressUrl } from "./blockchain/config";
import { readAssets, readLicenseRequests, readLicenses } from "./blockchain/contractReads";
import type { AssetReadState, LicenseReadState, RequestReadState } from "./blockchain/contractReads";
import { useContractTransaction } from "./hooks/useContractTransaction";
import { useWallet } from "./hooks/useWallet";
import { writeAvailability } from "./writeAvailability";

export default function App() {
  const wallet = useWallet();
  const { transaction, blocked, run, acknowledge } = useContractTransaction();
  const writeBlock = writeAvailability(wallet.pending, transaction, blocked);
  const [read, setRead] = useState<AssetReadState>({ status: "loading" });
  const [refreshCount, setRefreshCount] = useState(0);
  const [requests, setRequests] = useState<RequestReadState>({ status: "loading" });
  const [requestRefreshCount, setRequestRefreshCount] = useState(0);
  const [licenses, setLicenses] = useState<LicenseReadState>({ status: "loading" });
  const [licenseRefreshCount, setLicenseRefreshCount] = useState(0);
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
      <TransactionFeedback transaction={transaction} onAcknowledge={acknowledge} />
      <div className="panels">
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
          />
        </div>
        <div className="panel-column">
          <WalletPanel {...wallet} />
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
    </main>
  );
}
