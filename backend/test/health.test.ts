import { once } from "node:events";
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.ts";

describe("GET /health", () => {
  const checkDatabase = vi.fn<() => Promise<unknown>>();
  let server: Server;
  let url: string;

  beforeAll(async () => {
    server = createApp(checkDatabase, {
      readLicense: async () => ({ id: 0n, dataAssetId: 0n }),
      isLicenseValid: async () => false,
      readAsset: async () => ({ id: 0n, dataHash: "" }),
      readDataset: async () => null,
    }).listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No HTTP port assigned");
    url = `http://127.0.0.1:${address.port}/health`;
  });

  afterAll(async () => {
    if (!server?.listening) return;
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  beforeEach(() => checkDatabase.mockReset());

  it("returns HTTP 200 after a successful database check", async () => {
    checkDatabase.mockResolvedValueOnce(undefined);

    const response = await fetch(url);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "ok", database: "up" });
    expect(checkDatabase).toHaveBeenCalledTimes(1);
  });

  it("returns HTTP 503 without exposing database error details", async () => {
    checkDatabase.mockRejectedValueOnce(new Error("PostgreSQL connection refused"));

    const response = await fetch(url);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable", database: "down" });
  });

  it("reports recovery on the next successful check", async () => {
    checkDatabase.mockRejectedValueOnce(new Error("Connection timed out"));
    checkDatabase.mockResolvedValueOnce(undefined);

    const unavailable = await fetch(url);
    expect(unavailable.status).toBe(503);
    await unavailable.json();

    const recovered = await fetch(url);
    expect(recovered.status).toBe(200);
    expect(await recovered.json()).toEqual({ status: "ok", database: "up" });
    expect(checkDatabase).toHaveBeenCalledTimes(2);
  });
});
