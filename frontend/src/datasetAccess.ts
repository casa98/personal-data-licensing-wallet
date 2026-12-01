import type { Address, Hex } from "viem";

export class DatasetAccessError extends Error {}

const unexpectedResponse = "The dataset service returned an unexpected response. Check that the backend is running and try again.";
const connectionError = "Could not reach the dataset service. Check that the backend is running and try again.";
const errorMessages = {
  invalid_input: "Could not request a challenge for this license and wallet. Refresh your licenses and try again.",
  invalid_json: "The dataset service could not read the challenge request. Try again.",
  invalid_request: "The dataset service could not read the download request. Try again.",
  body_too_large: "The dataset access request was too large. Try again.",
  challenge_capacity: "The dataset service has too many active challenges. Wait a few minutes and try again.",
  authentication_failed: "The wallet signature could not be verified or the challenge expired. Try again to sign a fresh challenge.",
  access_denied: "This wallet does not have a valid license for the dataset. Refresh your licenses to check its status.",
  dataset_not_found: "No dataset is available for this license.",
  dataset_integrity_failed: "The dataset failed its integrity check. Contact the data owner.",
  dependency_unavailable: "The dataset service could not reach Sepolia or PostgreSQL. Try again shortly.",
  internal_error: "The dataset service encountered an error. Try again shortly.",
};

async function postDatasetRequest<T>(
  path: string, body: object, status: number, signal: AbortSignal,
  timeout: { ms: number; message: string }, readBody: (response: Response) => Promise<T>,
) {
  const deadline = new AbortController();
  const requestSignal = AbortSignal.any([signal, deadline.signal]);
  const timer = window.setTimeout(() => deadline.abort(new DatasetAccessError(timeout.message)), timeout.ms);
  try {
    requestSignal.throwIfAborted();
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: requestSignal,
    }).catch(() => {
      throw new DatasetAccessError(connectionError);
    });

    requestSignal.throwIfAborted();
    if (response.status !== status) {
      const error: { error?: unknown } | null = await response.json().catch(() => null);
      const code = error?.error;
      if (typeof code === "string" && Object.hasOwn(errorMessages, code)) {
        throw new DatasetAccessError(errorMessages[code as keyof typeof errorMessages]);
      }
      throw new DatasetAccessError(unexpectedResponse);
    }

    const result = await readBody(response);
    requestSignal.throwIfAborted();
    return result;
  } catch (error) {
    requestSignal.throwIfAborted();
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

function mediaType(response: Response) {
  return response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
}

export function requestDatasetChallenge(licenseId: bigint, address: Address, signal: AbortSignal) {
  return postDatasetRequest("/api/auth/challenge", { licenseId: licenseId.toString(), address }, 201, signal, {
    ms: 15_000, message: "The dataset challenge request timed out. Check that the backend is running and try again.",
  }, async (response) => {
    if (mediaType(response) !== "application/json") throw new DatasetAccessError(unexpectedResponse);
    const body: { challengeId?: unknown; message?: unknown; expiresAt?: unknown } | null = await response.json().catch(() => null);
    if (typeof body?.challengeId !== "string" || !/^[0-9a-f]{64}$/.test(body.challengeId)
      || typeof body.message !== "string" || body.message.trim() === ""
      || typeof body.expiresAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(body.expiresAt)
      || !Number.isFinite(Date.parse(body.expiresAt))) {
      throw new DatasetAccessError(unexpectedResponse);
    }
    return { challengeId: body.challengeId, message: body.message };
  });
}

function attachmentFilename(header: string | null) {
  if (!header || !/^attachment(?:\s*;|$)/i.test(header)) return "dataset.bin";

  const extended = /;\s*filename\*\s*=\s*utf-8'[^']*'([^;]+)/i.exec(header)?.[1];
  let filename: string | undefined;
  if (extended) {
    try { filename = decodeURIComponent(extended.trim()); } catch { /* Use the plain filename. */ }
  }
  if (!filename) {
    const plain = /;\s*filename\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;]+))/i.exec(header);
    filename = plain?.[1]?.replace(/\\(.)/g, "$1") ?? plain?.[2];
  }

  // eslint-disable-next-line no-control-regex -- Download names must not contain control characters.
  const safe = filename?.replace(/[\\/:*?"<>|\x00-\x1f\x7f-\x9f]/g, "_").trim();
  return safe && safe !== "." && safe !== ".." ? safe : "dataset.bin";
}

export function requestDataset(licenseId: bigint, challengeId: string, signature: Hex, signal: AbortSignal) {
  return postDatasetRequest(`/api/licenses/${licenseId.toString()}/dataset`, { challengeId, signature }, 200, signal, {
    ms: 90_000, message: "The dataset request timed out. Try again to sign a fresh challenge.",
  }, async (response) => {
    if (mediaType(response) !== "application/octet-stream") throw new DatasetAccessError(unexpectedResponse);
    const blob = await response.blob().catch(() => { throw new DatasetAccessError(connectionError); });
    return { blob, filename: attachmentFilename(response.headers.get("content-disposition")) };
  });
}

export function downloadDataset({ blob, filename }: { blob: Blob; filename: string }) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
