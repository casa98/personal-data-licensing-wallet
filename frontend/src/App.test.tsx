// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAddress, maxUint256 } from "viem";
import App from "./App";
import { readAssets, readLicenseRequests } from "./blockchain/contractReads";
import {
  confirmContractTransaction, submitAssetRegistration, submitLicenseRequest, submitLicenseReview,
} from "./blockchain/contractWrites";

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
const pendingRequest = {
  id: 1n, dataAssetId: 1n, requester: consumer1, purpose: 0, requestedDuration: 604_800n,
  status: 0, createdAt: asset.createdAt,
} as const;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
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
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

async function renderApp() {
  await act(async () => root.render(<App />));
}

function findButton(label: string) {
  return Array.from(container.querySelectorAll("button")).find(
    (element) => element.textContent?.trim() === label || element.getAttribute("aria-label") === label,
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
  vi.mocked(confirmContractTransaction).mockImplementation(async (_hash, onHashChanged) => {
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
  vi.mocked(confirmContractTransaction).mockResolvedValue({ ...confirmation, status: "reverted" });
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
  vi.mocked(confirmContractTransaction).mockRejectedValueOnce(new Error("Timed out"));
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

it("shows outgoing license requests, resolves known assets, and supports retry", async () => {
  stubMetaMask("0xaa36a7", [consumer1]);
  vi.mocked(readLicenseRequests).mockRejectedValueOnce(new Error("RPC unavailable")).mockResolvedValue([
    pendingRequest,
    { ...pendingRequest, id: 2n, dataAssetId: 99n, purpose: 2, status: 1, requestedDuration: 90n },
  ]);
  await renderApp();

  expect(container.textContent).toContain("Could not read license requests");
  await clickButton("Retry requests");
  const requests = container.querySelector('[aria-labelledby="license-requests-title"]')!;
  expect(requests.textContent).toContain("Data Asset #1 · Health and fitness");
  expect(requests.querySelector(`a[title="${consumer1}"]`)?.textContent).toBe("0xc52f…De71");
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
  expect(findButton("Submit request")?.disabled).toBe(true);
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
  expect(container.textContent).toContain("PENDING");
  expect(readAssets).toHaveBeenCalledTimes(1);
  expect(readLicenseRequests).toHaveBeenCalledTimes(2);
  expect(container.querySelector<HTMLInputElement>('input[name="durationDays"]')?.value).toBe("");
  expect(purpose.value).toBe("0");
  expect(findButton("Submit request")?.disabled).toBe(true);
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
});

it("keeps a review confirmed if the list refresh fails", async () => {
  stubMetaMask("0xaa36a7", [owner]);
  vi.mocked(readLicenseRequests).mockResolvedValue([pendingRequest]);
  await renderApp();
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
  await clickButton("Request License for Data Asset #1");
  setInput("durationDays", "7");
  await clickButton("Submit request");
  expect(container.textContent).toContain("Waiting for Sepolia confirmation");

  act(() => listeners.get("accountsChanged")?.([owner]));
  act(() => listeners.get("chainChanged")?.("0x1"));
  act(() => listeners.get("chainChanged")?.("0xaa36a7"));
  expect(findButton("Register Asset")?.disabled).toBe(true);
  expect(findButton("Submit request")?.disabled).toBe(true);
  expect(findButton("Approve Request #1")).toBeUndefined();

  await act(async () => failConfirmation(new Error("Timed out")));
  expect(container.textContent).toContain("Could not verify confirmation");
  expect(container.querySelector(`a[href$="/tx/${transactionHash}"]`)).not.toBeNull();
  expect(findButton("Register Asset")?.disabled).toBe(true);
  expect(findButton("Approve Request #1")).toBeUndefined();

  await clickButton("I’ve checked the transaction");
  expect(findButton("Register Asset")?.disabled).toBe(false);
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
  await clickButton(`${action} Request #1`);
  expect(container.textContent).toContain("PENDING");
  expect(container.textContent).toContain("Transaction declined in MetaMask.");
  expect(findButton("Approve Request #1")).toBeDefined();
  expect(findButton("Register Asset")?.disabled).toBe(false);
  expect(readLicenseRequests).toHaveBeenCalledTimes(1);
});

it("opens all explorer links in a separate tab and preserves full-address copying", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  stubMetaMask("0xaa36a7", [owner]);
  vi.mocked(readLicenseRequests).mockResolvedValue([pendingRequest]);
  await renderApp();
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
  const incoming = () => container.querySelector('[aria-labelledby="incoming-requests-title"]')!;
  const outgoing = () => container.querySelector('[aria-labelledby="outgoing-requests-title"]')!;
  expect(incoming().textContent).toContain("Request #2");
  expect(incoming().textContent).toContain("APPROVED");
  expect(outgoing().textContent).toContain("Request #1");
  expect(outgoing().textContent).toContain("REJECTED");
  expect(findButton("Request License for Data Asset #2")).toBeUndefined();
  expect(findButton("Request License for Data Asset #1")).toBeUndefined();

  act(() => listeners.get("accountsChanged")?.([otherAccount]));
  expect(incoming()).toBeNull();
  expect(outgoing()).toBeNull();
  expect(container.querySelectorAll('[aria-labelledby="license-requests-title"] article')).toHaveLength(0);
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
  if (status === 1) expect(container.querySelector("#request-license")?.textContent).toContain("Previous request has been approved.");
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
  await clickButton("Refresh requests");
  expect(container.textContent).toContain("Could not read license requests");
  expect(container.querySelector("#request-license")?.textContent).toContain("License requests are unavailable");
  expect(findButton("Submit request")?.disabled).toBe(true);
  act(() => container.querySelector("#request-license form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(submitLicenseRequest).not.toHaveBeenCalled();
  await clickButton("Retry requests");
  expect(findButton("Submit request")?.disabled).toBe(false);
});

it("keeps outgoing requests visible during asset failures without claiming incoming requests are empty", async () => {
  stubMetaMask("0xaa36a7", [consumer1]);
  vi.mocked(readAssets).mockRejectedValueOnce(new Error("RPC failed"));
  vi.mocked(readLicenseRequests).mockResolvedValue([pendingRequest]);
  await renderApp();
  expect(container.querySelector('[aria-labelledby="outgoing-requests-title"]')?.textContent).toContain("Request #1");
  const incoming = container.querySelector('[aria-labelledby="incoming-requests-title"]')!;
  expect(incoming.textContent).toContain("Assets are unavailable");
  expect(incoming.textContent).not.toContain("No incoming requests.");
  await clickButton("Retry read");
  expect(container.querySelector('[aria-labelledby="incoming-requests-title"]')).toBeNull();
  expect(container.querySelector('[aria-labelledby="outgoing-requests-title"]')?.textContent).toContain("Request #1");
});

it("keeps public assets available and asks disconnected users to connect for personal requests", async () => {
  vi.mocked(readLicenseRequests).mockResolvedValue([pendingRequest]);
  await renderApp();
  expect(container.textContent).toContain("Health and fitness");
  expect(container.textContent).toContain("Connect MetaMask to request a license.");
  expect(container.textContent).toContain("Connect MetaMask to see your license requests.");
  expect(container.querySelectorAll('[aria-labelledby="license-requests-title"] article')).toHaveLength(0);
});
