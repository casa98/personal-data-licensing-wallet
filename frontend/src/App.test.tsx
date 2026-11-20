// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAddress } from "viem";
import App from "./App";
import { readAssetPreview } from "./blockchain/contractReads";

vi.mock("./blockchain/contractReads");

const owner = "0xAD5B0D21d65b8A5148b5d182aC6638bbA9DcB89c";
const consumer1 = "0xc52fea26E19f98B087eCfCB057d0F7EfF33BDe71";
const consumer2 = "0x9c515538F6Edc2cd15d0ff753C3b83296572707B";
const otherAccount = "0x0000000000000000000000000000000000000123";
const dataHash = `0x${"11".repeat(32)}` as const;
const preview: Awaited<ReturnType<typeof readAssetPreview>> = {
  nextDataAssetId: 2n,
  asset: {
    id: 1n,
    owner,
    dataHash,
    category: "Health and fitness",
    createdAt: 1795168164n,
  },
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(readAssetPreview).mockResolvedValue(preview);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

async function renderApp() {
  await act(async () => root.render(<App />));
}

async function clickButton(label: string) {
  const button = Array.from(container.querySelectorAll("button")).find(
    (element) => element.textContent === label,
  );
  expect(button).toBeDefined();
  await act(async () => button?.click());
}

it("renders the public asset and counter without MetaMask", async () => {
  await renderApp();

  expect(container.textContent).toContain("Next data asset ID2");
  expect(container.textContent).toContain("Health and fitness");
  expect(container.querySelector(`code[title="${dataHash}"]`)?.textContent).toBe(dataHash);
  expect(container.textContent).toContain("2026-11-20 09:49:24 UTC");
  expect(container.textContent).toContain("MetaMask unavailable");
});

it("can retry a failed public read", async () => {
  vi.mocked(readAssetPreview).mockRejectedValueOnce(new Error("RPC unavailable"));
  await renderApp();

  expect(container.querySelector('[role="alert"]')?.textContent).toContain("Could not read");
  await clickButton("Retry read");

  expect(container.textContent).toContain("Health and fitness");
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

it("connects MetaMask, switches to Sepolia, and responds to wallet events", async () => {
  let chainId = "0x1";
  type WalletEventArgs = [string] | [string[]];
  const listeners = new Map<string, (...args: WalletEventArgs) => void>();
  const request = vi.fn(async ({ method }: { method: string }) => {
    switch (method) {
      case "eth_accounts": return [];
      case "eth_requestAccounts": return [owner];
      case "eth_chainId": return chainId;
      case "wallet_switchEthereumChain":
        chainId = "0xaa36a7";
        listeners.get("chainChanged")?.(chainId);
        return null;
      default: throw new Error(`Unexpected wallet request ${method}`);
    }
  });
  vi.stubGlobal("ethereum", {
    isMetaMask: true,
    request,
    on: (event: string, handler: (...args: WalletEventArgs) => void) => listeners.set(event, handler),
    removeListener: (event: string) => listeners.delete(event),
  });

  await renderApp();
  expect(container.textContent).toContain("Wrong network · Ethereum Mainnet");
  expect(request).not.toHaveBeenCalledWith({ method: "eth_requestAccounts" });

  request.mockRejectedValueOnce({ code: 4001 });
  await clickButton("Connect MetaMask");
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("Request declined");

  await clickButton("Connect MetaMask");
  const account = () => container.querySelector(".wallet-details dd");
  expect(account()?.textContent).toBe("Owner0xAD5B…B89c");
  expect(account()?.querySelector("a")?.title).toBe(owner);

  await clickButton("Switch to Sepolia");
  expect(request).toHaveBeenCalledWith({
    method: "wallet_switchEthereumChain",
    params: [{ chainId: "0xaa36a7" }],
  });
  expect(container.textContent).not.toContain("Wrong network");

  act(() => listeners.get("accountsChanged")?.([consumer1.toLowerCase()]));
  expect(account()?.textContent).toBe("Consumer 10xc52f…De71");
  expect(account()?.querySelector("a")?.title).toBe(getAddress(consumer1));

  act(() => listeners.get("accountsChanged")?.([consumer2]));
  expect(account()?.textContent).toBe("Consumer 20x9c51…707B");
  expect(account()?.querySelector("a")?.title).toBe(getAddress(consumer2));

  act(() => listeners.get("accountsChanged")?.([otherAccount]));
  expect(account()?.textContent).toBe("0x0000…0123");
  expect(account()?.querySelector("a")?.title).toBe(otherAccount);

  act(() => {
    listeners.get("accountsChanged")?.([]);
    listeners.get("chainChanged")?.("0x1");
  });
  expect(container.textContent).toContain("Disconnected");
  expect(container.textContent).toContain("Wrong network · Ethereum Mainnet");
  expect(container.textContent).toContain("Health and fitness");
});
