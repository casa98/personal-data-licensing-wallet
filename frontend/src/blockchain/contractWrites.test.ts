import { beforeEach, expect, it, vi } from "vitest";
import { decodeFunctionData, encodeErrorResult, encodeFunctionResult, parseAbi } from "viem";
import type { EIP1193Provider, Hex } from "viem";
import { dataLicensingAbi } from "./abi";
import { dataLicensingAddress, sepoliaChainId } from "./config";
import {
  confirmContractTransaction, submitAssetRegistration, submitLicenseRequest, submitLicenseReview,
  submitLicenseAcceptance, submitLicenseRevocation,
} from "./contractWrites";

const publicRequest = vi.hoisted(() => vi.fn());
const waitForReceipt = vi.hoisted(() => vi.fn<(
  client: unknown,
  options: {
    hash: Hex;
    onReplaced: (replacement: { reason: "repriced" | "cancelled" | "replaced"; transaction: { hash: Hex } }) => void;
  },
) => Promise<{ transactionHash: Hex; status: "success" | "reverted" }>>());
vi.mock("viem/actions", async (importOriginal) => ({
  ...await importOriginal<typeof import("viem/actions")>(),
  waitForTransactionReceipt: waitForReceipt,
}));
vi.mock("./publicClient", async () => {
  const { createClient, custom } = await import("viem");
  const { sepolia } = await import("./config");
  return { publicClient: createClient({ chain: sepolia, transport: custom({ request: publicRequest }, { retryCount: 0 }) }) };
});

const owner = "0xAD5B0D21d65b8A5148b5d182aC6638bbA9DcB89c";
const anotherAccount = "0x0000000000000000000000000000000000000123";
const dataHash = `0x${"11".repeat(32)}` as const;
const transactionHash = `0x${"ab".repeat(32)}` as const;
function stubProvider({ account = owner, chainId = sepoliaChainId, sendError }: {
  account?: string;
  chainId?: string;
  sendError?: unknown;
} = {}) {
  const request = vi.fn(async ({ method }: { method: string; params?: [{ data?: Hex }] }) => {
    switch (method) {
      case "eth_accounts": return [account];
      case "eth_chainId": return chainId;
      case "eth_sendTransaction":
        if (sendError) throw sendError;
        return transactionHash;
      default: throw new Error(`Unexpected MetaMask request: ${method}`);
    }
  });
  const provider: EIP1193Provider = {
    request: request as EIP1193Provider["request"],
    on: vi.fn(),
    removeListener: vi.fn(),
  };
  return { provider, request };
}

function register(provider: EIP1193Provider, onWalletConfirmation = vi.fn()) {
  return submitAssetRegistration({
    provider, account: owner, dataHash, category: "Fitness", onWalletConfirmation,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  publicRequest.mockResolvedValue(encodeFunctionResult({
    abi: dataLicensingAbi, functionName: "registerDataAsset", result: 2n,
  }));
});

it("simulates with the intended account and encodes the write for MetaMask", async () => {
  const { provider, request } = stubProvider();
  const onWalletConfirmation = vi.fn();
  await expect(register(provider, onWalletConfirmation)).resolves.toBe(transactionHash);

  expect(publicRequest.mock.calls[0]?.[0]).toMatchObject({
    method: "eth_call",
    params: [{ from: owner, to: dataLicensingAddress, data: expect.stringMatching(/^0x/) }, "latest"],
  });
  expect(request.mock.calls.map(([call]) => call.method)).toEqual([
    "eth_accounts", "eth_chainId", "eth_chainId", "eth_sendTransaction",
  ]);
  expect(onWalletConfirmation).toHaveBeenCalledOnce();
  const send = request.mock.lastCall?.[0];
  expect(send).toMatchObject({
    method: "eth_sendTransaction",
    params: [expect.objectContaining({
      from: owner, to: dataLicensingAddress,
      data: expect.stringMatching(/^0x/),
    })],
  });
  expect(decodeFunctionData({ abi: dataLicensingAbi, data: send!.params![0].data! })).toEqual({
    functionName: "registerDataAsset", args: [dataHash, "Fitness"],
  });
});

it("surfaces the simulation revert and makes no wallet requests", async () => {
  const { provider, request } = stubProvider();
  publicRequest.mockRejectedValue({
    code: 3,
    message: "execution reverted",
    data: encodeErrorResult({ abi: parseAbi(["error Error(string)"]), args: ["Category cannot be empty"] }),
  });

  await expect(register(provider)).rejects.toThrow("Contract reverted: Category cannot be empty");
  expect(request).not.toHaveBeenCalled();
});

it.each([
  { account: anotherAccount },
  { chainId: "0x1" },
])("cancels before submission when the selected wallet changes (%o)", async (wallet) => {
  const { provider, request } = stubProvider(wallet);
  const onWalletConfirmation = vi.fn();

  await expect(register(provider, onWalletConfirmation)).rejects.toThrow("account or network changed");
  expect(onWalletConfirmation).not.toHaveBeenCalled();
  expect(request.mock.calls.map(([call]) => call.method)).toEqual(["eth_accounts", "eth_chainId"]);
});

it("reports a rejected MetaMask transaction", async () => {
  const { provider, request } = stubProvider({ sendError: { code: 4001, message: "User rejected" } });
  await expect(register(provider)).rejects.toThrow("Transaction declined in MetaMask.");
  expect(request.mock.calls.filter(([call]) => call.method === "eth_sendTransaction")).toHaveLength(1);
});

it("simulates and sends the selected asset, purpose, and duration in seconds", async () => {
  const { provider, request } = stubProvider();
  publicRequest.mockResolvedValue(encodeFunctionResult({
    abi: dataLicensingAbi, functionName: "requestLicense", result: 2n,
  }));

  await expect(submitLicenseRequest({
    provider, account: owner, assetId: 3n, purpose: 2, duration: 604_800n, onWalletConfirmation: vi.fn(),
  })).resolves.toBe(transactionHash);
  const simulated = publicRequest.mock.calls[0]?.[0];
  const sent = request.mock.lastCall?.[0];
  expect(simulated).toMatchObject({
    method: "eth_call", params: [{ from: owner, to: dataLicensingAddress, data: sent?.params?.[0].data }, "latest"],
  });
  expect(decodeFunctionData({ abi: dataLicensingAbi, data: sent!.params![0].data! })).toEqual({
    functionName: "requestLicense", args: [3n, 2, 604_800n],
  });
});

it.each([true, false])("simulates and sends review with approve=%s", async (approve) => {
  const { provider, request } = stubProvider();
  publicRequest.mockResolvedValue("0x");

  await expect(submitLicenseReview({
    provider, account: owner, requestId: 2n, approve, onWalletConfirmation: vi.fn(),
  })).resolves.toBe(transactionHash);
  const sent = request.mock.lastCall?.[0];
  expect(publicRequest.mock.calls[0]?.[0]).toMatchObject({
    method: "eth_call", params: [{ from: owner, to: dataLicensingAddress, data: sent?.params?.[0].data }, "latest"],
  });
  expect(decodeFunctionData({ abi: dataLicensingAbi, data: sent!.params![0].data! })).toEqual({
    functionName: "reviewLicenseRequest", args: [2n, approve],
  });
  expect(request.mock.calls.filter(([call]) => call.method === "eth_sendTransaction")).toHaveLength(1);
});

it.each(["repriced", "cancelled", "replaced"] as const)("forwards the hash of a %s transaction", async (reason) => {
  const newTransactionHash = `0x${"cd".repeat(32)}` as const;
  const onHashChanged = vi.fn();
  waitForReceipt.mockImplementation(async (_client, { hash, onReplaced }) => {
    expect(hash).toBe(transactionHash);
    onReplaced({ reason, transaction: { hash: newTransactionHash } });
    return { transactionHash: newTransactionHash, status: "success" };
  });

  await expect(confirmContractTransaction(transactionHash, onHashChanged)).resolves.toEqual({
    transactionHash: newTransactionHash,
    status: "success",
    replacementReason: reason === "repriced" ? undefined : reason,
  });
  expect(onHashChanged).toHaveBeenCalledExactlyOnceWith(newTransactionHash);
});


it.each([
  ["acceptLicense", submitLicenseAcceptance],
  ["revokeLicense", submitLicenseRevocation],
] as const)("simulates and submits %s with the intended account", async (functionName, submit) => {
  const { provider, request } = stubProvider();
  publicRequest.mockResolvedValue("0x");
  await expect(submit({ provider, account: owner, licenseId: 3n, onWalletConfirmation: vi.fn() })).resolves.toBe(transactionHash);
  const sent = request.mock.lastCall?.[0];
  expect(publicRequest.mock.calls[0]?.[0]).toMatchObject({
    method: "eth_call", params: [{ from: owner, to: dataLicensingAddress, data: sent?.params?.[0].data }, "latest"],
  });
  expect(decodeFunctionData({ abi: dataLicensingAbi, data: sent!.params![0].data! })).toEqual({
    functionName, args: [3n],
  });
});

it("retains wallet rechecking for acceptance and surfaces revocation simulation reverts", async () => {
  const { provider, request } = stubProvider({ account: anotherAccount });
  publicRequest.mockResolvedValue("0x");
  await expect(submitLicenseAcceptance({ provider, account: owner, licenseId: 1n, onWalletConfirmation: vi.fn() }))
    .rejects.toThrow("account or network changed");
  expect(request.mock.calls.some(([call]) => call.method === "eth_sendTransaction")).toBe(false);
  request.mockClear();
  publicRequest.mockRejectedValue({
    code: 3, message: "execution reverted",
    data: encodeErrorResult({ abi: parseAbi(["error Error(string)"]), args: ["Only the data owner can revoke this license"] }),
  });
  await expect(submitLicenseRevocation({ provider, account: owner, licenseId: 1n, onWalletConfirmation: vi.fn() }))
    .rejects.toThrow("Only the data owner can revoke this license");
  expect(request).not.toHaveBeenCalled();
});
