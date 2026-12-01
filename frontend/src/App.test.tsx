// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAddress, maxUint256, stringToHex } from "viem";
import App from "./App";
import { AuditRangeError, readAuditHistory } from "./blockchain/auditHistory";
import { readAssets, readLicenseRequests, readLicenses, readLicenseValidity } from "./blockchain/contractReads";
import {
  confirmContractTransaction, submitAssetRegistration, submitLicenseRequest, submitLicenseReview, submitLicenseAcceptance, submitLicenseRevocation,
} from "./blockchain/contractWrites";

vi.mock("./blockchain/contractReads");
vi.mock("./blockchain/contractWrites");
vi.mock("./blockchain/auditHistory", async (importOriginal) => ({
  ...await importOriginal<typeof import("./blockchain/auditHistory")>(),
  readAuditHistory: vi.fn(),
}));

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
const pendingRequest = {
  id: 1n, dataAssetId: 1n, requester: consumer1, purpose: 0, requestedDuration: 604_800n,
  status: 0, createdAt: asset.createdAt,
} as const;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(readAuditHistory).mockResolvedValue({ fromBlock: 12_171_248n, toBlock: 12_171_248n, events: [] });
  vi.mocked(readLicenses).mockResolvedValue({ licenses: [], timestamp: 1000n });
  vi.mocked(readLicenseValidity).mockResolvedValue(true);
  vi.mocked(submitLicenseAcceptance).mockResolvedValue(transactionHash);
  vi.mocked(submitLicenseRevocation).mockResolvedValue(transactionHash);
  vi.mocked(readAssets).mockResolvedValue(existingAssets);
  vi.mocked(readLicenseRequests).mockResolvedValue([]);
  vi.mocked(submitAssetRegistration).mockResolvedValue(transactionHash);
  vi.mocked(submitLicenseRequest).mockResolvedValue(transactionHash);
  vi.mocked(submitLicenseReview).mockResolvedValue(transactionHash);
  vi.mocked(confirmContractTransaction).mockResolvedValue(confirmation);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

async function renderApp() {
  await act(async () => root.render(<App />));
}

function findButton(label: string) {
  return Array.from(container.querySelectorAll("button")).find(
    (element) => !element.closest("[hidden], details:not([open])") &&
      (element.textContent?.trim() === label || element.getAttribute("aria-label") === label),
  );
}

async function clickButton(label: string) {
  const button = findButton(label);
  expect(button).toBeDefined();
  await act(async () => button?.click());
}

async function openDetails(details: HTMLDetailsElement) {
  expect(details.open).toBe(false);
  await act(async () => details.querySelector("summary")!.click());
  expect(details.open).toBe(true);
}

async function followLink(selector: string) {
  const link = container.querySelector<HTMLAnchorElement>(selector)!;
  expect(link.closest("[hidden]")).toBeNull();
  await act(async () => link.click());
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
  const details = container.querySelector<HTMLDetailsElement>("#data-assets details")!;
  await openDetails(details);
  expect(details.querySelector(`code[title="${dataHash}"]`)?.textContent).toBe(dataHash);
  expect(details.textContent).toContain("2026-11-20 09:49:24 UTC");
  expect(container.textContent).toContain("MetaMask unavailable");
  const register = findButton("Register Data Asset")!;
  expect(register.getAttribute("aria-expanded")).toBe("false");
  expect(findButton("Register Asset")).toBeUndefined();
  await clickButton("Register Data Asset");
  expect(register.getAttribute("aria-expanded")).toBe("true");
  expect(findButton("Register Asset")?.disabled).toBe(true);
  await clickButton("Register Data Asset");
  expect(register.getAttribute("aria-expanded")).toBe("false");
  expect(findButton("Register Asset")).toBeUndefined();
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

function stubMetaMask(chainId: string, accounts: string[] = [], sign = vi.fn(async () => `0x${"11".repeat(65)}`)) {
  type WalletEventArgs = [string] | [string[]];
  type Listener = (...args: WalletEventArgs) => void;
  const listeners = new Map<string, Listener>();
  const subscriptions = new Map<string, Set<Listener>>();
  const request = vi.fn(async ({ method }: { method: string; params?: unknown }) => {
    switch (method) {
      case "eth_accounts": return accounts;
      case "eth_requestAccounts": return [owner];
      case "eth_chainId": return chainId;
      case "personal_sign": return sign();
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
    on: (event: string, handler: Listener) => {
      const callbacks = subscriptions.get(event) ?? new Set<Listener>();
      callbacks.add(handler);
      subscriptions.set(event, callbacks);
      listeners.set(event, (...args) => {
        const [value] = args;
        if (event === "accountsChanged" && Array.isArray(value)) accounts = value;
        if (event === "chainChanged" && typeof value === "string") chainId = value;
        callbacks.forEach((callback) => callback(...args));
      });
    },
    removeListener: (event: string, handler: Listener) => subscriptions.get(event)?.delete(handler),
  });
  return { request, listeners };
}

it("defaults to Data Assets and moves focus independently of tab selection", async () => {
  await renderApp();
  const assetsTab = findButton("Data Assets")!;
  const requestsTab = findButton("License Requests")!;
  const licensesTab = findButton("Licenses")!;
  const auditTab = findButton("Audit History")!;
  const assetsPanel = container.querySelector<HTMLElement>("#assets-tabpanel")!;
  const auditPanel = container.querySelector<HTMLElement>("#audit-tabpanel")!;

  expect(assetsTab.getAttribute("aria-selected")).toBe("true");
  expect(assetsTab.tabIndex).toBe(0);
  expect(auditTab.getAttribute("aria-selected")).toBe("false");
  expect(auditTab.tabIndex).toBe(-1);
  expect(assetsPanel.hidden).toBe(false);
  expect(auditPanel.hidden).toBe(true);
  expect(auditPanel.querySelector("#audit-history")).toBeNull();
  expect(Array.from(container.querySelectorAll('[role="tab"]'), (tab) => tab.textContent)).toEqual([
    "Data Assets", "License Requests", "Licenses", "Audit History",
  ]);
  for (const tab of [assetsTab, requestsTab, licensesTab, auditTab]) {
    const panel = document.getElementById(tab.getAttribute("aria-controls")!)!;
    expect(panel.getAttribute("aria-labelledby")).toBe(tab.id);
    expect(panel.hidden).toBe(tab !== assetsTab);
  }

  act(() => assetsTab.focus());
  for (const [from, key, target] of [
    [assetsTab, "ArrowRight", requestsTab],
    [requestsTab, "ArrowRight", licensesTab],
    [licensesTab, "ArrowRight", auditTab],
    [auditTab, "ArrowRight", assetsTab],
    [assetsTab, "ArrowLeft", auditTab],
    [auditTab, "Home", assetsTab],
    [assetsTab, "End", auditTab],
  ] as const) {
    act(() => from.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
    expect(document.activeElement).toBe(target);
    expect(target.tabIndex).toBe(0);
    expect(assetsTab.getAttribute("aria-selected")).toBe("true");
    expect(auditPanel.hidden).toBe(true);
  }
  expect(readAuditHistory).not.toHaveBeenCalled();

  act(() => assetsPanel.focus());
  expect(assetsTab.tabIndex).toBe(0);
  expect(auditTab.tabIndex).toBe(-1);
  act(() => auditTab.focus());
  await act(async () => auditTab.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  expect(auditTab.getAttribute("aria-selected")).toBe("true");
  expect(assetsPanel.hidden).toBe(true);
  expect(auditPanel.hidden).toBe(false);
  expect(readAuditHistory).toHaveBeenCalledExactlyOnceWith(undefined);

  act(() => assetsTab.focus());
  act(() => assetsTab.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true })));
  expect(assetsTab.getAttribute("aria-selected")).toBe("true");
  expect(auditPanel.hidden).toBe(true);
});

it("keeps selected assets, wallet connection and form drafts when switching tabs", async () => {
  const { request } = stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("Register Data Asset");
  await clickButton("Request License for Data Asset #1");
  const requestForm = container.querySelector("#request-license")!;
  const purpose = requestForm.querySelector<HTMLSelectElement>('select[name="purpose"]')!;
  expect(document.activeElement).toBe(requestForm);
  act(() => {
    purpose.value = "1";
    purpose.dispatchEvent(new Event("change", { bubbles: true }));
  });
  setInput("category", "Draft category");
  setInput("dataHash", newHash);
  setInput("durationDays", "7");
  const walletCalls = request.mock.calls.length;

  await clickButton("Audit History");
  expect(requestForm.closest("[hidden]")?.id).toBe("assets-tabpanel");
  expect(container.querySelector("#wallet-panel")?.closest("[hidden]")).toBeNull();
  await clickButton("Licenses");
  await clickButton("License Requests");
  await clickButton("Data Assets");
  expect(requestForm.closest("[hidden]")).toBeNull();
  expect(requestForm.textContent).toContain("Data Asset #1 · Health and fitness");
  expect(container.querySelector<HTMLInputElement>('input[name="category"]')?.value).toBe("Draft category");
  expect(container.querySelector<HTMLInputElement>('input[name="dataHash"]')?.value).toBe(newHash);
  expect(container.querySelector<HTMLInputElement>('input[name="durationDays"]')?.value).toBe("7");
  expect(purpose.value).toBe("1");
  expect(container.querySelector("#wallet-panel")?.textContent).toContain("Consumer 1");
  expect(request).toHaveBeenCalledTimes(walletCalls);
  expect(readAssets).toHaveBeenCalledTimes(1);
  expect(readLicenseRequests).toHaveBeenCalledTimes(1);
  expect(readLicenses).toHaveBeenCalledTimes(1);
});

it("retains audit ranges, results and validation feedback without rereading on tab switches", async () => {
  await renderApp();
  await clickButton("Audit History");
  const fields = { fromBlock: "12239100", toBlock: "12239650" };
  setInput("fromBlock", fields.fromBlock);
  setInput("toBlock", fields.toBlock);
  vi.mocked(readAuditHistory).mockResolvedValueOnce({
    fromBlock: 12_239_100n, toBlock: 12_239_650n,
    events: [{ eventName: "LicenseRevoked", args: { licenseId: 2n, owner }, blockNumber: 12_239_631n, transactionHash, logIndex: 0n }],
  });
  await clickButton("Load range");
  await clickButton("Data Assets");
  const auditPanel = container.querySelector<HTMLElement>("#audit-tabpanel")!;
  expect(auditPanel.hidden).toBe(true);
  await clickButton("Audit History");
  expect(auditPanel.hidden).toBe(false);
  expect(auditPanel.querySelector<HTMLInputElement>('input[name="fromBlock"]')?.value).toBe(fields.fromBlock);
  expect(auditPanel.querySelector<HTMLInputElement>('input[name="toBlock"]')?.value).toBe(fields.toBlock);
  expect(auditPanel.textContent).toContain("Retrieved blocks 12239100–12239650 (inclusive).");
  expect(auditPanel.textContent).toContain("License revoked");
  expect(vi.mocked(readAuditHistory).mock.calls).toEqual([[undefined], [fields]]);

  const rangeError = new AuditRangeError("toBlock", "Choose a shorter range.");
  vi.mocked(readAuditHistory).mockRejectedValueOnce(rangeError);
  setInput("toBlock", "12240100");
  await clickButton("Load range");
  await clickButton("Data Assets");
  await clickButton("Audit History");
  expect(auditPanel.querySelector('[role="alert"]')?.textContent).toBe(rangeError.message);
  expect(auditPanel.querySelector('input[name="toBlock"]')?.getAttribute("aria-invalid")).toBe("true");
  expect(readAuditHistory).toHaveBeenCalledTimes(3);
});

it("keeps transaction feedback and the write lock active when changing tabs during registration", async () => {
  stubMetaMask("0xaa36a7", [owner]);
  let finishSubmission!: (hash: typeof transactionHash) => void;
  let finishConfirmation!: (receipt: typeof confirmation) => void;
  vi.mocked(submitAssetRegistration).mockImplementationOnce(({ onWalletConfirmation }) => {
    onWalletConfirmation();
    return new Promise((resolve) => { finishSubmission = resolve; });
  });
  vi.mocked(confirmContractTransaction).mockReturnValueOnce(new Promise((resolve) => { finishConfirmation = resolve; }));

  await renderApp();
  await clickButton("Register Data Asset");
  setInput("category", "Demo category");
  setInput("dataHash", newHash);
  await clickButton("Register Asset");
  await clickButton("Audit History");
  const feedback = container.querySelector("#transaction-feedback")!;
  expect(feedback.closest('[role="tabpanel"]')).toBeNull();
  expect(feedback.textContent).toContain("Confirm the transaction in MetaMask.");

  await act(async () => finishSubmission(transactionHash));
  expect(feedback.textContent).toContain("Waiting for Sepolia confirmation");
  await clickButton("Data Assets");
  expect(findButton("Register Asset")?.disabled).toBe(true);
  await clickButton("Audit History");
  await act(async () => finishConfirmation(confirmation));
  expect(feedback.textContent).toContain("Registration confirmed.");
  expect(confirmContractTransaction).toHaveBeenCalledTimes(1);
  expect(readAuditHistory).toHaveBeenCalledTimes(1);
});

it("connects MetaMask, switches to Sepolia, and responds to wallet events", async () => {
  const { request, listeners } = stubMetaMask("0x1");

  await renderApp();
  await clickButton("Register Data Asset");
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
  await clickButton("Register Data Asset");
  setInput("category", category);
  setInput("dataHash", hash);
  await clickButton("Register Asset");

  expect(container.querySelector('[role="alert"]')?.textContent).toContain(message);
  expect(submitAssetRegistration).not.toHaveBeenCalled();
});

it("confirms registration for a consumer and retries a failed list refresh", async () => {
  stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("Register Data Asset");
  vi.mocked(readAssets).mockRejectedValueOnce(new Error("RPC unavailable"));
  setInput("category", "  Demo category  ");
  setInput("dataHash", newHash);
  await clickButton("Register Asset");

  expect(submitAssetRegistration).toHaveBeenCalledWith(expect.objectContaining({
    account: consumer1, category: "Demo category", dataHash: newHash, provider: window.ethereum,
  }));
  expect(confirmContractTransaction).toHaveBeenCalledWith(transactionHash, expect.any(Function));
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
  await clickButton("Register Data Asset");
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
  await clickButton("Register Data Asset");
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
  vi.mocked(confirmContractTransaction).mockImplementation(async (_hash, onHashChanged) => {
    onHashChanged(replacementHash);
    return {
      ...confirmation,
      transactionHash: replacementHash,
      replacementReason: reason === "repriced" ? undefined : reason,
    };
  });
  await renderApp();
  await clickButton("Register Data Asset");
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
  vi.mocked(confirmContractTransaction).mockResolvedValue({ ...confirmation, status: "reverted" });
  await renderApp();
  await clickButton("Register Data Asset");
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
  vi.mocked(confirmContractTransaction).mockRejectedValueOnce(new Error("Timed out"));
  await renderApp();
  await clickButton("Register Data Asset");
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

it("shows outgoing license requests, resolves known assets, and supports retry", async () => {
  stubMetaMask("0xaa36a7", [consumer1]);
  vi.mocked(readLicenseRequests).mockRejectedValueOnce(new Error("RPC unavailable")).mockResolvedValue([
    pendingRequest,
    { ...pendingRequest, id: 2n, dataAssetId: 99n, purpose: 2, status: 1, requestedDuration: 90n },
  ]);
  await renderApp();
  await clickButton("License Requests");

  expect(container.textContent).toContain("Could not read license requests");
  await clickButton("Retry requests");
  const requests = container.querySelector('[aria-labelledby="license-requests-title"]')!;
  expect(requests.textContent).toContain("Data Asset #1 · Health and fitness");
  const details = requests.querySelector<HTMLDetailsElement>("article details")!;
  await openDetails(details);
  expect(details.querySelector(`a[title="${consumer1}"]`)?.textContent).toBe(consumer1);
  expect(requests.textContent).toContain("Research");
  expect(requests.textContent).toContain("7 days");
  expect(requests.textContent).toContain("PENDING");
  expect(requests.textContent).toContain("Data Asset #99");
  expect(requests.textContent).toContain("Commercial");
  expect(requests.textContent).toContain("90 seconds");
  expect(requests.textContent).toContain("APPROVED");
  expect(findButton("Approve Request #1")).toBeUndefined();
});

it("requests a license for the selected asset and refreshes only requests", async () => {
  vi.mocked(readAssets).mockResolvedValue(updatedAssets);
  stubMetaMask("0xaa36a7", [consumer2]);
  await renderApp();
  expect(container.querySelector('[aria-labelledby="outgoing-requests-title"]')).toBeNull();
  const form = container.querySelector<HTMLElement>("#request-license")!;
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  expect(form.hidden).toBe(true);
  expect(submit.disabled).toBe(true);
  await clickButton("Request License for Data Asset #2");
  expect(container.querySelector("#request-license")?.textContent).toContain("Data Asset #2 · Demo category");
  const purpose = container.querySelector<HTMLSelectElement>('select[name="purpose"]')!;
  act(() => {
    purpose.value = "1";
    purpose.dispatchEvent(new Event("change", { bubbles: true }));
  });
  setInput("durationDays", "7");
  vi.mocked(readLicenseRequests).mockResolvedValue([
    { ...pendingRequest, requester: consumer2, dataAssetId: 2n, purpose: 1 },
  ]);
  await clickButton("Submit request");

  expect(submitLicenseRequest).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    account: consumer2, assetId: 2n, purpose: 1, duration: 604_800n,
  }));
  expect(container.textContent).toContain("Requesting a license for Asset #2");
  expect(container.textContent).toContain("License request confirmed.");
  await clickButton("License Requests");
  expect(container.textContent).toContain("PENDING");
  expect(readAssets).toHaveBeenCalledTimes(1);
  expect(readLicenseRequests).toHaveBeenCalledTimes(2);
  expect(container.querySelector<HTMLInputElement>('input[name="durationDays"]')?.value).toBe("");
  expect(purpose.value).toBe("0");
  expect(form.hidden).toBe(true);
  expect(submit.disabled).toBe(true);
});

it("dismisses the contextual request without submitting and returns focus to its asset", async () => {
  stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  const form = container.querySelector<HTMLElement>("#request-license")!;
  const trigger = findButton("Request License for Data Asset #1")!;
  expect(form.hidden).toBe(true);
  await clickButton("Request License for Data Asset #1");
  expect(form.hidden).toBe(false);
  expect(document.activeElement).toBe(form);
  expect(form.textContent).toContain("Data Asset #1 · Health and fitness");
  await clickButton("Dismiss");
  expect(form.hidden).toBe(true);
  expect(document.activeElement).toBe(trigger);
  expect(submitLicenseRequest).not.toHaveBeenCalled();
});

it.each(["0", "-1", "1.5", "1e7", "9".repeat(80)])("rejects an unsupported duration (%s) before submitting", async (days) => {
  stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("Request License for Data Asset #1");
  setInput("durationDays", days);
  await clickButton("Submit request");

  expect(container.querySelector("#request-license [role='alert']")).not.toBeNull();
  expect(submitLicenseRequest).not.toHaveBeenCalled();
});

it("gates license submission on the wallet and network and retains a declined request's inputs", async () => {
  const { listeners } = stubMetaMask("0x1", [consumer1]);
  await renderApp();
  await clickButton("Request License for Data Asset #1");
  expect(findButton("Submit request")?.disabled).toBe(true);

  act(() => listeners.get("accountsChanged")?.([consumer1]));
  expect(findButton("Submit request")?.disabled).toBe(true);
  act(() => listeners.get("chainChanged")?.("0xaa36a7"));
  expect(findButton("Submit request")?.disabled).toBe(false);

  setInput("durationDays", "7");
  vi.mocked(submitLicenseRequest).mockRejectedValueOnce(new Error("Transaction declined in MetaMask."));
  await clickButton("Submit request");
  expect(container.textContent).toContain("Transaction declined in MetaMask.");
  expect(container.querySelector<HTMLInputElement>('input[name="durationDays"]')?.value).toBe("7");
  expect(readLicenseRequests).toHaveBeenCalledTimes(1);
});

it.each([
  ["Approve", true, 1, "APPROVED"],
  ["Reject", false, 2, "REJECTED"],
] as const)("lets the actual asset owner %s a pending request and refreshes its status", async (action, approve, status, label) => {
  vi.mocked(readAssets).mockResolvedValue(updatedAssets);
  vi.mocked(readLicenseRequests).mockResolvedValue([{ ...pendingRequest, dataAssetId: 2n }]);
  const { listeners } = stubMetaMask("0xaa36a7", [owner]);
  await renderApp();
  await clickButton("License Requests");
  expect(findButton("Approve Request #1")).toBeUndefined();
  expect(findButton("Reject Request #1")).toBeUndefined();

  act(() => listeners.get("accountsChanged")?.([consumer1.toLowerCase()]));
  expect(findButton("Approve Request #1")).toBeDefined();
  expect(findButton("Reject Request #1")).toBeDefined();

  vi.mocked(readLicenseRequests).mockResolvedValue([{ ...pendingRequest, dataAssetId: 2n, status }]);
  await clickButton(`${action} Request #1`);
  expect(submitLicenseReview).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    requestId: 1n, approve, account: consumer1,
  }));
  expect(container.textContent).toContain(`${approve ? "Approving" : "Rejecting"} Request #1`);
  expect(container.textContent).toContain(label);
  expect(findButton("Approve Request #1")).toBeUndefined();
  expect(findButton("Reject Request #1")).toBeUndefined();
  expect(readLicenseRequests).toHaveBeenCalledTimes(2);
  expect(readLicenses).toHaveBeenCalledTimes(approve ? 2 : 1);
});

it("keeps a review confirmed if the list refresh fails", async () => {
  stubMetaMask("0xaa36a7", [owner]);
  vi.mocked(readLicenseRequests).mockResolvedValue([pendingRequest]);
  await renderApp();
  await clickButton("License Requests");
  vi.mocked(readLicenseRequests).mockRejectedValueOnce(new Error("RPC unavailable"));
  await clickButton("Approve Request #1");
  expect(container.textContent).toContain("Request approval confirmed.");
  expect(container.textContent).toContain("Could not read license requests");

  vi.mocked(readLicenseRequests).mockResolvedValue([{ ...pendingRequest, status: 1 }]);
  await clickButton("Retry requests");
  expect(container.textContent).toContain("Request approval confirmed.");
  expect(container.textContent).toContain("APPROVED");
  expect(findButton("Approve Request #1")).toBeUndefined();
});

it("keeps other writes locked across wallet changes and until an unconfirmed transaction is acknowledged", async () => {
  vi.mocked(readLicenseRequests).mockResolvedValue([{ ...pendingRequest, requester: consumer2 }]);
  let failConfirmation!: (error: Error) => void;
  vi.mocked(confirmContractTransaction).mockReturnValueOnce(new Promise((_resolve, reject) => {
    failConfirmation = reject;
  }));
  const { listeners } = stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("Register Data Asset");
  await clickButton("Request License for Data Asset #1");
  setInput("durationDays", "7");
  await clickButton("Submit request");
  expect(container.textContent).toContain("Waiting for Sepolia confirmation");

  act(() => listeners.get("accountsChanged")?.([owner]));
  act(() => listeners.get("chainChanged")?.("0x1"));
  act(() => listeners.get("chainChanged")?.("0xaa36a7"));
  expect(findButton("Register Asset")?.disabled).toBe(true);
  expect(findButton("Submit request")?.disabled).toBe(true);
  await clickButton("License Requests");
  expect(findButton("Approve Request #1")?.disabled).toBe(true);

  await act(async () => failConfirmation(new Error("Timed out")));
  expect(container.textContent).toContain("Could not verify confirmation");
  expect(container.querySelector(`a[href$="/tx/${transactionHash}"]`)).not.toBeNull();
  expect(findButton("Approve Request #1")?.disabled).toBe(true);
  await clickButton("Data Assets");
  expect(findButton("Register Asset")?.disabled).toBe(true);

  await clickButton("I’ve checked the transaction");
  expect(findButton("Register Asset")?.disabled).toBe(false);
  await clickButton("License Requests");
  expect(findButton("Approve Request #1")).toBeDefined();
  expect(submitLicenseRequest).toHaveBeenCalledTimes(1);
  expect(submitAssetRegistration).not.toHaveBeenCalled();
  expect(submitLicenseReview).not.toHaveBeenCalled();
  expect(container.querySelector<HTMLInputElement>('input[name="durationDays"]')?.value).toBe("7");
});

it("blocks overlapping handlers before React renders and preserves the initiating account during wallet approval", async () => {
  let finishSubmission!: (hash: typeof transactionHash) => void;
  vi.mocked(submitLicenseRequest).mockImplementationOnce(({ onWalletConfirmation }) => {
    onWalletConfirmation();
    return new Promise((resolve) => { finishSubmission = resolve; });
  });
  const { listeners } = stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("Register Data Asset");
  await clickButton("Request License for Data Asset #1");
  setInput("durationDays", "7");
  setInput("category", "Demo");
  setInput("dataHash", newHash);
  const requestForm = container.querySelector("#request-license form")!;
  const registrationForm = container.querySelector(".registration-panel form")!;
  act(() => {
    requestForm.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    registrationForm.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  expect(submitLicenseRequest).toHaveBeenCalledTimes(1);
  expect(submitAssetRegistration).not.toHaveBeenCalled();
  expect(container.textContent).toContain("Confirm the transaction in MetaMask.");
  act(() => listeners.get("accountsChanged")?.([owner]));
  const feedback = container.querySelector("#transaction-feedback")!;
  expect(feedback.textContent).toContain("Initiating accountConsumer 1");
  expect(feedback.querySelector('a[title]')?.getAttribute("title")).toBe(consumer1);
  expect(findButton("Register Asset")?.disabled).toBe(true);
  await act(async () => finishSubmission(transactionHash));
  expect(feedback.textContent).toContain("License request confirmed.");
  expect(feedback.querySelector('a[title]')?.getAttribute("title")).toBe(consumer1);
  expect(container.querySelector<HTMLInputElement>('input[name="category"]')?.value).toBe("Demo");
});

it.each(["Approve", "Reject"])("preserves a pending request and releases the lock after declining %s", async (action) => {
  stubMetaMask("0xaa36a7", [owner]);
  vi.mocked(readLicenseRequests).mockResolvedValue([pendingRequest]);
  vi.mocked(submitLicenseReview).mockRejectedValueOnce(new Error("Transaction declined in MetaMask."));
  await renderApp();
  await clickButton("License Requests");
  await clickButton(`${action} Request #1`);
  expect(container.textContent).toContain("PENDING");
  expect(container.textContent).toContain("Transaction declined in MetaMask.");
  expect(findButton("Approve Request #1")).toBeDefined();
  await clickButton("Data Assets");
  await clickButton("Register Data Asset");
  expect(findButton("Register Asset")?.disabled).toBe(false);
  expect(readLicenseRequests).toHaveBeenCalledTimes(1);
});

it("opens all explorer links in a separate tab and preserves full-address copying", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  stubMetaMask("0xaa36a7", [owner]);
  vi.mocked(readLicenseRequests).mockResolvedValue([pendingRequest]);
  await renderApp();
  await clickButton("Register Data Asset");
  await openDetails(container.querySelector<HTMLDetailsElement>("#data-assets details")!);
  await clickButton("Copy Owner address");
  expect(writeText).toHaveBeenCalledWith(owner);
  setInput("category", "Demo");
  setInput("dataHash", newHash);
  await clickButton("Register Asset");
  const links = container.querySelectorAll<HTMLAnchorElement>('a[href^="https://sepolia.etherscan.io"]');
  expect(links.length).toBeGreaterThan(3);
  links.forEach((link) => {
    expect(link.target).toBe("_blank");
    expect(link.rel).toBe("noopener noreferrer");
  });
  expect(container.querySelectorAll("#transaction-feedback [role='status']")).toHaveLength(1);
});

it("preserves request inputs and blocks submission while the selected asset is unavailable", async () => {
  stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("Request License for Data Asset #1");
  setInput("durationDays", " 0007 ");
  let finishRead!: (list: typeof existingAssets) => void;
  vi.mocked(readAssets).mockReturnValueOnce(new Promise((resolve) => { finishRead = resolve; }));
  await clickButton("Refresh assets");
  expect(container.textContent).toContain("selected asset is temporarily unavailable");
  expect(findButton("Submit request")?.disabled).toBe(true);
  await act(async () => finishRead(existingAssets));
  await clickButton("Submit request");
  expect(submitLicenseRequest).toHaveBeenCalledWith(expect.objectContaining({ duration: 604_800n }));
});

it.each([false, true])("checks the uint256 duration boundary before submission (overflow=%s)", async (overflow) => {
  stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("Request License for Data Asset #1");
  const days = maxUint256 / 86_400n + (overflow ? 1n : 0n);
  setInput("durationDays", days.toString());
  await clickButton("Submit request");
  if (overflow) {
    expect(container.textContent).toContain("duration is too large");
    expect(submitLicenseRequest).not.toHaveBeenCalled();
  } else {
    expect(submitLicenseRequest).toHaveBeenCalledWith(expect.objectContaining({ duration: days * 86_400n }));
  }
});

it("derives incoming and outgoing groups on account switches without rereading the chain", async () => {
  vi.mocked(readAssets).mockResolvedValue(updatedAssets);
  vi.mocked(readLicenseRequests).mockResolvedValue([
    pendingRequest,
    { ...pendingRequest, id: 2n, dataAssetId: 2n, requester: consumer2, status: 1 },
    { ...pendingRequest, id: 3n, requester: consumer1, status: 2 },
  ]);
  const { listeners } = stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("License Requests");
  const incoming = () => container.querySelector('[aria-labelledby="incoming-requests-title"]')!;
  const outgoing = () => container.querySelector('[aria-labelledby="outgoing-requests-title"]')!;
  expect(incoming().textContent).toContain("Request #2");
  expect(incoming().textContent).toContain("APPROVED");
  expect(outgoing().textContent).toContain("Request #1");
  expect(outgoing().textContent).toContain("REJECTED");
  await clickButton("Data Assets");
  expect(findButton("Request License for Data Asset #2")).toBeUndefined();
  expect(findButton("Request License for Data Asset #1")).toBeUndefined();

  act(() => listeners.get("accountsChanged")?.([otherAccount]));
  await clickButton("License Requests");
  expect(incoming()).toBeNull();
  expect(outgoing()).toBeNull();
  expect(container.querySelectorAll('[aria-labelledby="license-requests-title"] article')).toHaveLength(0);
  await clickButton("Data Assets");
  expect(findButton("Request License for Data Asset #1")).toBeDefined();
  expect(readAssets).toHaveBeenCalledTimes(1);
  expect(readLicenseRequests).toHaveBeenCalledTimes(1);
});

it("validates an existing selection again after switching to its owner or a pending requester", async () => {
  vi.mocked(readLicenseRequests).mockResolvedValue([pendingRequest]);
  const { listeners } = stubMetaMask("0xaa36a7", [consumer2]);
  await renderApp();
  await clickButton("Request License for Data Asset #1");
  setInput("durationDays", "7");
  act(() => listeners.get("accountsChanged")?.([owner]));
  expect(container.querySelector("#request-license")?.textContent).toContain("You own this asset.");
  expect(findButton("Submit request")?.disabled).toBe(true);
  act(() => container.querySelector("#request-license form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(submitLicenseRequest).not.toHaveBeenCalled();
  act(() => listeners.get("accountsChanged")?.([consumer1]));
  expect(container.querySelector("#request-license")?.textContent).toContain("License request pending.");
  act(() => container.querySelector("#request-license form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(submitLicenseRequest).not.toHaveBeenCalled();
  act(() => listeners.get("accountsChanged")?.([consumer2]));
  expect(findButton("Submit request")?.disabled).toBe(false);
});

it.each([1, 2])("allows a new request after historical status %s", async (status) => {
  stubMetaMask("0xaa36a7", [consumer1]);
  vi.mocked(readLicenseRequests).mockResolvedValue([{ ...pendingRequest, status }]);
  await renderApp();
  await clickButton("Request License for Data Asset #1");
  expect(container.querySelector("#request-license")?.textContent).not.toContain("Previous request");
  setInput("durationDays", "7");
  await clickButton("Submit request");
  expect(submitLicenseRequest).toHaveBeenCalledTimes(1);
});

it("blocks requesting while request data loads or fails, including an existing selection", async () => {
  stubMetaMask("0xaa36a7", [consumer1]);
  let finishRead!: (requests: typeof pendingRequest[]) => void;
  vi.mocked(readLicenseRequests).mockReturnValueOnce(new Promise((resolve) => { finishRead = resolve; }));
  await renderApp();
  expect(container.textContent).toContain("Loading license requests before");
  expect(findButton("Request License for Data Asset #1")).toBeUndefined();
  await act(async () => finishRead([]));
  await clickButton("Request License for Data Asset #1");
  setInput("durationDays", "7");
  vi.mocked(readLicenseRequests).mockRejectedValueOnce(new Error("RPC failed"));
  await clickButton("License Requests");
  await clickButton("Refresh requests");
  expect(container.textContent).toContain("Could not read license requests");
  await clickButton("Data Assets");
  expect(container.querySelector("#request-license")?.textContent).toContain("License requests are unavailable");
  expect(findButton("Submit request")?.disabled).toBe(true);
  act(() => container.querySelector("#request-license form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(submitLicenseRequest).not.toHaveBeenCalled();
  await followLink('#request-license a[href="#license-requests"]');
  await clickButton("Retry requests");
  await clickButton("Data Assets");
  expect(findButton("Submit request")?.disabled).toBe(false);
});

it("keeps outgoing requests visible during asset failures without claiming incoming requests are empty", async () => {
  stubMetaMask("0xaa36a7", [consumer1]);
  vi.mocked(readAssets).mockRejectedValueOnce(new Error("RPC failed"));
  vi.mocked(readLicenseRequests).mockResolvedValue([pendingRequest]);
  await renderApp();
  await clickButton("License Requests");
  expect(container.querySelector('[aria-labelledby="outgoing-requests-title"]')?.textContent).toContain("Request #1");
  const incoming = container.querySelector('[aria-labelledby="incoming-requests-title"]')!;
  expect(incoming.textContent).toContain("Assets are unavailable");
  expect(incoming.textContent).not.toContain("No incoming requests.");
  await followLink('#license-requests a[href="#data-assets"]');
  expect(document.activeElement?.id).toBe("data-assets");
  await clickButton("Retry read");
  await clickButton("License Requests");
  expect(container.querySelector('[aria-labelledby="incoming-requests-title"]')).toBeNull();
  expect(container.querySelector('[aria-labelledby="outgoing-requests-title"]')?.textContent).toContain("Request #1");
});

it("keeps public assets available and asks disconnected users to connect for personal requests", async () => {
  vi.mocked(readLicenseRequests).mockResolvedValue([pendingRequest]);
  await renderApp();
  expect(container.textContent).toContain("Health and fitness");
  expect(container.textContent).toContain("Connect MetaMask to request a license.");
  await clickButton("License Requests");
  expect(container.textContent).toContain("Connect MetaMask to see your license requests.");
  expect(container.querySelectorAll('[aria-labelledby="license-requests-title"] article')).toHaveLength(0);
});

const grantedLicense: Awaited<ReturnType<typeof readLicenses>>["licenses"][number] = {
  id: 1n, dataAssetId: 1n, recipient: consumer1, purpose: 0, createdAt: 100n, expiresAt: 2000n, accepted: false, revoked: false,
};

it("filters licenses on account switches without extra reads and checks the intended recipient as owner", async () => {
  vi.mocked(readLicenses).mockResolvedValue({ licenses: [grantedLicense], timestamp: 1000n });
  const { listeners } = stubMetaMask("0xaa36a7", [owner]);
  await renderApp();
  await clickButton("Licenses");
  expect(container.querySelector('[aria-labelledby="granted-licenses-title"]')?.textContent).toContain("License #1");
  expect(findButton("Revoke License #1")).toBeDefined();
  expect(findButton("Accept License #1")).toBeUndefined();
  await clickButton("Check validity of License #1");
  expect(readLicenseValidity).toHaveBeenCalledExactlyOnceWith(1n, consumer1);
  expect(container.textContent).toContain("Valid for the specified recipient.");
  await clickButton("Data Assets");
  await clickButton("Licenses");
  expect(container.querySelector("#licenses .validity-positive")?.textContent).toContain("Valid for the specified recipient.");
  expect(readLicenseValidity).toHaveBeenCalledTimes(1);

  act(() => listeners.get("accountsChanged")?.([consumer1]));
  expect(container.querySelector('[aria-labelledby="received-licenses-title"]')?.textContent).toContain("License #1");
  expect(findButton("Accept License #1")).toBeDefined();
  expect(findButton("Revoke License #1")).toBeUndefined();
  act(() => listeners.get("accountsChanged")?.([consumer2]));
  expect(container.textContent).toContain("No licenses associated with this account.");
  expect(readLicenses).toHaveBeenCalledTimes(1);
});

it.each([
  ["awaiting", false, false, 2000n, true],
  ["active", true, false, 2000n, false],
  ["expired", false, false, 1000n, false],
  ["revoked", false, true, 2000n, false],
] as const)("only offers acceptance for an eligible recipient (%s)", async (_state, accepted, revoked, expiresAt, eligible) => {
  vi.mocked(readLicenses).mockResolvedValue({ licenses: [{ ...grantedLicense, accepted, revoked, expiresAt }], timestamp: 1000n });
  stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("Licenses");
  expect(Boolean(findButton("Accept License #1"))).toBe(eligible);
  await clickButton("Data Assets");
  expect(findButton("Request License for Data Asset #1") === undefined).toBe(expiresAt > 1000n && !revoked);
});

it.each([false, true])("permits owner revocation of unaccepted licenses including expired=%s", async (expired) => {
  vi.mocked(readLicenses).mockResolvedValue({ licenses: [{ ...grantedLicense, expiresAt: expired ? 1000n : 2000n }], timestamp: 1000n });
  stubMetaMask("0xaa36a7", [owner]);
  await renderApp();
  await clickButton("Licenses");
  vi.mocked(readLicenses).mockResolvedValue({ licenses: [{ ...grantedLicense, revoked: true }], timestamp: 1000n });
  const revoke = findButton("Revoke License #1")!;
  const warning = document.getElementById(revoke.getAttribute("aria-describedby")!)!;
  expect(warning.textContent).toContain("cannot remove copies already obtained");
  expect(warning.closest("details")).toBeNull();
  await clickButton("Revoke License #1");
  expect(submitLicenseRevocation).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ licenseId: 1n, account: owner }));
  expect(container.textContent).toContain("License revocation confirmed.");
  expect(container.textContent).toContain("Revoked");
  expect(findButton("Revoke License #1")).toBeUndefined();
  expect(readLicenses).toHaveBeenCalledTimes(2);
  expect(readAssets).toHaveBeenCalledTimes(1);
  expect(readLicenseRequests).toHaveBeenCalledTimes(1);
});

it("accepts and refreshes licenses without refreshing requests and retains confirmation if refresh fails", async () => {
  vi.mocked(readLicenses).mockResolvedValue({ licenses: [grantedLicense], timestamp: 1000n });
  stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("Licenses");
  vi.mocked(readLicenses).mockRejectedValueOnce(new Error("RPC failed"));
  await clickButton("Accept License #1");
  expect(submitLicenseAcceptance).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ licenseId: 1n, account: consumer1 }));
  expect(container.textContent).toContain("License acceptance confirmed.");
  expect(container.textContent).toContain("Could not read licenses");
  await clickButton("Data Assets");
  expect(findButton("Request License for Data Asset #1")).toBeUndefined();
  await clickButton("Licenses");
  vi.mocked(readLicenses).mockResolvedValue({ licenses: [{ ...grantedLicense, accepted: true }], timestamp: 1000n });
  await clickButton("Retry licenses");
  expect(container.textContent).toContain("Active");
  expect(container.textContent).toContain("License acceptance confirmed.");
  expect(readLicenseRequests).toHaveBeenCalledTimes(1);
});

it("preserves license fields and releases write controls after declining acceptance", async () => {
  vi.mocked(readLicenses).mockResolvedValue({ licenses: [grantedLicense], timestamp: 1000n });
  vi.mocked(submitLicenseAcceptance).mockRejectedValueOnce(new Error("Transaction declined in MetaMask."));
  stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("Licenses");
  await clickButton("Accept License #1");
  expect(container.textContent).toContain("Transaction declined");
  expect(container.textContent).toContain("Awaiting acceptance");
  expect(findButton("Accept License #1")).toBeDefined();
  const details = container.querySelector<HTMLDetailsElement>("#licenses article details")!;
  await openDetails(details);
  expect(details.querySelector(`a[title="${consumer1}"]`)?.textContent).toBe(consumer1);
  expect(details.textContent).toContain("Granted at1970-01-01 00:01:40 UTC");
  expect(readLicenses).toHaveBeenCalledTimes(1);
});

it("keeps received licenses available during asset read failures and safely displays extreme expiration", async () => {
  vi.mocked(readLicenses).mockResolvedValue({ licenses: [{ ...grantedLicense, expiresAt: maxUint256 }], timestamp: 1000n });
  vi.mocked(readAssets).mockRejectedValueOnce(new Error("RPC failed"));
  stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("Licenses");
  expect(container.querySelector('[aria-labelledby="received-licenses-title"]')?.textContent).toContain("License #1");
  expect(container.querySelector('[aria-labelledby="granted-licenses-title"]')?.textContent).toContain("Assets are unavailable");
  expect(container.textContent).toContain(`Unix timestamp ${maxUint256}`);
  expect(findButton("Accept License #1")).toBeDefined();
});

it("distinguishes false validity and RPC failure and discards an outstanding check after refresh", async () => {
  vi.mocked(readLicenses).mockResolvedValue({ licenses: [grantedLicense], timestamp: 1000n });
  stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("Licenses");
  vi.mocked(readLicenseValidity).mockResolvedValueOnce(false);
  await clickButton("Check validity of License #1");
  expect(container.textContent).toContain("Not valid for the specified recipient.");
  vi.mocked(readLicenseValidity).mockRejectedValueOnce(new Error("RPC failed"));
  await clickButton("Check validity of License #1");
  expect(container.textContent).toContain("Unable to check validity");
  expect(container.textContent).not.toContain("Not valid for the specified recipient.");
  let finishOld!: (valid: boolean) => void;
  vi.mocked(readLicenseValidity).mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
  await clickButton("Check validity of License #1");
  expect(container.textContent).toContain("Checking validity");
  expect(findButton("Check validity of License #1")?.disabled).toBe(true);
  await clickButton("Refresh licenses");
  await clickButton("Check validity of License #1");
  expect(container.textContent).toContain("Valid for the specified recipient.");
  await act(async () => finishOld(false));
  expect(container.textContent).not.toContain("Not valid for the specified recipient.");
  expect(container.textContent).toContain("Valid for the specified recipient.");
});

it("does not enable an already selected request while license data is loading or failed", async () => {
  stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("Request License for Data Asset #1");
  setInput("durationDays", "7");
  let failRead!: (error: Error) => void;
  vi.mocked(readLicenses).mockReturnValueOnce(new Promise((_resolve, reject) => { failRead = reject; }));
  await clickButton("Licenses");
  await clickButton("Refresh licenses");
  await clickButton("Data Assets");
  expect(findButton("Submit request")?.disabled).toBe(true);
  expect(container.querySelector("#request-license")?.textContent).toContain("Loading licenses");
  await act(async () => failRead(new Error("RPC failed")));
  expect(findButton("Submit request")?.disabled).toBe(true);
  act(() => container.querySelector("#request-license form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(submitLicenseRequest).not.toHaveBeenCalled();
  await followLink('#request-license a[href="#licenses"]');
  await clickButton("Retry licenses");
  await clickButton("Data Assets");
  expect(findButton("Submit request")?.disabled).toBe(false);
});

it.each([
  ["recipient", consumer1, "Accept License #1", "Switch MetaMask to Sepolia to accept this license."],
  ["owner", owner, "Revoke License #1", "Switch MetaMask to Sepolia to revoke this license."],
] as const)("keeps an authorized %s action disabled on the wrong network while validity remains available", async (_role, account, action, message) => {
  vi.mocked(readLicenses).mockResolvedValue({ licenses: [grantedLicense], timestamp: 1000n });
  stubMetaMask("0x1", [account]);
  await renderApp();
  await clickButton("Licenses");
  expect(findButton(action)?.disabled).toBe(true);
  expect(container.textContent).toContain(message);
  await clickButton(action);
  expect(submitLicenseAcceptance).not.toHaveBeenCalled();
  expect(submitLicenseRevocation).not.toHaveBeenCalled();
  await clickButton("Check validity of License #1");
  expect(readLicenseValidity).toHaveBeenCalledExactlyOnceWith(1n, consumer1);
  expect(container.querySelector("#licenses .validity-positive")?.textContent).toContain("Valid for the specified recipient.");
  expect(container.querySelector("#licenses a[href='#wallet-panel']")).not.toBeNull();
});

it("keeps owner review controls disabled on the wrong network and hides them for unrelated accounts", async () => {
  vi.mocked(readLicenseRequests).mockResolvedValue([pendingRequest]);
  const { listeners } = stubMetaMask("0x1", [owner]);
  await renderApp();
  await clickButton("License Requests");
  expect(findButton("Approve Request #1")?.disabled).toBe(true);
  expect(findButton("Reject Request #1")?.disabled).toBe(true);
  expect(container.textContent).toContain("Switch MetaMask to Sepolia to review this request.");
  await clickButton("Approve Request #1");
  await clickButton("Reject Request #1");
  expect(submitLicenseReview).not.toHaveBeenCalled();
  act(() => listeners.get("accountsChanged")?.([consumer2]));
  expect(findButton("Approve Request #1")).toBeUndefined();
});

it("uses wallet feedback for a pending chain switch without suggesting a contract transaction", async () => {
  const { request } = stubMetaMask("0x1", [consumer1]);
  await renderApp();
  await clickButton("Register Data Asset");
  await clickButton("Request License for Data Asset #1");
  let finishSwitch!: (value: null) => void;
  request.mockImplementationOnce(() => new Promise((resolve) => { finishSwitch = resolve; }));
  await clickButton("Switch to Sepolia");
  expect(findButton("Register Asset")?.disabled).toBe(true);
  expect(findButton("Submit request")?.disabled).toBe(true);
  expect(container.querySelectorAll('a[href="#transaction-feedback"]')).toHaveLength(0);
  expect(container.querySelector('#request-license a[href="#wallet-panel"]')?.textContent).toBe("Waiting for MetaMask.");
  await followLink('#request-license a[href="#wallet-panel"]');
  expect(document.activeElement?.id).toBe("wallet-panel");
  await clickButton("License Requests");
  expect(findButton("Waiting for MetaMask…")?.disabled).toBe(true);
  await act(async () => finishSwitch(null));
});

it("provides working internal links for pending requests and license eligibility", async () => {
  vi.mocked(readAssets).mockResolvedValue(updatedAssets);
  vi.mocked(readLicenseRequests).mockResolvedValue([pendingRequest]);
  vi.mocked(readLicenses).mockResolvedValue({
    licenses: [{ ...grantedLicense, id: 2n, dataAssetId: 2n }], timestamp: 1000n,
  });
  stubMetaMask("0xaa36a7", [consumer1]);
  // Asset #2 belongs to Consumer 2 in this fixture, so the account can consume it.
  vi.mocked(readAssets).mockResolvedValue({
    ...updatedAssets, assets: [asset, { ...asset, id: 2n, owner: consumer2 }],
  });
  await renderApp();
  expect(container.querySelector('.asset-card a[href="#license-requests"]')?.textContent).toBe("License request pending.");
  expect(container.querySelector('.asset-card a[href="#licenses"]')?.textContent).toBe("A license awaits your acceptance.");
  container.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((link) => {
    const target = container.querySelector(link.getAttribute("href")!);
    expect(target).not.toBeNull();
    expect(target?.getAttribute("tabindex")).toBe("-1");
  });
  await followLink('.asset-card a[href="#license-requests"]');
  expect(findButton("License Requests")?.getAttribute("aria-selected")).toBe("true");
  expect(document.activeElement?.id).toBe("license-requests");
  await clickButton("Data Assets");
  await followLink('.asset-card a[href="#licenses"]');
  expect(findButton("Licenses")?.getAttribute("aria-selected")).toBe("true");
  expect(document.activeElement?.id).toBe("licenses");
  expect(readLicenseRequests).toHaveBeenCalledTimes(1);
  expect(readLicenses).toHaveBeenCalledTimes(1);
});

it("keeps eligibility navigation consistent in an existing selection and avoids owner network advice", async () => {
  const { listeners } = stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("Request License for Data Asset #1");
  vi.mocked(readLicenses).mockResolvedValue({ licenses: [grantedLicense], timestamp: 1000n });
  await clickButton("Licenses");
  await clickButton("Refresh licenses");
  await clickButton("Data Assets");
  expect(container.querySelector('#request-license a[href="#licenses"]')?.textContent).toBe("A license awaits your acceptance.");
  act(() => {
    listeners.get("accountsChanged")?.([owner]);
    listeners.get("chainChanged")?.("0x1");
  });
  const form = container.querySelector("#request-license")!;
  expect(form.textContent).toContain("You own this asset.");
  expect(form.textContent).not.toContain("Switch MetaMask");
  expect(findButton("Submit request")?.disabled).toBe(true);
});

it("shows overall empty states and defers personal read failures until a wallet connects", async () => {
  vi.mocked(readLicenses).mockRejectedValueOnce(new Error("RPC failed"));
  const { listeners } = stubMetaMask("0xaa36a7");
  await renderApp();
  await clickButton("Licenses");
  expect(container.querySelector("#licenses")?.textContent).toContain("Connect MetaMask");
  expect(container.querySelector("#licenses")?.textContent).not.toContain("Could not read");
  act(() => listeners.get("accountsChanged")?.([consumer1]));
  expect(container.querySelector("#licenses")?.textContent).toContain("Could not read licenses");
  await clickButton("License Requests");
  expect(container.querySelector("#license-requests")?.textContent).toContain("No license requests associated with this account.");
  await clickButton("Licenses");
  await clickButton("Retry licenses");
  expect(container.querySelector("#licenses")?.textContent).toContain("No licenses associated with this account.");
});

it("displays the retrieved timestamp and uses distinct expired and awaiting badges", async () => {
  vi.mocked(readLicenses).mockResolvedValue({ licenses: [
    grantedLicense, { ...grantedLicense, id: 2n, expiresAt: 1000n },
  ], timestamp: 1000n });
  stubMetaMask("0xaa36a7", [consumer1]);
  await renderApp();
  await clickButton("Licenses");
  expect(container.querySelector("#licenses")?.textContent).toContain("Retrieved block timestamp: 1970-01-01 00:16:40 UTC");
  const badges = container.querySelectorAll("#licenses .badge");
  expect(badges[0]?.textContent).toBe("Awaiting acceptance");
  expect(badges[0]?.classList.contains("badge-warning")).toBe(true);
  expect(badges[1]?.textContent).toBe("Expired");
  expect(badges[1]?.classList.contains("badge-neutral")).toBe(true);
  vi.mocked(readLicenseValidity).mockResolvedValueOnce(false);
  await clickButton("Check validity of License #1");
  expect(container.querySelector("#licenses .validity-neutral")?.textContent).toContain("Not valid");
  vi.mocked(readLicenseValidity).mockRejectedValueOnce(new Error("RPC failed"));
  await clickButton("Check validity of License #1");
  expect(container.querySelector("#licenses .validity-result.error")?.textContent).toContain("Unable to check validity");
  expect(container.querySelector("#licenses .validity-neutral")).toBeNull();
});

it("offers recovery to Sepolia after a connected wallet's chain read fails", async () => {
  const { request, listeners } = stubMetaMask("0xaa36a7", [owner]);
  request.mockResolvedValueOnce([owner]).mockRejectedValueOnce(new Error("Chain ID unavailable"));
  await renderApp();
  await clickButton("Register Data Asset");

  expect(container.querySelector(".wallet-details dd a")?.getAttribute("title")).toBe(owner);
  expect(container.querySelector(".wallet-panel")?.textContent).toContain("Network unknown");
  expect(findButton("Switch to Sepolia")?.disabled).toBe(false);
  expect(findButton("Register Asset")?.disabled).toBe(true);

  act(() => listeners.get("accountsChanged")?.([]));
  expect(findButton("Switch to Sepolia")).toBeUndefined();
  expect(findButton("Connect MetaMask")).toBeDefined();

  act(() => listeners.get("accountsChanged")?.([owner]));
  await clickButton("Switch to Sepolia");
  expect(request).toHaveBeenCalledWith({
    method: "wallet_switchEthereumChain",
    params: [{ chainId: "0xaa36a7" }],
  });
  expect(container.querySelector(".wallet-panel")?.textContent).not.toContain("Network unknown");
  expect(findButton("Switch to Sepolia")).toBeUndefined();
  expect(findButton("Register Asset")?.disabled).toBe(false);
});

it("identifies only the initiating license while keeping other writes locked and restores them on wallet cancellation", async () => {
  vi.mocked(readLicenses).mockResolvedValue({
    timestamp: 1000n, licenses: [grantedLicense, { ...grantedLicense, id: 2n }],
  });
  let cancel!: (error: Error) => void;
  vi.mocked(submitLicenseRevocation).mockImplementationOnce(({ onWalletConfirmation }) => {
    onWalletConfirmation();
    return new Promise((_resolve, reject) => { cancel = reject; });
  });
  const { listeners } = stubMetaMask("0xaa36a7", [owner]);
  await renderApp();
  await clickButton("Licenses");
  await clickButton("Revoke License #2");
  const licenseCard = (id: number) => findButton(`Revoke License #${id}`)!.closest("article")!;
  expect(findButton("Revoke License #1")?.disabled).toBe(true);
  expect(findButton("Revoke License #2")?.disabled).toBe(true);
  expect(licenseCard(1).textContent).toContain("Another transaction is in progress.");
  expect(licenseCard(1).textContent).not.toContain("Waiting for MetaMask");
  expect(licenseCard(2).textContent).toContain("Revoking License #2 · Waiting for MetaMask.");
  await clickButton("Data Assets");
  await clickButton("Register Data Asset");
  expect(findButton("Register Asset")?.disabled).toBe(true);
  expect(container.querySelector(".registration-panel")?.textContent).toContain("Another transaction is in progress.");
  await followLink('#register-asset a[href="#transaction-feedback"]');
  expect(document.activeElement?.id).toBe("transaction-feedback");
  await clickButton("Licenses");
  await clickButton("Check validity of License #1");
  expect(readLicenseValidity).toHaveBeenCalledExactlyOnceWith(1n, consumer1);
  act(() => listeners.get("accountsChanged")?.([consumer1]));
  const received = findButton("Accept License #2")!.closest("article")!;
  expect(received.textContent).toContain("Another transaction is in progress.");
  expect(received.textContent).not.toContain("Waiting for MetaMask");
  expect(container.querySelector("#transaction-feedback")?.textContent).toContain("Initiating accountOwner");
  act(() => listeners.get("accountsChanged")?.([owner]));
  await act(async () => cancel(new Error("Transaction declined in MetaMask.")));
  expect(findButton("Revoke License #1")?.disabled).toBe(false);
  expect(findButton("Revoke License #2")?.disabled).toBe(false);
  expect(container.textContent).toContain("Transaction declined in MetaMask.");
  expect(readLicenses).toHaveBeenCalledTimes(1);
});

it.each([
  ["Approve", "Approving"],
  ["Reject", "Rejecting"],
] as const)("identifies %s on its request card with one specific message", async (action, operation) => {
  vi.mocked(readLicenseRequests).mockResolvedValue([pendingRequest, { ...pendingRequest, id: 2n }]);
  let cancel!: (error: Error) => void;
  vi.mocked(submitLicenseReview).mockImplementationOnce(({ onWalletConfirmation }) => {
    onWalletConfirmation();
    return new Promise((_resolve, reject) => { cancel = reject; });
  });
  stubMetaMask("0xaa36a7", [owner]);
  await renderApp();
  await clickButton("License Requests");
  await clickButton(`${action} Request #2`);
  const first = findButton("Approve Request #1")!.closest("article")!;
  const second = findButton("Approve Request #2")!.closest("article")!;
  expect(first.textContent).toContain("Another transaction is in progress.");
  expect(first.textContent).not.toContain("Waiting for MetaMask");
  expect(second.textContent).toContain(`${operation} Request #2 · Waiting for MetaMask.`);
  expect(second.querySelectorAll('a[href="#transaction-feedback"]')).toHaveLength(1);
  expect(findButton("Approve Request #2")?.disabled).toBe(true);
  expect(findButton("Reject Request #2")?.disabled).toBe(true);
  await act(async () => cancel(new Error("Transaction declined in MetaMask.")));
  expect(findButton("Approve Request #2")?.disabled).toBe(false);
});

it("keeps acknowledgement guidance on all affected licenses after confirmation becomes unverified", async () => {
  vi.mocked(readLicenses).mockResolvedValue({
    timestamp: 1000n, licenses: [grantedLicense, { ...grantedLicense, id: 2n }],
  });
  vi.mocked(confirmContractTransaction).mockRejectedValueOnce(new Error("Receipt unavailable"));
  stubMetaMask("0xaa36a7", [owner]);
  await renderApp();
  await clickButton("Licenses");
  await clickButton("Revoke License #2");
  for (const id of [1, 2]) {
    const button = findButton(`Revoke License #${id}`)!;
    expect(button.disabled).toBe(true);
    expect(button.closest("article")?.textContent).toContain("Check and acknowledge the unconfirmed transaction");
    expect(button.closest("article")?.textContent).not.toContain("Another transaction is in progress.");
  }
  expect(findButton("Check validity of License #1")?.disabled).toBe(false);
  await clickButton("I’ve checked the transaction");
  expect(findButton("Revoke License #1")?.disabled).toBe(false);
  expect(submitLicenseRevocation).toHaveBeenCalledTimes(1);
});

const accessLicense = { ...grantedLicense, accepted: true };
const challengeId = "a".repeat(64);
const challengeMessage = "Personal Data Licensing Wallet\nExact challenge for Päev   ";
const challengeResponse = (id = challengeId) => Response.json({
  challengeId: id, message: challengeMessage, expiresAt: "2026-11-30T21:40:00.000Z",
}, { status: 201 });
const datasetResponse = () => new Response(new Uint8Array([0x00, 0xff]), {
  headers: { "Content-Type": "application/octet-stream", "Content-Disposition": 'attachment; filename="test.json"' },
});

function stubDownload() {
  const createObjectURL = vi.fn(() => "blob:dataset");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = createObjectURL;
    static revokeObjectURL = revokeObjectURL;
  });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  return { createObjectURL, click };
}

it("offers dataset access only for active received licenses and requires Sepolia", async () => {
  vi.mocked(readLicenses).mockResolvedValue({ timestamp: 1000n, licenses: [
    accessLicense, { ...accessLicense, id: 2n, revoked: true }, { ...grantedLicense, id: 3n },
    { ...accessLicense, id: 4n, expiresAt: 1000n },
  ] });
  const { listeners, request } = stubMetaMask("0x1", [owner]);
  await renderApp();
  await clickButton("Licenses");
  expect(findButton("Access Dataset for License #1")).toBeUndefined();

  act(() => listeners.get("accountsChanged")?.([consumer1]));
  expect(findButton("Access Dataset for License #1")?.disabled).toBe(true);
  expect(container.textContent).toContain("Switch MetaMask to Sepolia to access the dataset.");
  for (const id of [2, 3, 4]) expect(findButton(`Access Dataset for License #${id}`)).toBeUndefined();

  let finishSwitch!: (value: null) => void;
  request.mockImplementationOnce(() => new Promise((resolve) => { finishSwitch = resolve; }));
  await clickButton("Switch to Sepolia");
  act(() => listeners.get("chainChanged")?.("0xaa36a7"));
  expect(findButton("Access Dataset for License #1")?.disabled).toBe(true);
  await act(async () => finishSwitch(null));
  expect(findButton("Access Dataset for License #1")?.disabled).toBe(false);
});

it("signs the exact challenge with the initiating account and starts the binary download", async () => {
  vi.mocked(readLicenses).mockResolvedValue({ timestamp: 1000n, licenses: [{ ...accessLicense, id: maxUint256 }] });
  const signature = `0x${"11".repeat(65)}`;
  const { request } = stubMetaMask("0xaa36a7", [consumer1]);
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(challengeResponse()).mockResolvedValueOnce(datasetResponse());
  vi.stubGlobal("fetch", fetch);
  const { click, createObjectURL } = stubDownload();
  try {
    await renderApp();
    await clickButton("Licenses");
    await clickButton(`Access Dataset for License #${maxUint256}`);

    expect(fetch).toHaveBeenNthCalledWith(1, "/api/auth/challenge", expect.objectContaining({
      method: "POST", body: JSON.stringify({ licenseId: maxUint256.toString(), address: consumer1 }),
    }));
    expect(request.mock.calls.map(([call]) => call).filter(({ method }) => method === "personal_sign"))
      .toEqual([{ method: "personal_sign", params: [stringToHex(challengeMessage), consumer1] }]);
    expect(fetch).toHaveBeenNthCalledWith(2, `/api/licenses/${maxUint256}/dataset`, expect.objectContaining({
      method: "POST", body: JSON.stringify({ challengeId, signature }),
    }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("Download initiated.");
    expect(findButton(`Access Dataset for License #${maxUint256}`)?.disabled).toBe(false);
    expect(submitAssetRegistration).not.toHaveBeenCalled();
  } finally {
    click.mockRestore();
  }
});

it("blocks duplicate access and competing wallet actions until an invalidated signature prompt settles", async () => {
  vi.useFakeTimers();
  vi.mocked(readLicenses).mockResolvedValue({ timestamp: 1000n, licenses: [accessLicense, { ...accessLicense, id: 2n }] });
  let finishSignature!: (value: string) => void;
  const sign = vi.fn(() => new Promise<string>((resolve) => { finishSignature = resolve; }));
  const { listeners, request } = stubMetaMask("0xaa36a7", [consumer1], sign);
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(challengeResponse());
  vi.stubGlobal("fetch", fetch);
  await renderApp();
  await clickButton("Licenses");

  const first = findButton("Access Dataset for License #1")!;
  const second = findButton("Access Dataset for License #2")!;
  await act(async () => { first.click(); second.click(); });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(sign).toHaveBeenCalledTimes(1);
  expect(second.disabled).toBe(true);
  expect(first.closest("article")?.textContent).toContain("Waiting for your signature in MetaMask…");
  expect(second.closest("article")?.textContent).not.toContain("Waiting for your signature in MetaMask…");
  await clickButton("Data Assets");
  await clickButton("Register Data Asset");
  expect(findButton("Register Asset")?.disabled).toBe(true);
  expect(container.querySelector("#wallet-panel [role='status']")?.textContent).toContain("Dataset access is in progress.");
  await followLink('#register-asset a[href="#licenses"]');
  expect(document.activeElement?.id).toBe("licenses");

  act(() => listeners.get("accountsChanged")?.([]));
  expect(findButton("Access Dataset for License #1")).toBeUndefined();
  expect(findButton("Connect MetaMask")?.disabled).toBe(true);
  expect(container.querySelector("#wallet-panel [role='status']")?.textContent).toContain("Dataset access is in progress.");
  await act(async () => { await vi.advanceTimersByTimeAsync(100_000); });
  expect(findButton("Connect MetaMask")?.disabled).toBe(true);
  act(() => listeners.get("accountsChanged")?.([consumer1]));
  expect(findButton("Access Dataset for License #1")?.disabled).toBe(true);
  await act(async () => finishSignature(`0x${"11".repeat(65)}`));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(container.textContent).toContain("The MetaMask account or network changed.");
  expect(container.querySelector("#wallet-panel [role='status']")).toBeNull();
  expect(findButton("Access Dataset for License #1")?.disabled).toBe(false);

  act(() => listeners.get("chainChanged")?.("0x1"));
  await clickButton("Switch to Sepolia");
  expect(request).toHaveBeenCalledWith(expect.objectContaining({ method: "wallet_switchEthereumChain" }));
});

it("discards a late dataset response after switching networks and back", async () => {
  vi.mocked(readLicenses).mockResolvedValue({ timestamp: 1000n, licenses: [accessLicense] });
  const { listeners } = stubMetaMask("0xaa36a7", [consumer1]);
  let finishDataset!: (response: Response) => void;
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(challengeResponse())
    .mockImplementationOnce(() => new Promise((resolve) => { finishDataset = resolve; }));
  vi.stubGlobal("fetch", fetch);
  await renderApp();
  await clickButton("Licenses");
  await clickButton("Access Dataset for License #1");
  expect(container.textContent).toContain("Requesting the dataset…");
  const signal = fetch.mock.calls[1]?.[1]?.signal;

  act(() => {
    listeners.get("chainChanged")?.("0x1");
    listeners.get("chainChanged")?.("0xaa36a7");
  });
  expect(signal?.aborted).toBe(true);
  const response = datasetResponse();
  const blob = vi.spyOn(response, "blob");
  const { click, createObjectURL } = stubDownload();
  try {
    await act(async () => finishDataset(response));
    expect(blob).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
    expect(container.textContent).toContain("The MetaMask account or network changed.");
    await clickButton("Data Assets");
    await clickButton("Register Data Asset");
    expect(findButton("Register Asset")?.disabled).toBe(false);
  } finally {
    click.mockRestore();
  }
});

it("reports MetaMask rejection and retries with a fresh challenge after the guard releases", async () => {
  vi.mocked(readLicenses).mockResolvedValue({ timestamp: 1000n, licenses: [accessLicense] });
  const sign = vi.fn(async () => `0x${"11".repeat(65)}`)
    .mockRejectedValueOnce(Object.assign(new Error("Private wallet error"), { code: 4001 }));
  stubMetaMask("0xaa36a7", [consumer1], sign);
  const newChallengeId = "b".repeat(64);
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(challengeResponse())
    .mockResolvedValueOnce(challengeResponse(newChallengeId))
    .mockResolvedValueOnce(Response.json({ error: "dataset_not_found" }, { status: 404 }));
  vi.stubGlobal("fetch", fetch);
  await renderApp();
  await clickButton("Licenses");

  await clickButton("Access Dataset for License #1");
  expect(container.textContent).toContain("Dataset access signature declined in MetaMask.");
  expect(container.textContent).not.toContain("Private wallet error");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(findButton("Access Dataset for License #1")?.disabled).toBe(false);

  await clickButton("Access Dataset for License #1");
  expect(fetch.mock.calls.map(([path]) => path)).toEqual([
    "/api/auth/challenge", "/api/auth/challenge", "/api/licenses/1/dataset",
  ]);
  expect(JSON.parse(String(fetch.mock.calls[2]?.[1]?.body))).toEqual({ challengeId: newChallengeId, signature: `0x${"11".repeat(65)}` });
  expect(container.textContent).toContain("No dataset is available for this license.");
  await clickButton("Data Assets");
  await clickButton("Register Data Asset");
  expect(findButton("Register Asset")?.disabled).toBe(false);
});

it("keeps dataset access unavailable during transaction approval and until an unconfirmed transaction is acknowledged", async () => {
  vi.mocked(readLicenses).mockResolvedValue({ timestamp: 1000n, licenses: [accessLicense] });
  let finishSubmission!: (hash: typeof transactionHash) => void;
  vi.mocked(submitAssetRegistration).mockImplementationOnce(({ onWalletConfirmation }) => {
    onWalletConfirmation();
    return new Promise((resolve) => { finishSubmission = resolve; });
  });
  vi.mocked(confirmContractTransaction).mockRejectedValueOnce(new Error("Receipt unavailable"));
  const { request } = stubMetaMask("0xaa36a7", [consumer1]);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await renderApp();
  await clickButton("Register Data Asset");
  setInput("category", "Sample");
  setInput("dataHash", newHash);
  await clickButton("Register Asset");

  await clickButton("Licenses");
  expect(findButton("Access Dataset for License #1")?.disabled).toBe(true);
  await clickButton("Access Dataset for License #1");
  expect(fetch).not.toHaveBeenCalled();
  await act(async () => finishSubmission(transactionHash));
  expect(findButton("Access Dataset for License #1")?.disabled).toBe(true);
  expect(request.mock.calls.some(([{ method }]) => method === "personal_sign")).toBe(false);
  await clickButton("I’ve checked the transaction");
  expect(findButton("Access Dataset for License #1")?.disabled).toBe(false);
});

it.each([
  { stage: "challenge", deadline: 15_000, message: "The dataset challenge request timed out." },
  { stage: "dataset body", deadline: 90_000, message: "The dataset request timed out." },
])("releases the wallet guard when the $stage times out", async ({ stage, deadline, message }) => {
  vi.useFakeTimers();
  vi.mocked(readLicenses).mockResolvedValue({ timestamp: 1000n, licenses: [accessLicense] });
  stubMetaMask("0xaa36a7", [consumer1]);
  const untilAborted = (signal: AbortSignal) => new Promise<never>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  const fetch = vi.fn<typeof globalThis.fetch>();
  if (stage === "challenge") {
    fetch.mockImplementationOnce((_path, options) => untilAborted(options!.signal!));
  } else {
    fetch.mockResolvedValueOnce(challengeResponse()).mockImplementationOnce(async (_path, options) => {
      const response = datasetResponse();
      vi.spyOn(response, "blob").mockImplementation(() => untilAborted(options!.signal!));
      return response;
    });
  }
  vi.stubGlobal("fetch", fetch);
  await renderApp();
  await clickButton("Licenses");
  await clickButton("Access Dataset for License #1");
  const signal = fetch.mock.lastCall?.[1]?.signal;

  await act(async () => { await vi.advanceTimersByTimeAsync(deadline - 1); });
  expect(signal?.aborted).toBe(false);
  await clickButton("Data Assets");
  await clickButton("Register Data Asset");
  expect(findButton("Register Asset")?.disabled).toBe(true);

  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(signal?.aborted).toBe(true);
  await clickButton("Licenses");
  expect(container.textContent).toContain(message);
  expect(container.querySelector("#wallet-panel [role='status']")).toBeNull();
  expect(findButton("Access Dataset for License #1")?.disabled).toBe(false);

  await clickButton("Data Assets");
  setInput("category", "Sample");
  setInput("dataHash", newHash);
  await clickButton("Register Asset");
  expect(submitAssetRegistration).toHaveBeenCalledTimes(1);
});

it("keeps MetaMask closed when the challenge response is malformed and allows a retry", async () => {
  vi.mocked(readLicenses).mockResolvedValue({ timestamp: 1000n, licenses: [accessLicense] });
  const { request } = stubMetaMask("0xaa36a7", [consumer1]);
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(Response.json({ challengeId }, { status: 201 }));
  vi.stubGlobal("fetch", fetch);
  await renderApp();
  await clickButton("Licenses");
  await clickButton("Access Dataset for License #1");

  expect(request.mock.calls.some(([{ method }]) => method === "personal_sign")).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(container.textContent).toContain("The dataset service returned an unexpected response.");
  expect(findButton("Access Dataset for License #1")?.disabled).toBe(false);
});
