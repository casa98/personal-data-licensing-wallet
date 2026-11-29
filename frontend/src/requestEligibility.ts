import { isAddressEqual } from "viem";
import type { Address } from "viem";
import { requestStatus } from "./blockchain/config";
import type { LicenseReadState, RequestReadState } from "./blockchain/contractReads";
import { licenseStatus } from "./licenseStatus";

type Eligibility = {
  allowed: boolean;
  message?: string;
  target?: "#wallet-panel" | "#license-requests" | "#licenses";
};

export function requestEligibility(
  address: Address | undefined,
  asset: { id: bigint; owner: Address },
  read: RequestReadState,
  licenses: LicenseReadState,
): Eligibility {
  if (!address) return { allowed: false, message: "Connect MetaMask to request a license.", target: "#wallet-panel" };
  if (isAddressEqual(address, asset.owner)) return { allowed: false, message: "You own this asset." };
  if (read.status === "loading") return { allowed: false, message: "Loading license requests before you can request a license." };
  if (read.status === "error") return { allowed: false, message: "License requests are unavailable. Retry the request read before submitting.", target: "#license-requests" };
  if (read.requests.some((request) => request.dataAssetId === asset.id &&
    isAddressEqual(request.requester, address) && request.status === requestStatus.pending)) {
    return { allowed: false, message: "License request pending.", target: "#license-requests" };
  }
  if (licenses.status === "loading") return { allowed: false, message: "Loading licenses before you can request a license." };
  if (licenses.status === "error") return { allowed: false, message: "Licenses are unavailable. Retry the license read before submitting.", target: "#licenses" };

  const statuses = licenses.licenses
    .filter((license) => license.dataAssetId === asset.id && isAddressEqual(license.recipient, address))
    .map((license) => licenseStatus(license, licenses.timestamp));
  if (statuses.includes("Active")) {
    return { allowed: false, message: "You already have an active license for this asset.", target: "#licenses" };
  }
  if (statuses.includes("Awaiting acceptance")) {
    return { allowed: false, message: "A license awaits your acceptance.", target: "#licenses" };
  }
  if (statuses.length === 0) return { allowed: true };
  const message = statuses.every((status) => status === "Expired")
    ? "Your previous licenses have expired. You can request another license."
    : statuses.every((status) => status === "Revoked")
      ? "Your previous licenses have been revoked. You can request another license."
      : "No active or awaiting licenses remain. You can request another license.";
  return { allowed: true, message, target: "#licenses" };
}
