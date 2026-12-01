// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { downloadDataset, requestDataset, requestDatasetChallenge } from "./datasetAccess";

const address = "0x1111111111111111111111111111111111111111";
const challengeId = "a".repeat(64);
const challenge = { challengeId, message: "Sign this message\n ", expiresAt: "2026-11-30T21:40:00.000Z" };
const signature = `0x${"11".repeat(65)}` as const;
const signal = new AbortController().signal;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function respond(response: Response) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(response));
}

it.each([
  { ...challenge, challengeId: "invalid" },
  { ...challenge, message: " " },
  { ...challenge, expiresAt: "invalid" },
])("rejects malformed challenge data before signing", async (body) => {
  respond(Response.json(body, { status: 201 }));
  await expect(requestDatasetChallenge(1n, address, signal)).rejects.toThrow("unexpected response");
});

it("rejects challenge data returned with the wrong status", async () => {
  respond(Response.json(challenge, { status: 200 }));
  await expect(requestDatasetChallenge(1n, address, signal)).rejects.toThrow("unexpected response");
});

it("rejects a challenge with an unexpected media type", async () => {
  respond(new Response(JSON.stringify(challenge), { status: 201 }));
  await expect(requestDatasetChallenge(1n, address, signal)).rejects.toThrow("unexpected response");
});

it.each([
  ['attachment; filename="step counts.json"', "step counts.json"],
  ["attachment; filename=fitness.json", "fitness.json"],
  ["attachment; filename=fitness.json; filename*=UTF-8''p%C3%A4ev.json", "päev.json"],
  ["attachment; filename*=UTF-8''a%2Fb%5Cfitness%00.json", "a_b_fitness_.json"],
  ["attachment; filename=fitness.json; filename*=UTF-8''%XX", "fitness.json"],
  ["attachment; filename=..", "dataset.bin"],
  [null, "dataset.bin"],
])("preserves binary bytes and handles attachment header %s", async (header, expectedFilename) => {
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x7b, 0x7d, 0x0d, 0x0a, 0x00, 0xff]);
  const headers = new Headers({ "Content-Type": "application/octet-stream" });
  if (header) headers.set("Content-Disposition", header);
  respond(new Response(bytes, { headers }));

  const dataset = await requestDataset(1n, challengeId, signature, signal);
  expect(dataset.filename).toBe(expectedFilename);
  expect(Array.from(new Uint8Array(await dataset.blob.arrayBuffer()))).toEqual(Array.from(bytes));
});

it("rejects a JSON response even if its status is 200", async () => {
  respond(Response.json({ error: "access_denied" }));
  await expect(requestDataset(1n, challengeId, signature, signal)).rejects.toThrow("unexpected response");
});

it.each([
  [400, "invalid_input", "Could not request a challenge"],
  [400, "invalid_json", "could not read the challenge request"],
  [400, "invalid_request", "could not read the download request"],
  [401, "authentication_failed", "signature could not be verified"],
  [403, "access_denied", "does not have a valid license"],
  [404, "dataset_not_found", "No dataset is available"],
  [413, "body_too_large", "request was too large"],
  [429, "challenge_capacity", "too many active challenges"],
  [500, "dataset_integrity_failed", "failed its integrity check"],
  [500, "internal_error", "service encountered an error"],
  [503, "dependency_unavailable", "could not reach Sepolia or PostgreSQL"],
] as const)("shows a safe message for HTTP %s %s", async (status, error, message) => {
  respond(Response.json({ error, details: "private error details" }, { status }));
  await expect(requestDataset(1n, challengeId, signature, signal)).rejects.toThrow(message);
});

it("uses a fallback for unexpected backend errors and recognizes connectivity failures", async () => {
  respond(new Response("<h1>Private details</h1>", { status: 502 }));
  await expect(requestDataset(1n, challengeId, signature, signal)).rejects.toThrow("unexpected response");

  vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("Private network error")));
  await expect(requestDatasetChallenge(1n, address, signal)).rejects.toThrow("Could not reach the dataset service");
});

it("clicks a temporary download link and releases its URL afterward", () => {
  vi.useFakeTimers();
  const createObjectURL = vi.fn(() => "blob:dataset");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = createObjectURL;
    static revokeObjectURL = revokeObjectURL;
  });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.href).toBe("blob:dataset");
    expect(this.download).toBe("fitness.json");
    expect(this.isConnected).toBe(true);
  });
  const blob = new Blob([new Uint8Array([0x00, 0xff])]);

  downloadDataset({ blob, filename: "fitness.json" });

  expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(blob);
  expect(click).toHaveBeenCalledTimes(1);
  expect(document.querySelector("a[download]")).toBeNull();
  expect(revokeObjectURL).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:dataset");
});
