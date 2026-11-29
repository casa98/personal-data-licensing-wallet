import { useEffect, useState } from "react";
import { getAddress } from "viem";
import type { Address, EIP1193Provider } from "viem";
import { sepoliaChainId } from "../blockchain/config";

type InjectedProvider = EIP1193Provider & { isMetaMask?: boolean };

declare global {
  interface Window {
    ethereum?: InjectedProvider;
  }
}

function walletError(error: unknown, fallback: string) {
  const code = typeof error === "object" && error !== null && "code" in error
    ? error.code
    : undefined;
  switch (code) {
    case 4001:
      return "Request declined in MetaMask.";
    case -32002:
      return "A request is already pending. Open MetaMask to respond.";
    default:
      return fallback;
  }
}

export function useWallet() {
  const provider = window.ethereum?.isMetaMask ? window.ethereum : undefined;
  const [address, setAddress] = useState<Address>();
  const [chainId, setChainId] = useState<number>();
  const [pending, setPending] = useState<"connect" | "switch">();
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!provider) return;

    let active = true;

    function onAccountsChanged(accounts: Address[]) {
      setAddress(accounts[0] ? getAddress(accounts[0]) : undefined);
    }

    function onChainChanged(chain: string) {
      setChainId(Number(chain));
    }

    provider.on("accountsChanged", onAccountsChanged);
    provider.on("chainChanged", onChainChanged);

    void provider.request({ method: "eth_accounts" }).then(
      (accounts) => {
        if (active) onAccountsChanged(accounts);
      },
      () => {
        if (active) setError("Could not check accounts in MetaMask. Open MetaMask and try again.");
      },
    );
    void provider.request({ method: "eth_chainId" }).then(
      (chain) => {
        if (active) onChainChanged(chain);
      },
      () => {
        if (active) setChainId(undefined);
      },
    );

    return () => {
      active = false;
      provider.removeListener("accountsChanged", onAccountsChanged);
      provider.removeListener("chainChanged", onChainChanged);
    };
  }, [provider]);

  async function connect() {
    if (!provider || pending) return;

    setError(undefined);
    setPending("connect");
    try {
      const accounts = await provider.request({ method: "eth_requestAccounts" });
      setAddress(accounts[0] ? getAddress(accounts[0]) : undefined);
    } catch (error) {
      setError(walletError(error, "Could not complete the MetaMask connection. Open MetaMask and try again."));
    } finally {
      setPending(undefined);
    }
  }

  async function switchToSepolia() {
    if (!provider || pending) return;

    setError(undefined);
    setPending("switch");
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: sepoliaChainId }],
      });
      const chain = await provider.request({ method: "eth_chainId" });
      setChainId(Number(chain));
    } catch (error) {
      setError(walletError(error, "Could not switch to Sepolia. Check that Sepolia is enabled in MetaMask."));
    } finally {
      setPending(undefined);
    }
  }

  return {
    provider,
    available: Boolean(provider),
    address,
    chainId,
    pending,
    error,
    connect,
    switchToSepolia,
  };
}
