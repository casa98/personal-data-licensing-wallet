import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashDataset, parseAssetId, storeDataset } from "../src/datasets.ts";

const maxAssetId = (1n << 256n) - 1n;
const fixturePath = fileURLToPath(new URL("../datasets/synthetic-fitness.json", import.meta.url));
const fixtureContent = await readFile(fixturePath);
const fixtureHash = hashDataset(fixtureContent);

describe("hashDataset", () => {
  it("returns SHA-256 in bytes32 format", () => {
    expect(hashDataset(Buffer.from("abc")))
      .toBe("0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("includes JSON whitespace and line endings in the hash", () => {
    const withLineEnding = Buffer.from('{"steps":7420}\r\n');
    const withoutLineEnding = Buffer.from('{"steps":7420}');

    expect(hashDataset(withLineEnding)).not.toBe(hashDataset(withoutLineEnding));
  });
});

describe("parseAssetId", () => {
  it("preserves the full range of positive uint256 IDs", () => {
    expect(parseAssetId("1")).toBe(1n);
    expect(parseAssetId("9007199254740993")).toBe(9007199254740993n);
    expect(parseAssetId(maxAssetId.toString())).toBe(maxAssetId);
  });

  it.each(["", "0", "01", "-1", "+1", " 1", "1\n", "1.5", "1e3", "0x1", "１", "9".repeat(79)])(
    "rejects malformed or out-of-range ID %j",
    (value) => expect(() => parseAssetId(value)).toThrow("Asset ID"),
  );

  it("rejects one above the uint256 maximum", () => {
    expect(() => parseAssetId((maxAssetId + 1n).toString())).toThrow("uint256 maximum");
  });
});

describe("storeDataset", () => {
  const assetId = "9007199254740993";
  const matchingAsset = { id: BigInt(assetId), dataHash: fixtureHash };
  const readAsset = vi.fn<(id: bigint) => Promise<{ id: bigint; dataHash: string }>>();
  const query = vi.fn<(sql: string, values: [string, string, Buffer]) => Promise<{ rowCount: number }>>();
  const db = { query };

  beforeEach(() => {
    readAsset.mockReset().mockResolvedValue(matchingAsset);
    query.mockReset().mockResolvedValue({ rowCount: 1 });
  });

  it("inserts the decimal ID, base filename, and original bytes as parameters", async () => {
    readAsset.mockImplementationOnce(async () => {
      expect(query).not.toHaveBeenCalled();
      return matchingAsset;
    });

    await storeDataset(assetId, fixturePath, readAsset, db);

    expect(readAsset).toHaveBeenCalledExactlyOnceWith(BigInt(assetId));
    expect(query).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/VALUES \(\$1, \$2, \$3\)\s+ON CONFLICT \(asset_id\) DO NOTHING/),
      [assetId, "synthetic-fitness.json", fixtureContent],
    );
  });

  it("rejects an invalid ID before reading the asset or inserting", async () => {
    await expect(storeDataset("0", fixturePath, readAsset, db)).rejects.toThrow("Asset ID");
    expect(readAsset).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });

  it("rejects a missing file before reading the asset or inserting", async () => {
    await expect(storeDataset(assetId, `${fixturePath}.missing`, readAsset, db))
      .rejects.toMatchObject({ code: "ENOENT" });
    expect(readAsset).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });

  it.each([
    { asset: { ...matchingAsset, id: 0n }, message: "does not exist" },
    { asset: { ...matchingAsset, id: 1n }, message: "different ID" },
    { asset: { ...matchingAsset, dataHash: hashDataset(Buffer.from("other bytes")) }, message: "does not match" },
  ])("skips insertion when the contract result is rejected as $message", async ({ asset, message }) => {
    readAsset.mockResolvedValueOnce(asset);

    await expect(storeDataset(assetId, fixturePath, readAsset, db)).rejects.toThrow(message);
    expect(query).not.toHaveBeenCalled();
  });

  it("skips insertion when the RPC read fails", async () => {
    const error = new Error("RPC unavailable");
    readAsset.mockRejectedValueOnce(error);

    await expect(storeDataset(assetId, fixturePath, readAsset, db)).rejects.toBe(error);
    expect(query).not.toHaveBeenCalled();
  });

  it("reports a duplicate when PostgreSQL leaves the existing row in place", async () => {
    query.mockResolvedValueOnce({ rowCount: 0 });

    await expect(storeDataset(assetId, fixturePath, readAsset, db)).rejects.toThrow("already exists");
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("propagates a database failure", async () => {
    const error = new Error("PostgreSQL unavailable");
    query.mockRejectedValueOnce(error);

    await expect(storeDataset(assetId, fixturePath, readAsset, db)).rejects.toBe(error);
    expect(query).toHaveBeenCalledTimes(1);
  });
});
