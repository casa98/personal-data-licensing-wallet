import { beforeEach, expect, it, vi } from "vitest";
import { zeroAddress } from "viem";
import { getBlock, readContract } from "viem/actions";
import { readAssets, readLicenseRequests, readLicenses, readLicenseValidity } from "./contractReads";

vi.mock("viem/actions", () => ({ readContract: vi.fn(), getBlock: vi.fn() }));

const hash = `0x${"11".repeat(32)}`;
const zeroHash = `0x${"00".repeat(32)}`;
const owner = "0xAD5B0D21d65b8A5148b5d182aC6638bbA9DcB89c";

beforeEach(() => vi.resetAllMocks());

it("uses the counter as an exclusive bound and skips zero mapping entries", async () => {
  vi.mocked(readContract)
    .mockResolvedValueOnce(4n)
    .mockResolvedValueOnce([1n, owner, hash, "Fitness", 100n])
    .mockResolvedValueOnce([0n, zeroAddress, zeroHash, "", 0n])
    .mockResolvedValueOnce([3n, owner, hash, "Sleep", 120n]);

  const result = await readAssets();

  expect(vi.mocked(readContract).mock.calls.map(([, request]) => [
    request.functionName, request.args, request.blockNumber,
  ])).toEqual([
    ["nextDataAssetId", undefined, undefined],
    ["dataAssets", [1n], undefined],
    ["dataAssets", [2n], undefined],
    ["dataAssets", [3n], undefined],
  ]);
  expect(result).toEqual({
    nextDataAssetId: 4n,
    assets: [
      { id: 1n, owner, dataHash: hash, category: "Fitness", createdAt: 100n },
      { id: 3n, owner, dataHash: hash, category: "Sleep", createdAt: 120n },
    ],
  });
});

it("makes no mapping calls when the next available ID is 1", async () => {
  vi.mocked(readContract).mockResolvedValueOnce(1n);
  await expect(readAssets()).resolves.toEqual({ nextDataAssetId: 1n, assets: [] });
  expect(readContract).toHaveBeenCalledTimes(1);
});

it("discovers requests below the counter and skips missing entries", async () => {
  vi.mocked(readContract)
    .mockResolvedValueOnce(4n)
    .mockResolvedValueOnce([1n, 2n, owner, 0, 604_800n, 0, 100n])
    .mockResolvedValueOnce([0n, 0n, zeroAddress, 0, 0n, 0, 0n])
    .mockResolvedValueOnce([3n, 1n, owner, 2, 90n, 2, 120n]);

  await expect(readLicenseRequests()).resolves.toEqual([
    { id: 1n, dataAssetId: 2n, requester: owner, purpose: 0, requestedDuration: 604_800n, status: 0, createdAt: 100n },
    { id: 3n, dataAssetId: 1n, requester: owner, purpose: 2, requestedDuration: 90n, status: 2, createdAt: 120n },
  ]);
  expect(vi.mocked(readContract).mock.calls.map(([, request]) => [
    request.functionName, request.args, request.blockNumber,
  ])).toEqual([
    ["nextRequestId", undefined, undefined],
    ["licenseRequests", [1n], undefined],
    ["licenseRequests", [2n], undefined],
    ["licenseRequests", [3n], undefined],
  ]);
});

it("makes no request mapping calls when the next request ID is 1", async () => {
  vi.mocked(readContract).mockResolvedValueOnce(1n);
  await expect(readLicenseRequests()).resolves.toEqual([]);
  expect(readContract).toHaveBeenCalledTimes(1);
});

it("discovers licenses and returns a recently retrieved block timestamp", async () => {
  vi.mocked(getBlock).mockResolvedValue({ timestamp: 500n } as Awaited<ReturnType<typeof getBlock>>);
  vi.mocked(readContract).mockResolvedValueOnce(4n)
    .mockResolvedValueOnce([1n, 2n, owner, 1, 1000n, false, false, 100n])
    .mockResolvedValueOnce([0n, 0n, zeroAddress, 0, 0n, false, false, 0n])
    .mockResolvedValueOnce([3n, 1n, owner, 2, 200n, true, true, 100n]);
  await expect(readLicenses()).resolves.toEqual({
    timestamp: 500n,
    licenses: [
      { id: 1n, dataAssetId: 2n, recipient: owner, purpose: 1, expiresAt: 1000n, accepted: false, revoked: false, createdAt: 100n },
      { id: 3n, dataAssetId: 1n, recipient: owner, purpose: 2, expiresAt: 200n, accepted: true, revoked: true, createdAt: 100n },
    ],
  });
  expect(vi.mocked(readContract).mock.calls.map(([, call]) => [call.functionName, call.args])).toEqual([
    ["nextLicenseId", undefined], ["licenses", [1n]], ["licenses", [2n]], ["licenses", [3n]],
  ]);
  expect(getBlock).toHaveBeenCalledWith(expect.anything(), { blockTag: "latest" });
});

it("returns an empty license snapshot and propagates block failures", async () => {
  vi.mocked(readContract).mockResolvedValue(1n);
  vi.mocked(getBlock).mockResolvedValue({ timestamp: 500n } as Awaited<ReturnType<typeof getBlock>>);
  await expect(readLicenses()).resolves.toEqual({ licenses: [], timestamp: 500n });
  vi.mocked(getBlock).mockRejectedValueOnce(new Error("Block RPC failed"));
  await expect(readLicenses()).rejects.toThrow("Block RPC failed");
});

it.each([
  [1n, owner, true],
  [1n, zeroAddress, false],
  [999n, owner, false],
] as const)("checks validity for license %s and the specified recipient", async (id, recipient, valid) => {
  vi.mocked(readContract).mockResolvedValue(valid);
  await expect(readLicenseValidity(id, recipient)).resolves.toBe(valid);
  expect(readContract).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    functionName: "isLicenseValid", args: [id, recipient],
  }));
});

it("propagates license mapping and validity RPC failures", async () => {
  vi.mocked(getBlock).mockResolvedValue({ timestamp: 500n } as Awaited<ReturnType<typeof getBlock>>);
  vi.mocked(readContract).mockResolvedValueOnce(2n).mockRejectedValue(new Error("RPC failed"));
  await expect(readLicenses()).rejects.toThrow("RPC failed");
  await expect(readLicenseValidity(1n, owner)).rejects.toThrow("RPC failed");
});
