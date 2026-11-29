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
import type { LicensePurpose } from "./config";
import { dataLicensingAddress, sepolia } from "./config";
import { publicClient } from "./publicClient";

function transactionError(error: unknown, fallback: string) {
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
      return new Error("This account has insufficient Sepolia ETH for the transaction.", { cause: error });
    }
  }
  return new Error(fallback, { cause: error });
}

type PreparedWrite = (client: ReturnType<typeof createSepoliaWalletClient>) => Promise<Hash>;

type WalletWrite = {
  provider: EIP1193Provider;
  account: Address;
  onWalletConfirmation: () => void;
};

const contract = { abi: dataLicensingAbi, address: dataLicensingAddress } as const;

function createSepoliaWalletClient(provider: EIP1193Provider) {
  return createWalletClient({ chain: sepolia, transport: custom(provider, { retryCount: 0 }) });
}

async function submitContractWrite(
  { provider, account, onWalletConfirmation }: WalletWrite,
  simulate: () => Promise<PreparedWrite>,
) {
  const preparedWrite = await simulate().catch((error: unknown) => {
    throw transactionError(error, "Could not simulate the transaction on Sepolia. Please try again.");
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

  const walletClient = createSepoliaWalletClient(provider);
  onWalletConfirmation();
  return preparedWrite(walletClient).catch((error: unknown) => {
    throw transactionError(error, "MetaMask could not submit the transaction. Check your wallet activity before retrying.");
  });
}

export function submitAssetRegistration({ dataHash, category, ...wallet }: WalletWrite & {
  dataHash: Hash;
  category: string;
}) {
  return submitContractWrite(wallet, async () => {
    const { request } = await simulateContract(publicClient, {
      ...contract, functionName: "registerDataAsset", args: [dataHash, category], account: wallet.account,
    });
    return (client) => client.writeContract({ ...request, account: wallet.account, chain: sepolia });
  });
}

export function submitLicenseRequest({ assetId, purpose, duration, ...wallet }: WalletWrite & {
  assetId: bigint;
  purpose: LicensePurpose;
  duration: bigint;
}) {
  return submitContractWrite(wallet, async () => {
    const { request } = await simulateContract(publicClient, {
      ...contract, functionName: "requestLicense", args: [assetId, purpose, duration], account: wallet.account,
    });
    return (client) => client.writeContract({ ...request, account: wallet.account, chain: sepolia });
  });
}

export function submitLicenseReview({ requestId, approve, ...wallet }: WalletWrite & {
  requestId: bigint;
  approve: boolean;
}) {
  return submitContractWrite(wallet, async () => {
    const { request } = await simulateContract(publicClient, {
      ...contract, functionName: "reviewLicenseRequest", args: [requestId, approve], account: wallet.account,
    });
    return (client) => client.writeContract({ ...request, account: wallet.account, chain: sepolia });
  });
}

export function submitLicenseAcceptance({ licenseId, ...wallet }: WalletWrite & { licenseId: bigint }) {
  return submitContractWrite(wallet, async () => {
    const { request } = await simulateContract(publicClient, {
      ...contract, functionName: "acceptLicense", args: [licenseId], account: wallet.account,
    });
    return (client) => client.writeContract({ ...request, account: wallet.account, chain: sepolia });
  });
}

export function submitLicenseRevocation({ licenseId, ...wallet }: WalletWrite & { licenseId: bigint }) {
  return submitContractWrite(wallet, async () => {
    const { request } = await simulateContract(publicClient, {
      ...contract, functionName: "revokeLicense", args: [licenseId], account: wallet.account,
    });
    return (client) => client.writeContract({ ...request, account: wallet.account, chain: sepolia });
  });
}

export async function confirmContractTransaction(hash: Hash, onHashChanged: (hash: Hash) => void) {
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
