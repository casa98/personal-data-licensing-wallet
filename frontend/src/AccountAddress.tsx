import type { Address } from "viem";
import { demoAccountLabels, explorerAddressUrl } from "./blockchain/config";

export function AccountAddress({ address }: { address: Address }) {
  const label = demoAccountLabels[address.toLowerCase()];
  return (
    <span className="account-address">
      {label && <span>{label}</span>}
      <a href={`${explorerAddressUrl}${address}`} title={address} target="_blank" rel="noopener noreferrer">
        <code>{address.slice(0, 6)}…{address.slice(-4)}</code>
      </a>
    </span>
  );
}
