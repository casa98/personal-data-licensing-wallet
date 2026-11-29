// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAddress } from "viem";
import App from "./App";
import { readAssets } from "./blockchain/contractReads";
import { confirmAssetRegistration, submitAssetRegistration } from "./blockchain/contractWrites";

vi.mock("./blockchain/contractReads");
vi.mock("./blockchain/contractWrites");

const owner = "0xAD5B0D21d65b8A5148b5d182aC6638bbA9DcB89c";
const consumer1 = "0xc52fea26E19f98B087eCfCB057d0F7EfF33BDe71";
const consumer2 = "0x9c515538F6Edc2cd15d0ff753C3b83296572707B";
const otherAccount = "0x0000000000000000000000000000000000000123";
const dataHash = `0x${"11".repeat(32)}` as const;
const newHash = `0x${"22".repeat(32)}` as const;
const transactionHash = `0x${"ab".repeat(32)}` as const;
const replacementHash = `0x${"cd".repeat(32)}` as const;
const asset = {
  id: 1n,
  owner,
  dataHash,
  category: "Health and fitness",
  createdAt: 1795168164n,
} as const;
const existingAssets = {
  nextDataAssetId: 2n,
  assets: [asset],
};
const updatedAssets: Awaited<ReturnType<typeof readAssets>> = {
  nextDataAssetId: 3n,
  assets: [asset, { ...asset, id: 2n, owner: consumer1, category: "Demo category", dataHash: newHash }],
};
const confirmation = { status: "success", transactionHash, replacementReason: undefined } as const;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(readAssets).mockResolvedValue(existingAssets);
  vi.mocked(submitAssetRegistration).mockResolvedValue(transactionHash);
  vi.mocked(confirmAssetRegistration).mockResolvedValue(confirmation);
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

function findButton(label: string) {
  return Array.from(container.querySelectorAll("button")).find(
    (element) => element.textContent === label,
  );
}

async function clickButton(label: string) {
  const button = findButton(label);
  expect(button).toBeDefined();
  await act(async () => button?.click());
}

function setInput(name: string, value: string) {
  const input = container.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  act(() => {
    // Use the native setter so the input event reaches React's controlled field.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("renders multiple public assets and the counter without MetaMask", async () => {
  vi.mocked(readAssets).mockResolvedValue(updatedAssets);
  await renderApp();

  expect(container.textContent).toContain("Next data asset ID3");
  expect(container.textContent).toContain("Health and fitness");
  expect(container.textContent).toContain("Demo category");
  expect(container.textContent).toContain("Data Asset #2");
  expect(container.querySelector(`code[title="${dataHash}"]`)?.textContent).toBe(dataHash);
  expect(container.textContent).toContain("2026-11-20 09:49:24 UTC");
  expect(container.textContent).toContain("MetaMask unavailable");
  expect(findButton("Register Asset")?.disabled).toBe(true);
});

it("shows an empty list when nothing has been registered", async () => {
  vi.mocked(readAssets).mockResolvedValue({ nextDataAssetId: 1n, assets: [] });
  await renderApp();
  expect(container.textContent).toContain("No data assets have been registered yet.");
});

it("can retry a failed public read", async () => {
  vi.mocked(readAssets).mockRejectedValueOnce(new Error("RPC unavailable"));
  await renderApp();

  expect(container.querySelector('[role="alert"]')?.textContent).toContain("Could not read");
  await clickButton("Retry read");

  expect(container.textContent).toContain("Health and fitness");
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

function stubMetaMask(chainId: string, accounts: string[] = []) {
  type WalletEventArgs = [string] | [string[]];
  const listeners = new Map<string, (...args: WalletEventArgs) => void>();
  const request = vi.fn(async ({ method }: { method: string }) => {
    switch (method) {
      case "eth_accounts": return accounts;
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
  return { request, listeners };
}

it("connects MetaMask, switches to Sepolia, and responds to wallet events", async () => {
  const { request, listeners } = stubMetaMask("0x1");

  await renderApp();
  expect(findButton("Register Asset")?.disabled).toBe(true);
  expect(container.textContent).toContain("Wrong network · Ethereum Mainnet");
  expect(request).not.toHaveBeenCalledWith({ method: "eth_requestAccounts" });

  request.mockRejectedValueOnce({ code: 4001 });
  await clickButton("Connect MetaMask");
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("Request declined");

  await clickButton("Connect MetaMask");
  const account = () => container.querySelector(".wallet-details dd");
  expect(account()?.textContent).toBe("Owner0xAD5B…B89c");
  expect(account()?.querySelector("a")?.title).toBe(owner);
  expect(findButton("Register Asset")?.disabled).toBe(true);
  expect(container.textContent).toContain("Switch MetaMask to Sepolia to register an asset.");

  await clickButton("Switch to Sepolia");
  expect(request).toHaveBeenCalledWith({
    method: "wallet_switchEthereumChain",
    params: [{ chainId: "0xaa36a7" }],
  });
  expect(container.textContent).not.toContain("Wrong network");
  expect(findButton("Register Asset")?.disabled).toBe(false);

  act(() => listeners.get("accountsChanged")?.([consumer1.toLowerCase()]));
  expect(account()?.textContent).toBe("Consumer 10xc52f…De71");
  expect(account()?.querySelector("a")?.title).toBe(getAddress(consumer1));

  act(() => listeners.get("accountsChanged")?.([consumer2]));
  expect(account()?.textContent).toBe("Consumer 20x9c51…707B");
  expect(account()?.querySelector("a")?.title).toBe(getAddress(consumer2));

  act(() => listeners.get("accountsChanged")?.([otherAccount]));
  expect(account()?.textContent).toBe("0x0000…0123");
  expect(account()?.querySelector("a")?.title).toBe(otherAccount);
  expect(findButton("Register Asset")?.disabled).toBe(false);

  act(() => {
    listeners.get("accountsChanged")?.([]);
    listeners.get("chainChanged")?.("0x1");
  });
  expect(container.textContent).toContain("Disconnected");
  expect(container.textContent).toContain("Wrong network · Ethereum Mainnet");
  expect(container.textContent).toContain("Health and fitness");
  expect(findButton("Register Asset")?.disabled).toBe(true);
});

it.each([
  ["   ", newHash, "Enter a category."],
  ["Demo", newHash.slice(2), "exactly 64 hexadecimal characters"],
  ["Demo", `0x${"0".repeat(64)}`, "cannot be all zeros"],
])("rejects invalid registration input before calling Viem (%s)", async (category, hash, message) => {
  stubMetaMask("0xaa36a7", [owner]);
  await renderApp();
  setInput("category", category);
  setInput("dataHash", hash);
  await clickButton("Register Asset");

  expect(container.querySelector('[role="alert"]')?.textContent).toContain(message);
  expect(submitAssetRegistration).not.toHaveBeenCalled();
});

it("confirms registration for a consumer and retries a failed list refresh", async () => {
  stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  vi.mocked(readAssets).mockRejectedValueOnce(new Error("RPC unavailable"));
  setInput("category", "  Demo category  ");
  setInput("dataHash", newHash);
  await clickButton("Register Asset");

  expect(submitAssetRegistration).toHaveBeenCalledWith(expect.objectContaining({
    account: consumer1, category: "Demo category", dataHash: newHash, provider: window.ethereum,
  }));
  expect(confirmAssetRegistration).toHaveBeenCalledWith(transactionHash, expect.any(Function));
  expect(readAssets).toHaveBeenCalledTimes(2);
  expect(readAssets).toHaveBeenLastCalledWith();
  expect(container.textContent).toContain("Registration confirmed.");
  expect(container.querySelector(`a[href="https://sepolia.etherscan.io/tx/${transactionHash}"]`)).not.toBeNull();
  expect(container.querySelector<HTMLInputElement>('input[name="category"]')?.value).toBe("");
  expect(container.textContent).toContain("Could not read the DataLicensing contract");

  vi.mocked(readAssets).mockResolvedValue(updatedAssets);
  await clickButton("Retry read");
  expect(container.textContent).toContain("Registration confirmed.");
  expect(container.textContent).toContain("Data Asset #2");
  expect(container.textContent).toContain("Next data asset ID3");
});

it("uses Refresh assets when the first successful refresh still returns old data", async () => {
  stubMetaMask("0xaa36a7", [owner]);
  await renderApp();
  setInput("category", "Demo");
  setInput("dataHash", newHash);
  await clickButton("Register Asset");

  expect(container.textContent).toContain("Registration confirmed.");
  expect(container.textContent).not.toContain("Data Asset #2");

  vi.mocked(readAssets).mockResolvedValue(updatedAssets);
  await clickButton("Refresh assets");
  expect(container.textContent).toContain("Data Asset #2");
  expect(readAssets).toHaveBeenCalledTimes(3);
});

it("ignores an outdated read that finishes after a registration refresh", async () => {
  let finishOldRead!: (list: Awaited<ReturnType<typeof readAssets>>) => void;
  const oldRead = new Promise<Awaited<ReturnType<typeof readAssets>>>((resolve) => {
    finishOldRead = resolve;
  });
  vi.mocked(readAssets).mockReturnValueOnce(oldRead).mockResolvedValue(updatedAssets);
  stubMetaMask("0xaa36a7", [owner]);
  await renderApp();
  expect(container.textContent).toContain("Reading from Sepolia");
  setInput("category", "Demo");
  setInput("dataHash", newHash);
  await clickButton("Register Asset");
  expect(container.textContent).toContain("Data Asset #2");

  await act(async () => finishOldRead(existingAssets));
  expect(container.textContent).toContain("Data Asset #2");
  expect(container.textContent).toContain("Next data asset ID3");
});

it.each(["repriced", "cancelled", "replaced"] as const)("links to the %s transaction and reports its outcome", async (reason) => {
  stubMetaMask("0xaa36a7", [owner]);
  vi.mocked(confirmAssetRegistration).mockImplementation(async (_hash, onHashChanged) => {
    onHashChanged(replacementHash);
    return {
      ...confirmation,
      transactionHash: replacementHash,
      replacementReason: reason === "repriced" ? undefined : reason,
    };
  });
  await renderApp();
  setInput("category", "Demo");
  setInput("dataHash", newHash);
  await clickButton("Register Asset");

  expect(container.querySelector(`a[href$="/tx/${replacementHash}"]`)).not.toBeNull();
  expect(container.querySelector(`a[href$="/tx/${transactionHash}"]`)).toBeNull();
  if (reason === "repriced") {
    expect(container.textContent).toContain("Registration confirmed.");
    expect(readAssets).toHaveBeenCalledTimes(2);
  } else {
    expect(container.textContent).toContain(`${reason} in MetaMask`);
    expect(container.textContent).not.toContain("Registration confirmed.");
    expect(readAssets).toHaveBeenCalledTimes(1);
  }
});

it("reports a reverted receipt without refreshing the list", async () => {
  stubMetaMask("0xaa36a7", [owner]);
  vi.mocked(confirmAssetRegistration).mockResolvedValue({ ...confirmation, status: "reverted" });
  await renderApp();
  setInput("category", "Demo");
  setInput("dataHash", newHash);
  await clickButton("Register Asset");

  expect(container.textContent).toContain("reverted on Sepolia");
  expect(container.textContent).toContain(transactionHash);
  expect(container.textContent).not.toContain("Registration confirmed.");
  expect(readAssets).toHaveBeenCalledTimes(1);
  expect(submitAssetRegistration).toHaveBeenCalledTimes(1);
});

it("requires acknowledgement before allowing another submission after a receipt timeout", async () => {
  stubMetaMask("0xaa36a7", [owner]);
  vi.mocked(confirmAssetRegistration).mockRejectedValueOnce(new Error("Timed out"));
  await renderApp();
  setInput("category", "Demo");
  setInput("dataHash", newHash);
  await clickButton("Register Asset");

  expect(container.textContent).toContain("Could not verify confirmation");
  expect(container.querySelector(`a[href$="/tx/${transactionHash}"]`)).not.toBeNull();
  expect(findButton("Register Asset")?.disabled).toBe(true);
  await clickButton("Register Asset");
  expect(submitAssetRegistration).toHaveBeenCalledTimes(1);
  expect(readAssets).toHaveBeenCalledTimes(1);

  await clickButton("I’ve checked the transaction");
  expect(submitAssetRegistration).toHaveBeenCalledTimes(1);
  expect(container.textContent).toContain("Confirmation is still unverified.");
  expect(container.querySelector(`a[href$="/tx/${transactionHash}"]`)).not.toBeNull();
  expect(findButton("Register Asset")?.disabled).toBe(false);
});
