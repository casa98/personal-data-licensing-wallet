import { createWalletClient, custom } from "viem";
import type { EIP1193Provider } from "viem";
import { sepolia } from "./config";

export function createSepoliaWalletClient(provider: EIP1193Provider) {
  return createWalletClient({ chain: sepolia, transport: custom(provider, { retryCount: 0 }) });
}
