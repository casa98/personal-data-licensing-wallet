import { beforeEach, expect, it, vi } from "vitest";
import { encodeAbiParameters, numberToHex, toEventSelector } from "viem";
import type { RpcLog } from "viem";
import { dataLicensingAbi } from "./abi";
import { readAuditHistory } from "./auditHistory";
import { dataLicensingAddress, dataLicensingDeploymentBlock as deployment } from "./config";
import { publicClient } from "./publicClient";

vi.mock("./publicClient", () => ({ publicClient: { request: vi.fn() } }));

const request = vi.mocked(publicClient.request);
const latest = deployment + 5_000n;
const hash = `0x${"ab".repeat(32)}` as const;
const otherHash = `0x${"cd".repeat(32)}` as const;
const owner = "0xAD5B0D21d65b8A5148b5d182aC6638bbA9DcB89c";
const range = { fromBlock: String(deployment), toBlock: String(deployment + 999n) };

const reviewed: RpcLog = {
  address: dataLicensingAddress,
  blockHash: otherHash,
  blockNumber: numberToHex(deployment),
  data: encodeAbiParameters([{ type: "uint8" }], [1]),
  logIndex: "0x0",
  removed: false,
  topics: [toEventSelector("LicenseRequestReviewed(uint256,uint8)"), encodeAbiParameters([{ type: "uint256" }], [2n])],
  transactionHash: hash,
  transactionIndex: "0x0",
};

beforeEach(() => {
  request.mockReset().mockResolvedValueOnce(numberToHex(latest));
});

it("queries the most recent 1,000 blocks inclusively with the address and all six ABI topics", async () => {
  request.mockResolvedValueOnce([]);
  await expect(readAuditHistory()).resolves.toEqual({ fromBlock: latest - 999n, toBlock: latest, events: [] });
  const topics = dataLicensingAbi.filter((item) => item.type === "event").map(toEventSelector);
  expect(topics).toHaveLength(6);
  expect(request).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenNthCalledWith(1, { method: "eth_blockNumber" });
  expect(request).toHaveBeenNthCalledWith(2, { method: "eth_getLogs", params: [{
    address: dataLicensingAddress, topics: [topics], fromBlock: numberToHex(latest - 999n), toBlock: numberToHex(latest),
  }] });
});

it("clamps recent activity to the deployment block", async () => {
  request.mockReset().mockResolvedValueOnce(numberToHex(deployment + 4n)).mockResolvedValueOnce([]);
  await expect(readAuditHistory()).resolves.toMatchObject({ fromBlock: deployment, toBlock: deployment + 4n });
});

it.each([
  [{ ...range, fromBlock: "" }, "fromBlock", "whole block number"],
  [{ ...range, toBlock: "12.5" }, "toBlock", "whole block number"],
  [{ ...range, fromBlock: String(deployment - 1n) }, "fromBlock", "at least"],
  [{ ...range, toBlock: String(deployment - 1n) }, "toBlock", "at or after"],
  [{ ...range, toBlock: String(deployment + 1_000n) }, "toBlock", "at most 1,000"],
])("validates custom range %j without an RPC request", async (fields, field, message) => {
  await expect(readAuditHistory(fields)).rejects.toMatchObject({ field, message: expect.stringContaining(message) });
  expect(request).not.toHaveBeenCalled();
});

it("rejects a range beyond the retrieved head before querying logs", async () => {
  await expect(readAuditHistory({ fromBlock: String(latest), toBlock: String(latest + 1n) }))
    .rejects.toMatchObject({ field: "toBlock", message: expect.stringContaining(String(latest)) });
  expect(request).toHaveBeenCalledTimes(1);
});

it("accepts a single-block range and propagates RPC failures", async () => {
  request.mockRejectedValueOnce(new Error("Rate limit exceeded"));
  await expect(readAuditHistory({ fromBlock: range.fromBlock, toBlock: range.fromBlock })).rejects.toThrow("Rate limit exceeded");
  expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ params: [expect.objectContaining({
    fromBlock: numberToHex(deployment), toBlock: numberToHex(deployment),
  })] }));
});

it("decodes an older range and sorts by block and block-wide log order while preserving both approval logs", async () => {
  const grant: RpcLog = {
    ...reviewed,
    topics: [
      toEventSelector("LicenseGranted(uint256,uint256,uint256,address,uint8,uint256)"),
      ...[4n, 2n, 9n].map((id) => encodeAbiParameters([{ type: "uint256" }], [id])),
    ],
    data: encodeAbiParameters([{ type: "address" }, { type: "uint8" }, { type: "uint256" }], [owner, 1, 900n]),
    logIndex: "0x1",
  };
  const laterTransaction = { ...reviewed, transactionIndex: "0x1", logIndex: "0x2", transactionHash: otherHash } as const;
  const laterBlock = { ...reviewed, blockNumber: numberToHex(deployment + 999n), transactionHash: otherHash };
  request.mockResolvedValueOnce([grant, laterBlock, reviewed, laterTransaction]);
  const history = await readAuditHistory(range);
  expect(history).toMatchObject({ fromBlock: deployment, toBlock: deployment + 999n });
  expect(history.events.map(({ transactionHash, logIndex }) => [transactionHash, logIndex])).toEqual([
    [otherHash, 0n], [otherHash, 2n], [hash, 1n], [hash, 0n],
  ]);
  expect(history.events[2]).toMatchObject({ eventName: "LicenseGranted", args: {
    licenseId: 4n, requestId: 2n, dataAssetId: 9n, recipient: owner, purpose: 1, expiresAt: 900n,
  } });
  expect(history.events[3]).toMatchObject({ eventName: "LicenseRequestReviewed", args: { requestId: 2n, status: 1 } });
});

it.each([
  [{ ...reviewed, data: "0x" }, "data"],
  [{ ...reviewed, topics: [otherHash] }, "signature"],
  [{ ...reviewed, transactionHash: null }, "metadata"],
  [{ ...reviewed, logIndex: null }, "metadata"],
  [{ ...reviewed, removed: true }, "metadata"],
] satisfies [Partial<RpcLog>, string][])("fails the range when a log has unexpected %s", async (log, message) => {
  request.mockResolvedValueOnce([reviewed, log]);
  await expect(readAuditHistory(range)).rejects.toThrow(new RegExp(message, "i"));
});
