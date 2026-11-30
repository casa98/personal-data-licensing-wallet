import { once } from "node:events";
import type { Server } from "node:http";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.ts";
import type { DatasetAccessReads } from "../src/app.ts";
import { hashDataset } from "../src/datasets.ts";

// Ephemeral accounts for offline signatures only.
const wallet = privateKeyToAccount(generatePrivateKey());
const otherWallet = privateKeyToAccount(generatePrivateKey());
const licenseId = (1n << 256n) - 1n;
const assetId = 9007199254740999n;
const content = Buffer.from([0xef, 0xbb, 0xbf, 0x20, 0x7b, 0x7d, 0x0d, 0x0a, 0x00, 0xff]);
const filename = "synthetic-fitness.json";

describe("POST /licenses/:licenseId/dataset", () => {
  const reads = {
    readLicense: vi.fn<DatasetAccessReads["readLicense"]>(),
    isLicenseValid: vi.fn<DatasetAccessReads["isLicenseValid"]>(),
    readAsset: vi.fn<DatasetAccessReads["readAsset"]>(),
    readDataset: vi.fn<DatasetAccessReads["readDataset"]>(),
  };

  let server: Server;
  let origin: string;

  beforeAll(async () => {
    server = createApp(async () => {}, reads).listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No HTTP port assigned");
    origin = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    if (!server?.listening) return;
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  beforeEach(() => {
    reads.readLicense.mockReset().mockResolvedValue({ id: licenseId, dataAssetId: assetId });
    reads.isLicenseValid.mockReset().mockResolvedValue(true);
    reads.readAsset.mockReset().mockResolvedValue({ id: assetId, dataHash: hashDataset(content) });
    reads.readDataset.mockReset().mockResolvedValue({ filename, content });
  });

  afterEach(() => vi.useRealTimers());

  function post(path: string, body?: string, contentType = "application/json") {
    return fetch(`${origin}${path}`, { method: "POST", headers: { "Content-Type": contentType }, body });
  }

  async function credentials(signer = wallet, challengeLicenseId = licenseId) {
    const response = await post("/auth/challenge", JSON.stringify({
      licenseId: challengeLicenseId.toString(), address: wallet.address,
    }));
    expect(response.status).toBe(201);
    const { challengeId, message, expiresAt } = await response.json() as {
      challengeId: string;
      message: string;
      expiresAt: string;
    };
    const signature = await signer.signMessage({ message });
    return { proof: { challengeId, signature }, expiresAt };
  }

  function download(proof: unknown, id = licenseId) {
    return post(`/licenses/${id}/dataset`, JSON.stringify(proof));
  }

  async function expectError(response: Response, status: number, error: string) {
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-type")).toMatch(/^application\/json/);
    expect(response.headers.has("content-disposition")).toBe(false);
    expect(await response.json()).toEqual({ error });
  }

  function expectNoReads() {
    for (const read of Object.values(reads)) expect(read).not.toHaveBeenCalled();
  }

  it("returns the exact bytes with download headers using the recovered signer and the chain-derived asset ID", async () => {
    const { proof } = await credentials();
    const response = await download({ ...proof, address: otherWallet.address, assetId: "1" });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/octet-stream");
    expect(response.headers.get("content-disposition"))
      .toMatch(/^attachment; filename=(?:"synthetic-fitness\.json"|synthetic-fitness\.json)$/);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-length")).toBe(String(content.length));
    expect(Buffer.from(await response.arrayBuffer())).toEqual(content);
    expect(reads.readLicense).toHaveBeenCalledExactlyOnceWith(licenseId);
    expect(reads.isLicenseValid).toHaveBeenCalledExactlyOnceWith(licenseId, wallet.address);
    expect(reads.readAsset).toHaveBeenCalledExactlyOnceWith(assetId);
    expect(reads.readDataset).toHaveBeenCalledExactlyOnceWith(assetId);
    expect(reads.isLicenseValid).toHaveBeenCalledAfter(reads.readLicense);
    expect(reads.readAsset).toHaveBeenCalledAfter(reads.isLicenseValid);
    expect(reads.readDataset).toHaveBeenCalledAfter(reads.readAsset);
    await expectError(await download(proof), 401, "authentication_failed");
    expect(reads.readLicense).toHaveBeenCalledTimes(1);
  });

  it("handles filename separators, controls, quotes and Unicode safely", async () => {
    reads.readDataset.mockResolvedValueOnce({ filename: '../folder\\"päev 🌿\r\nX-Injected: yes.json', content });
    const { proof } = await credentials();
    const response = await download(proof);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/octet-stream");
    expect(response.headers.get("content-disposition"))
      .toContain("filename*=UTF-8''.._folder_%22p%C3%A4ev%20%F0%9F%8C%BF__X-Injected%3A%20yes.json");
    expect(response.headers.has("x-injected")).toBe(false);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(content);
  });

  it.each([
    { id: "1", body: undefined, status: 400, error: "invalid_request" },
    { id: "1", body: "{", status: 400, error: "invalid_request" },
    { id: "1", body: "{}", contentType: "application/json; charset=bogus", status: 400, error: "invalid_request" },
    { id: "1", body: '{"challengeId":"invalid","signature":"0x12"}', status: 400, error: "invalid_request" },
    { id: "1", body: JSON.stringify({ padding: " ".repeat(1024) }), status: 413, error: "body_too_large" },
    { id: "%FF", body: "{}", status: 400, error: "invalid_request" },
  ])("rejects invalid input with HTTP $status and no reads", async ({ id, body, contentType, status, error }) => {
    await expectError(await post(`/licenses/${id}/dataset`, body, contentType), status, error);
    expectNoReads();
  });

  it("rejects license IDs outside the positive uint256 range before checking authentication", async () => {
    const { proof } = await credentials();
    await expectError(await download(proof, 0n), 400, "invalid_request");
    await expectError(await download(proof, licenseId + 1n), 400, "invalid_request");
    expectNoReads();
    const response = await download(proof);
    expect(response.status).toBe(200);
    await response.arrayBuffer();
  });

  it("rejects malformed, invalid and unknown proofs before any reads", async () => {
    const { proof } = await credentials();
    await expectError(await download({ ...proof, signature: "0x12" }), 400, "invalid_request");
    await expectError(await download({ ...proof, challengeId: "0".repeat(64) }), 401, "authentication_failed");
    await expectError(await download({ ...proof, signature: `0x${"0".repeat(130)}` }), 401, "authentication_failed");
    await expectError(await download(proof), 401, "authentication_failed");
    expectNoReads();
  });

  it("rejects the wrong signer and a challenge bound to another license before any reads", async () => {
    const wrongSigner = await credentials(otherWallet);
    await expectError(await download(wrongSigner.proof), 401, "authentication_failed");
    const wrongLicense = await credentials(wallet, 5n);
    await expectError(await download(wrongLicense.proof), 401, "authentication_failed");
    expectNoReads();
  });

  it("rejects expired challenges before any reads", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { proof, expiresAt } = await credentials();
    vi.setSystemTime(new Date(expiresAt));

    await expectError(await download(proof), 401, "authentication_failed");
    expectNoReads();
  });

  it.each([0n, 5n])("rejects missing or mismatched license ID %s without reading the dataset", async (returnedId) => {
    reads.readLicense.mockResolvedValueOnce({ id: returnedId, dataAssetId: assetId });
    const { proof } = await credentials();

    await expectError(await download(proof), 403, "access_denied");
    expect(reads.isLicenseValid).not.toHaveBeenCalled();
    expect(reads.readAsset).not.toHaveBeenCalled();
    expect(reads.readDataset).not.toHaveBeenCalled();
  });

  it("honors a false validity result and consumes the challenge without reading the dataset", async () => {
    reads.isLicenseValid.mockResolvedValueOnce(false);
    const { proof } = await credentials();

    await expectError(await download(proof), 403, "access_denied");
    await expectError(await download(proof), 401, "authentication_failed");
    expect(reads.isLicenseValid).toHaveBeenCalledExactlyOnceWith(licenseId, wallet.address);
    expect(reads.readAsset).not.toHaveBeenCalled();
    expect(reads.readDataset).not.toHaveBeenCalled();
  });

  it.each([0n, 2n])("rejects missing or mismatched on-chain asset ID %s before reading PostgreSQL", async (returnedId) => {
    reads.readAsset.mockResolvedValueOnce({ id: returnedId, dataHash: hashDataset(content) });
    const { proof } = await credentials();

    await expectError(await download(proof), 404, "dataset_not_found");
    expect(reads.readDataset).not.toHaveBeenCalled();
  });

  it("returns 404 when the authorized asset has no stored dataset", async () => {
    reads.readDataset.mockResolvedValueOnce(null);
    const { proof } = await credentials();

    await expectError(await download(proof), 404, "dataset_not_found");
    expect(reads.readDataset).toHaveBeenCalledExactlyOnceWith(assetId);
  });

  it("never returns bytes on an integrity failure and rejects replay", async () => {
    reads.readDataset.mockResolvedValueOnce({ filename, content: Buffer.from("Unexpected bytes") });
    const { proof } = await credentials();

    await expectError(await download(proof), 500, "dataset_integrity_failed");
    await expectError(await download(proof), 401, "authentication_failed");
    expect(reads.readDataset).toHaveBeenCalledTimes(1);
  });

  it.each(["readLicense", "isLicenseValid", "readAsset", "readDataset"] as const)(
    "hides a %s failure and consumes the challenge",
    async (method) => {
      const error = Object.assign(new URIError("Private connection details"), { status: 400 });
      reads[method].mockRejectedValueOnce(error);
      const { proof } = await credentials();

      await expectError(await download(proof), 503, "dependency_unavailable");
      await expectError(await download(proof), 401, "authentication_failed");
      expect(reads[method]).toHaveBeenCalledTimes(1);
      if (method !== "readDataset") expect(reads.readDataset).not.toHaveBeenCalled();
    },
  );

  it("returns a generic 500 when response preparation fails and rejects replay", async () => {
    reads.readDataset.mockResolvedValueOnce({ filename: "\ud800.txt", content });
    const { proof } = await credentials();

    await expectError(await download(proof), 500, "internal_error");
    await expectError(await download(proof), 401, "authentication_failed");
    expect(reads.readDataset).toHaveBeenCalledExactlyOnceWith(assetId);
  });
});
