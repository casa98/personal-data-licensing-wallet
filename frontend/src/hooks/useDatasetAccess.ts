import { useEffect, useRef, useState } from "react";
import { isAddressEqual } from "viem";
import type { Address, EIP1193Provider } from "viem";
import { sepolia } from "../blockchain/config";
import { createSepoliaWalletClient } from "../blockchain/walletClient";
import { DatasetAccessError, downloadDataset, requestDataset, requestDatasetChallenge } from "../datasetAccess";

type AccessProgress = {
  licenseId: bigint;
  account: Address;
} & ({ status: "challenge" | "signature" | "dataset" | "downloaded" } | { status: "error"; message: string });

const walletChanged = new DatasetAccessError("The MetaMask account or network changed. Try again with the license recipient on Sepolia.");

function signatureError(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  if (code === 4001) return new DatasetAccessError("Dataset access signature declined in MetaMask.");
  if (code === -32002) return new DatasetAccessError("A request is already pending. Open MetaMask to respond.");
  return new DatasetAccessError("MetaMask could not sign the dataset access challenge. Try again.");
}

export function useDatasetAccess() {
  const [progress, setProgress] = useState<AccessProgress>();
  const active = useRef<AbortController>(undefined);
  useEffect(() => () => active.current?.abort(), []);

  async function run(licenseId: bigint, account: Address, provider: EIP1193Provider) {
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    const context = { licenseId, account };

    function invalidate() { controller.abort(walletChanged); }
    function onAccountsChanged([selected]: Address[]) {
      if (!selected || !isAddressEqual(selected, account)) invalidate();
    }
    function onChainChanged(chain: string) {
      if (Number(chain) !== sepolia.id) invalidate();
    }
    async function checkWallet() {
      signal.throwIfAborted();
      const [[selected], chain] = await Promise.all([
        provider.request({ method: "eth_accounts" }),
        provider.request({ method: "eth_chainId" }),
      ]).catch(() => {
        throw new DatasetAccessError("Could not check the account and network in MetaMask. Try again.");
      });
      if (window.ethereum !== provider || !selected || !isAddressEqual(selected, account) || Number(chain) !== sepolia.id) {
        throw walletChanged;
      }
    }

    setProgress({ ...context, status: "challenge" });

    try {
      provider.on("accountsChanged", onAccountsChanged);
      provider.on("chainChanged", onChainChanged);
      provider.on("disconnect", invalidate);
      const { challengeId, message } = await requestDatasetChallenge(licenseId, account, signal);
      await checkWallet();
      signal.throwIfAborted();
      setProgress({ ...context, status: "signature" });
      const signature = await createSepoliaWalletClient(provider).signMessage({ account, message })
        .catch((error: unknown) => { throw signatureError(error); });
      await checkWallet();
      signal.throwIfAborted();

      setProgress({ ...context, status: "dataset" });
      const dataset = await requestDataset(licenseId, challengeId, signature, signal);
      await checkWallet();
      signal.throwIfAborted();
      downloadDataset(dataset);
      setProgress({ ...context, status: "downloaded" });
    } catch (error) {
      const failure: unknown = signal.aborted ? signal.reason : error;
      if (!signal.aborted || failure === walletChanged) {
        setProgress({
          ...context, status: "error",
          message: failure instanceof DatasetAccessError ? failure.message : "Could not start the dataset download. Try again.",
        });
      }
    } finally {
      provider.removeListener("accountsChanged", onAccountsChanged);
      provider.removeListener("chainChanged", onChainChanged);
      provider.removeListener("disconnect", invalidate);
      active.current = undefined;
    }
  }

  const status = progress?.status;
  const busy = status === "challenge" || status === "signature" || status === "dataset";
  return { progress, busy, run };
}

export type DatasetAccessProgress = ReturnType<typeof useDatasetAccess>["progress"];
