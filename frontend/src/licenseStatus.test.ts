import { expect, it } from "vitest";
import { formatLicenseTimestamp, licenseStatus } from "./licenseStatus";
import { requestEligibility } from "./requestEligibility";
import type { License } from "./blockchain/contractReads";

const owner = "0x0000000000000000000000000000000000000001";
const recipient = "0x0000000000000000000000000000000000000002";
const license: License = {
  id: 1n, dataAssetId: 1n, recipient, purpose: 0, expiresAt: 100n, accepted: false, revoked: false, createdAt: 1n,
};

it.each([
  [false, false, 99n, "Awaiting acceptance"],
  [true, false, 99n, "Active"],
  [false, false, 100n, "Expired"],
  [true, false, 100n, "Expired"],
  [true, true, 100n, "Revoked"],
  [false, true, 99n, "Revoked"],
] as const)("derives status with accepted=%s revoked=%s timestamp=%s", (accepted, revoked, timestamp, expected) => {
  expect(licenseStatus({ ...license, accepted, revoked }, timestamp)).toBe(expected);
});

it("formats ordinary timestamps and safely falls back beyond Date's range", () => {
  expect(formatLicenseTimestamp(0n)).toBe("1970-01-01 00:00:00 UTC");
  expect(formatLicenseTimestamp(8_640_000_000_000n)).toContain("UTC");
  expect(formatLicenseTimestamp(8_640_000_000_001n)).toBe("Unix timestamp 8640000000001");
});

it("considers every license and permits requesting again only after all relevant licenses expire or are revoked", () => {
  const asset = { id: 1n, owner } as const;
  const requests = { status: "ready" as const, requests: [] };
  const history = [
    { ...license, id: 1n, revoked: true },
    { ...license, id: 2n, expiresAt: 5n, accepted: true },
    { ...license, id: 3n, purpose: 2 },
  ];
  expect(requestEligibility(recipient, asset, requests, { status: "ready", licenses: history, timestamp: 99n }).allowed).toBe(false);
  expect(requestEligibility(recipient, asset, requests, {
    status: "ready", licenses: history.map((entry) => ({ ...entry, accepted: true })), timestamp: 99n,
  }).message).toContain("active license");
  expect(requestEligibility(recipient, asset, requests, { status: "ready", licenses: history, timestamp: 100n }).allowed).toBe(true);
});

it.each([
  [[{ ...license, expiresAt: 5n }], "have expired"],
  [[{ ...license, revoked: true }], "have been revoked"],
  [[{ ...license, revoked: true }, { ...license, id: 2n, expiresAt: 5n }], "No active or awaiting licenses remain"],
])("explains nonusable history using lifecycle precedence (%o)", (licenses, message) => {
  const result = requestEligibility(recipient, { id: 1n, owner }, { status: "ready", requests: [] }, {
    status: "ready", licenses, timestamp: 100n,
  });
  expect(result.allowed).toBe(true);
  expect(result.message).toContain(message);
  expect(result.target).toBe("#licenses");
});

it("does not infer a license outcome from historical request approval", () => {
  const result = requestEligibility(recipient, { id: 1n, owner }, {
    status: "ready", requests: [{
      id: 1n, dataAssetId: 1n, requester: recipient, purpose: 0, requestedDuration: 10n, status: 1, createdAt: 0n,
    }],
  }, { status: "ready", licenses: [], timestamp: 100n });
  expect(result).toEqual({ allowed: true });
});
