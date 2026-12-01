import type { Address } from "viem";
import { demoAccountLabels, explorerAddressUrl } from "./blockchain/config";

export function AccountAddress({ address, display }: { address: Address; display?: "compact" | "full" }) {
  const label = demoAccountLabels[address.toLowerCase()];
  const shortened = `${address.slice(0, 6)}…${address.slice(-4)}`;
  if (display === "compact") return <span>{label ?? <code>{shortened}</code>}</span>;

  return (
    <span className="account-address">
      {label && <span>{label}</span>}
      <a href={`${explorerAddressUrl}${address}`} title={address} target="_blank" rel="noopener noreferrer">
        <code>{display === "full" ? address : shortened}</code>
      </a>
    </span>
  );
}
