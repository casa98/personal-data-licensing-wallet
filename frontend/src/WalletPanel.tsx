import { mainnet } from "viem/chains";
import { sepolia } from "./blockchain/config";
import { AccountAddress } from "./AccountAddress";
import type { useWallet } from "./hooks/useWallet";

export function WalletPanel({ available, address, chainId, pending, error, connect, switchToSepolia }: ReturnType<typeof useWallet>) {
  const isSepolia = chainId === sepolia.id;
  const wrongNetwork = chainId !== undefined && !isSepolia;
  const network = chainId === mainnet.id ? "Ethereum Mainnet" : `Chain ${chainId}`;

  return (
    <section id="wallet-panel" tabIndex={-1} className="panel wallet-panel" aria-labelledby="wallet-title">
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
        {available && (wrongNetwork || (address && chainId === undefined)) && (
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
