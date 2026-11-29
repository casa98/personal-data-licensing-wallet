import { beforeEach, expect, it, vi } from "vitest";
import { zeroAddress } from "viem";
import { readContract } from "viem/actions";
import { readAssets } from "./contractReads";

vi.mock("viem/actions", () => ({ readContract: vi.fn() }));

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
