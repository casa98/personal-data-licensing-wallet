import {
  BaseError,
  ChainMismatchError,
  ContractFunctionRevertedError,
  InsufficientFundsError,
  createWalletClient,
  custom,
  isAddressEqual,
} from "viem";
import type { Address, EIP1193Provider, Hash } from "viem";
import { simulateContract, waitForTransactionReceipt } from "viem/actions";
import { dataLicensingAbi } from "./abi";
import { dataLicensingAddress, sepolia } from "./config";
import { publicClient } from "./publicClient";

function registrationError(error: unknown, fallback: string) {
  const isRejection = (cause: unknown) =>
    typeof cause === "object" && cause !== null && "code" in cause && cause.code === 4001;
  if (isRejection(error) || (error instanceof BaseError && error.walk(isRejection))) {
    return new Error("Transaction declined in MetaMask.", { cause: error });
  }
  if (error instanceof BaseError) {
    if (error.walk((cause) => cause instanceof ChainMismatchError)) {
      return new Error("The MetaMask network changed. Switch to Sepolia and try again.", { cause: error });
    }
    const revert = error.walk((cause) => cause instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError && revert.reason) {
      return new Error(`Contract reverted: ${revert.reason}`, { cause: error });
    }
    if (error.walk((cause) => cause instanceof InsufficientFundsError)) {
      return new Error("This account has insufficient Sepolia ETH to register an asset.", { cause: error });
    }
  }
  return new Error(fallback, { cause: error });
}

export async function submitAssetRegistration({
  provider, account, dataHash, category, onWalletConfirmation,
}: {
  provider: EIP1193Provider;
  account: Address;
  dataHash: Hash;
  category: string;
  onWalletConfirmation: () => void;
}) {
  const { request } = await simulateContract(publicClient, {
    abi: dataLicensingAbi,
    address: dataLicensingAddress,
    functionName: "registerDataAsset",
    args: [dataHash, category],
    account,
  }).catch((error: unknown) => {
    throw registrationError(error, "Could not simulate registration on Sepolia. Please try again.");
  });

  const [[selectedAccount], chainId] = await Promise.all([
    provider.request({ method: "eth_accounts" }),
    provider.request({ method: "eth_chainId" }),
  ]).catch((error: unknown) => {
    throw new Error("Could not verify the account and network in MetaMask. Please try again.", { cause: error });
  });
  if (!selectedAccount || !isAddressEqual(selectedAccount, account) || Number(chainId) !== sepolia.id) {
    throw new Error("The MetaMask account or network changed. Check the selected account and Sepolia, then try again.");
  }

  const walletClient = createWalletClient({ chain: sepolia, transport: custom(provider, { retryCount: 0 }) });
  onWalletConfirmation();
  return walletClient.writeContract({ ...request, account, chain: sepolia }).catch((error: unknown) => {
    throw registrationError(error, "MetaMask could not submit the registration. Check your wallet activity before retrying.");
  });
}

export async function confirmAssetRegistration(hash: Hash, onHashChanged: (hash: Hash) => void) {
  const replacement: { reason?: "cancelled" | "replaced" } = {};
  const receipt = await waitForTransactionReceipt(publicClient, {
    hash,
    onReplaced: ({ reason, transaction }) => {
      onHashChanged(transaction.hash);
      if (reason !== "repriced") replacement.reason = reason;
    },
  });

  return {
    status: receipt.status,
    transactionHash: receipt.transactionHash,
    replacementReason: replacement.reason,
  };
}
