import { isAddressEqual } from "viem";
import type { Address } from "viem";
import { requestStatus } from "./blockchain/config";
import type { RequestReadState } from "./LicenseRequestsPanel";

export function requestEligibility(
  address: Address | undefined,
  asset: { id: bigint; owner: Address },
  read: RequestReadState,
) {
  if (!address) return { allowed: false, message: "Connect MetaMask to request a license." };
  if (isAddressEqual(address, asset.owner)) return { allowed: false, message: "You own this asset." };
  if (read.status === "loading") return { allowed: false, message: "Loading license requests before you can request a license." };
  if (read.status === "error") return { allowed: false, message: "License requests are unavailable. Retry the request read before submitting." };

  const related = read.requests.filter((request) =>
    request.dataAssetId === asset.id && isAddressEqual(request.requester, address));
  if (related.some(({ status }) => status === requestStatus.pending)) {
    return { allowed: false, message: "License request pending." };
  }
  return {
    allowed: true,
    message: related.some(({ status }) => status === requestStatus.approved)
      ? "Previous request has been approved."
      : undefined,
  };
}
