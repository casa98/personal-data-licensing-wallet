import { once } from "node:events";
import type { Server } from "node:http";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.ts";
import { createWalletAuth } from "../src/wallet-auth.ts";

// Ephemeral test-only accounts. These keys are never used on a network.
const wallet = privateKeyToAccount(generatePrivateKey());
const otherWallet = privateKeyToAccount(generatePrivateKey());
const context = { licenseId: 42n, operation: "dataset:access" };
const maxId = (1n << 256n) - 1n;

function issue(auth: ReturnType<typeof createWalletAuth>) {
  const result = auth.issueChallenge(context.licenseId.toString(), wallet.address);
  if (!result.ok) throw new Error(result.error);
  return result.challenge;
}

describe("wallet challenges", () => {
  afterEach(() => vi.useRealTimers());

  it("generates unique nonces and binds the complete context in the exact message", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T10:00:00.000Z"));
    const auth = createWalletAuth();
    const result = auth.issueChallenge(maxId.toString(), wallet.address.toLowerCase());
    if (!result.ok) throw new Error(result.error);
    const { challengeId, expiresAt, message } = result.challenge;

    expect(challengeId).toMatch(/^[0-9a-f]{64}$/);
    expect(issue(auth).challengeId).not.toBe(challengeId);
    expect(expiresAt).toBe("2026-11-30T10:05:00.000Z");
    expect(message).toBe([
      "Personal Data Licensing Wallet",
      "Operation: dataset:access",
      `License ID: ${maxId}`,
      `Wallet address: ${wallet.address}`,
      "Chain ID: 11155111",
      "Contract: 0x00776a5A8F03549808Cc6090Bb95278AB47491e3",
      `Challenge ID: ${challengeId}`,
      `Expires at: ${expiresAt}`,
    ].join("\n"));
  });

  it.each([0, 42, null, "0", "-1", "01", "1e3", (maxId + 1n).toString()])(
    "rejects invalid license ID %j",
    (licenseId) => {
      expect(createWalletAuth().issueChallenge(licenseId, wallet.address))
        .toEqual({ ok: false, error: "invalid_input" });
    },
  );

  it.each([null, "0x1234", `0x${"0".repeat(40)}`, "0x787bc77F1700DCE0f8c1581c18A12d3153D1b150"])(
    "rejects invalid wallet address %j",
    (address) => {
      expect(createWalletAuth().issueChallenge("42", address))
        .toEqual({ ok: false, error: "invalid_input" });
    },
  );

  it("recovers the actual signer and rejects replay", async () => {
    const auth = createWalletAuth();
    const { challengeId, message } = issue(auth);
    const signature = await wallet.signMessage({ message });

    await expect(auth.verifyChallenge(challengeId, signature, context))
      .resolves.toEqual({ address: wallet.address, ...context });
    await expect(auth.verifyChallenge(challengeId, signature, context)).resolves.toBeNull();
  });

  it("allows exactly one concurrent verification of a valid signature", async () => {
    const auth = createWalletAuth();
    const { challengeId, message } = issue(auth);
    const signature = await wallet.signMessage({ message });

    await expect(Promise.all([
      auth.verifyChallenge(challengeId, signature, context),
      auth.verifyChallenge(challengeId, signature, context),
    ])).resolves.toEqual([{ address: wallet.address, ...context }, null]);
  });

  it("rejects unknown challenges, malformed signatures, and mismatched context without consuming the valid challenge", async () => {
    const auth = createWalletAuth();
    const { challengeId, message } = issue(auth);
    const signature = await wallet.signMessage({ message });

    for (const invalidId of [null, "unknown-challenge"]) {
      await expect(auth.verifyChallenge(invalidId, signature, context)).resolves.toBeNull();
    }
    for (const malformed of [null, "0x12", `0x${"g".repeat(130)}`]) {
      await expect(auth.verifyChallenge(challengeId, malformed, context)).resolves.toBeNull();
    }
    await expect(auth.verifyChallenge(challengeId, signature, { ...context, licenseId: 43n })).resolves.toBeNull();
    await expect(auth.verifyChallenge(challengeId, signature, { ...context, operation: "dataset:delete" })).resolves.toBeNull();
    await expect(auth.verifyChallenge(challengeId, signature, context))
      .resolves.toEqual({ address: wallet.address, ...context });
  });

  it.each(["wrong signer", "modified message", "different challenge", "invalid signature"])(
    "rejects and consumes a well-formed attempt with a %s",
    async (failure) => {
      const auth = createWalletAuth();
      const { challengeId, message } = issue(auth);
      let invalidSignature: string;
      switch (failure) {
        case "wrong signer":
          invalidSignature = await otherWallet.signMessage({ message });
          break;
        case "modified message":
          invalidSignature = await wallet.signMessage({ message: message.replace("License ID: 42", "License ID: 43") });
          break;
        case "different challenge":
          invalidSignature = await wallet.signMessage({ message: issue(auth).message });
          break;
        default:
          invalidSignature = `0x${"0".repeat(130)}`;
      }
      const validSignature = await wallet.signMessage({ message });

      await expect(auth.verifyChallenge(challengeId, invalidSignature, context)).resolves.toBeNull();
      await expect(auth.verifyChallenge(challengeId, validSignature, context)).resolves.toBeNull();
    },
  );

  it("rejects a valid signature at the expiration timestamp", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const auth = createWalletAuth();
    const { challengeId, message, expiresAt } = issue(auth);
    const signature = await wallet.signMessage({ message });

    vi.setSystemTime(new Date(expiresAt));
    await expect(auth.verifyChallenge(challengeId, signature, context)).resolves.toBeNull();
  });

  it("rejects a valid signature when the challenge expires during recovery", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const auth = createWalletAuth();
    const { challengeId, message, expiresAt } = issue(auth);
    const signature = await wallet.signMessage({ message });
    const expiry = Date.parse(expiresAt);

    vi.setSystemTime(expiry - 1);
    const verification = auth.verifyChallenge(challengeId, signature, context);
    vi.setSystemTime(expiry);
    await expect(verification).resolves.toBeNull();
    // Rewind to confirm the attempt reached consumption before recovery yielded.
    vi.setSystemTime(expiry - 1);
    await expect(auth.verifyChallenge(challengeId, signature, context)).resolves.toBeNull();
  });

  it("caps outstanding challenges and removes expired entries without evicting live entries", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const auth = createWalletAuth();
    const first = issue(auth);
    vi.setSystemTime(Date.now() + 1000);
    for (let i = 1; i < 500; i++) issue(auth);
    expect(auth.issueChallenge("42", wallet.address)).toEqual({ ok: false, error: "challenge_capacity" });

    vi.setSystemTime(new Date(first.expiresAt));
    expect(auth.issueChallenge("42", wallet.address)).toMatchObject({ ok: true });
    expect(auth.issueChallenge("42", wallet.address)).toEqual({ ok: false, error: "challenge_capacity" });
  });
});

describe("POST /auth/challenge", () => {
  let server: Server;
  let url: string;

  beforeAll(async () => {
    server = createApp(async () => {}, {
      readLicense: async () => ({ id: 0n, dataAssetId: 0n }),
      isLicenseValid: async () => false,
      readAsset: async () => ({ id: 0n, dataHash: "" }),
      readDataset: async () => null,
    }).listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No HTTP port assigned");
    url = `http://127.0.0.1:${address.port}/auth/challenge`;
  });

  afterAll(async () => {
    if (!server?.listening) return;
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  function post(body: string, contentType = "application/json") {
    return fetch(url, { method: "POST", headers: { "Content-Type": contentType }, body });
  }

  it("returns a non-cacheable challenge", async () => {
    const response = await post(JSON.stringify({ licenseId: "42", address: wallet.address }));

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      challengeId: expect.stringMatching(/^[0-9a-f]{64}$/),
      message: expect.stringContaining(`Wallet address: ${wallet.address}`),
      expiresAt: expect.stringMatching(/\.\d{3}Z$/),
    });
  });

  it.each([
    { body: "{}", status: 400, error: "invalid_input" },
    { body: "{", status: 400, error: "invalid_json" },
    { body: "{}", contentType: "application/json; charset=bogus", status: 400, error: "invalid_json" },
    { body: JSON.stringify({ address: "a".repeat(1024) }), status: 413, error: "body_too_large" },
  ])("returns HTTP $status for $error", async ({ body, contentType, status, error }) => {
    const response = await post(body, contentType);

    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-type")).toMatch(/^application\/json/);
    expect(await response.json()).toEqual({ error });
  });
});
