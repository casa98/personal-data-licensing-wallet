// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AuditHistoryPanel } from "./AuditHistoryPanel";
import { AuditRangeError, readAuditHistory } from "./blockchain/auditHistory";
import type { AuditEvent } from "./blockchain/auditHistory";
import { explorerAddressUrl, explorerTransactionUrl } from "./blockchain/config";

vi.mock("./blockchain/auditHistory", async (importOriginal) => ({
  ...await importOriginal<typeof import("./blockchain/auditHistory")>(),
  readAuditHistory: vi.fn(),
}));

const history = { fromBlock: 12_238_632n, toBlock: 12_239_631n, events: [] };
const transactionHash = `0x${"ab".repeat(32)}` as const;
const dataHash = `0x${"cd".repeat(32)}` as const;
const account = "0x9c515538F6Edc2cd15d0ff753C3b83296572707B";
const metadata = { blockNumber: 12_239_200n, transactionHash };
const events: AuditEvent[] = [
  { ...metadata, logIndex: 6n, eventName: "LicenseRevoked", args: { licenseId: 2n, owner: account } },
  { ...metadata, logIndex: 5n, eventName: "LicenseAccepted", args: { licenseId: 2n, recipient: account } },
  { ...metadata, logIndex: 4n, eventName: "LicenseGranted", args: { licenseId: 2n, requestId: 3n, dataAssetId: 8n, recipient: account, purpose: 1, expiresAt: 2_000n } },
  { ...metadata, logIndex: 3n, eventName: "LicenseRequestReviewed", args: { requestId: 3n, status: 1 } },
  { ...metadata, logIndex: 2n, eventName: "LicenseRequestReviewed", args: { requestId: 1n, status: 2 } },
  { ...metadata, logIndex: 1n, eventName: "LicenseRequested", args: { requestId: 3n, dataAssetId: 8n, requester: account, purpose: 2, requestedDuration: 135n } },
  { ...metadata, logIndex: 0n, eventName: "DataAssetRegistered", args: { id: 8n, owner: account, dataHash, category: "Sleep and activity" } },
];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(readAuditHistory).mockReset().mockResolvedValue(history);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function render() {
  await act(async () => root.render(<AuditHistoryPanel />));
}

function input(name: string) {
  return container.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
}

function setInput(name: string, value: string) {
  act(() => {
    const element = input(name);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function click(label: string) {
  const button = [...container.querySelectorAll("button")].find((element) => element.textContent === label);
  expect(button).toBeDefined();
  await act(async () => button?.click());
}

it("shows loading followed by an empty result for the retrieved range", async () => {
  let resolveRead!: (value: typeof history) => void;
  vi.mocked(readAuditHistory).mockReturnValueOnce(new Promise((resolve) => { resolveRead = resolve; }));
  await render();
  expect(container.querySelector("[role=status]")?.textContent).toBe("Loading audit history…");
  await act(async () => resolveRead(history));
  expect(container.textContent).toContain("Retrieved blocks 12238632–12239631 (inclusive).");
  expect(container.textContent).toContain("No contract events were found in this block range.");
  expect(readAuditHistory).toHaveBeenCalledWith(undefined);
});

it("preserves each historical event and links both approval and grant to their transaction", async () => {
  vi.mocked(readAuditHistory).mockResolvedValue({ ...history, events });
  await render();
  const rows = [...container.querySelectorAll("li")];
  expect(rows.map((row) => row.querySelector("h3")?.textContent)).toEqual([
    "License revoked", "License accepted", "License granted", "Request approved", "Request rejected", "License requested", "Data asset registered",
  ]);
  expect(rows.every((row) => row.textContent?.includes("Block 12239200"))).toBe(true);
  expect(rows[2]?.textContent).toContain("License#2Request#3Data asset#8");
  const disclosures = [...container.querySelectorAll<HTMLDetailsElement>("li details")];
  expect(disclosures).toHaveLength(5);
  for (const disclosure of disclosures) {
    expect(disclosure.open).toBe(false);
    await act(async () => disclosure.querySelector("summary")!.click());
    expect(disclosure.open).toBe(true);
  }
  expect(rows[2]?.querySelector("details")?.textContent).toContain("Educational");
  expect(rows[2]?.querySelector("details")?.textContent).toContain("1970-01-01 00:33:20 UTC");
  expect(rows[5]?.querySelector("details")?.textContent).toContain("Commercial");
  expect(rows[5]?.querySelector("details")?.textContent).toContain("135 seconds");
  expect(rows[6]?.querySelector("details")?.textContent).toContain("Sleep and activity");
  expect(rows[6]?.querySelector("details")?.textContent).toContain(dataHash);
  expect(rows[1]?.querySelector(`details a[href="${explorerAddressUrl}${account}"]`)).not.toBeNull();
  for (const row of rows) {
    expect(row.querySelector(`a[href="${explorerTransactionUrl}${transactionHash}"]`)?.getAttribute("target")).toBe("_blank");
  }
});

it("associates a range error with its input", async () => {
  await render();
  vi.mocked(readAuditHistory).mockRejectedValueOnce(new AuditRangeError("toBlock", "To block must be a whole block number."));
  setInput("fromBlock", "12239100");
  setInput("toBlock", "wrong");
  await click("Load range");
  expect(input("toBlock").getAttribute("aria-invalid")).toBe("true");
  expect(container.querySelector("#audit-range-error")?.textContent).toBe("To block must be a whole block number.");
  expect(container.textContent).not.toContain("Retrieved blocks");

  setInput("toBlock", "12239400");
  expect(input("toBlock").hasAttribute("aria-invalid")).toBe(false);
  expect(input("toBlock").getAttribute("aria-describedby")).toBe("audit-range-help");
  expect(container.querySelector("#audit-range-error")).toBeNull();
});

it("hides asynchronous range validation feedback when either draft bound differs from the submitted range", async () => {
  await render();
  const fields = { fromBlock: "12239100", toBlock: "12239400" };
  const error = new AuditRangeError("toBlock", "To block must be at or before the latest Sepolia block.");
  let rejectRead!: (reason: AuditRangeError) => void;
  vi.mocked(readAuditHistory).mockReturnValueOnce(new Promise((_resolve, reject) => { rejectRead = reject; }));
  setInput("fromBlock", fields.fromBlock);
  setInput("toBlock", fields.toBlock);
  await click("Load range");

  setInput("fromBlock", "12239200");
  await act(async () => rejectRead(error));
  expect(input("toBlock").hasAttribute("aria-invalid")).toBe(false);
  expect(container.querySelector("#audit-range-error")).toBeNull();

  setInput("fromBlock", fields.fromBlock);
  expect(input("toBlock").getAttribute("aria-invalid")).toBe("true");
  expect(container.querySelector("#audit-range-error")?.textContent).toBe(error.message);
  expect(readAuditHistory).toHaveBeenCalledTimes(2);
});

it("retries and refreshes the applied range and can return to recent activity", async () => {
  await render();
  const fields = { fromBlock: "12239100", toBlock: "12239400" };
  setInput("fromBlock", fields.fromBlock);
  setInput("toBlock", fields.toBlock);
  vi.mocked(readAuditHistory).mockRejectedValueOnce(new Error("RPC unavailable"));
  await click("Load range");
  expect(container.querySelector("[role=alert]")?.textContent).toContain("Could not load audit history");
  expect(container.textContent).not.toContain("Retrieved blocks");
  setInput("toBlock", "12239800");
  await click("Retry history");
  await click("Refresh history");
  await click("Recent activity");
  await click("Refresh history");
  expect(vi.mocked(readAuditHistory).mock.calls).toEqual([[undefined], [fields], [fields], [fields], [undefined], [undefined]]);
});

it("ignores a recent read that resolves after the user loads a custom range", async () => {
  let resolveRead!: (value: typeof history) => void;
  vi.mocked(readAuditHistory).mockReturnValueOnce(new Promise((resolve) => { resolveRead = resolve; }));
  await render();
  setInput("fromBlock", "12239200");
  setInput("toBlock", "12239200");
  vi.mocked(readAuditHistory).mockResolvedValueOnce({ fromBlock: 12_239_200n, toBlock: 12_239_200n, events });
  await click("Load range");
  await act(async () => resolveRead(history));
  expect(container.textContent).toContain("Retrieved blocks 12239200–12239200 (inclusive).");
  expect(container.textContent).not.toContain("Retrieved blocks 12238632");
});
