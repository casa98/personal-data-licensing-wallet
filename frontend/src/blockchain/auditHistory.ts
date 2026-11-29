import { decodeEventLog, isAddressEqual, numberToHex, toEventSelector } from "viem";
import type { DecodeEventLogReturnType, Hash, RpcLog } from "viem";
import { getBlockNumber } from "viem/actions";
import { dataLicensingAbi } from "./abi";
import { dataLicensingAddress, dataLicensingDeploymentBlock } from "./config";
import { publicClient } from "./publicClient";

export const maxAuditBlocks = 1_000n;

export type AuditRangeFields = { fromBlock: string; toBlock: string };
type AuditBlockRange = { fromBlock: bigint; toBlock: bigint };

export class AuditRangeError extends Error {
  constructor(readonly field: keyof AuditRangeFields, message: string) {
    super(message);
  }
}

export type AuditEvent = DecodeEventLogReturnType<typeof dataLicensingAbi> & {
  blockNumber: bigint;
  transactionHash: Hash;
  logIndex: bigint;
};

const eventTopics = dataLicensingAbi.filter((item) => item.type === "event").map(toEventSelector);

function parseBlock(value: string, field: keyof AuditRangeFields) {
  if (!/^\d+$/.test(value.trim())) {
    const label = field === "fromBlock" ? "From block" : "To block";
    throw new AuditRangeError(field, `${label} must be a whole block number.`);
  }
  return BigInt(value);
}

function parseRange(fields: AuditRangeFields): AuditBlockRange {
  const fromBlock = parseBlock(fields.fromBlock, "fromBlock");
  const toBlock = parseBlock(fields.toBlock, "toBlock");
  if (fromBlock < dataLicensingDeploymentBlock) {
    throw new AuditRangeError("fromBlock", `From block must be at least ${dataLicensingDeploymentBlock}.`);
  }
  if (toBlock < fromBlock) {
    throw new AuditRangeError("toBlock", "To block must be at or after From block.");
  }
  if (toBlock - fromBlock >= maxAuditBlocks) {
    throw new AuditRangeError("toBlock", "Choose a range of at most 1,000 blocks, including both ends.");
  }
  return { fromBlock, toBlock };
}

function decodeAuditLog(log: RpcLog, range: AuditBlockRange): AuditEvent {
  if (log.removed || !log.blockNumber || !log.logIndex || !log.transactionHash ||
    !/^0x[\da-f]{64}$/i.test(log.transactionHash) || !isAddressEqual(log.address, dataLicensingAddress)) {
    throw new Error("Sepolia returned an event with unexpected log metadata.");
  }

  const blockNumber = BigInt(log.blockNumber);
  const logIndex = BigInt(log.logIndex);
  if (blockNumber < range.fromBlock || blockNumber > range.toBlock || logIndex < 0n) {
    throw new Error("Sepolia returned an event with unexpected log metadata.");
  }

  const decoded = decodeEventLog({ abi: dataLicensingAbi, data: log.data, topics: log.topics, strict: true });
  return { ...decoded, blockNumber, transactionHash: log.transactionHash, logIndex };
}

export async function readAuditHistory(fields?: AuditRangeFields) {
  const selected = fields && parseRange(fields);
  const latestBlock = await getBlockNumber(publicClient, { cacheTime: 0 });
  if (selected && selected.toBlock > latestBlock) {
    throw new AuditRangeError("toBlock", `To block must be at or before the latest Sepolia block (${latestBlock}).`);
  }
  if (latestBlock < dataLicensingDeploymentBlock) {
    throw new Error("The latest retrieved block is before the contract deployment.");
  }

  const recentStart = latestBlock - maxAuditBlocks + 1n;
  const range = selected ?? {
    fromBlock: recentStart > dataLicensingDeploymentBlock ? recentStart : dataLicensingDeploymentBlock,
    toBlock: latestBlock,
  };

  // Decode each returned log so a malformed log fails the read instead of being filtered out.
  const logs = await publicClient.request({
    method: "eth_getLogs",
    params: [{
      address: dataLicensingAddress,
      topics: [eventTopics],
      fromBlock: numberToHex(range.fromBlock),
      toBlock: numberToHex(range.toBlock),
    }],
  });
  const events = logs.map((log) => decodeAuditLog(log, range));
  events.sort((a, b) => {
    // Log indices run across the entire block, including across transaction boundaries.
    const difference = a.blockNumber === b.blockNumber ? b.logIndex - a.logIndex : b.blockNumber - a.blockNumber;
    return difference > 0n ? 1 : difference < 0n ? -1 : 0;
  });
  return { ...range, events };
}
