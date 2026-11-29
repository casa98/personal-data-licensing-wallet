import { numberToHex } from "viem";
import { sepolia } from "viem/chains";

export { sepolia };
export const sepoliaChainId = numberToHex(sepolia.id);
export const dataLicensingAddress = "0x00776a5A8F03549808Cc6090Bb95278AB47491e3";
export const dataLicensingDeploymentBlock = 12_171_248n;
export const explorerAddressUrl = `${sepolia.blockExplorers.default.url}/address/`;
export const explorerTransactionUrl = `${sepolia.blockExplorers.default.url}/tx/`;

export const licensePurposes = ["Research", "Educational", "Commercial"] as const;
export type LicensePurpose = 0 | 1 | 2;
export const requestStatus = { pending: 0, approved: 1, rejected: 2 } as const;
export const requestStatusLabels = ["PENDING", "APPROVED", "REJECTED"] as const;
export const secondsPerDay = 86_400n;

export const demoAccountLabels: Partial<Record<string, string>> = {
  "0xad5b0d21d65b8a5148b5d182ac6638bba9dcb89c": "Owner",
  "0xc52fea26e19f98b087ecfcb057d0f7eff33bde71": "Consumer 1",
  "0x9c515538f6edc2cd15d0ff753c3b83296572707b": "Consumer 2",
};
