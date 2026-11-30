import express from "express";
import type { ErrorRequestHandler, Request, Response } from "express";
import type { Address } from "viem";
import { hashDataset } from "./datasets.ts";
import { parsePositiveUint256 } from "./ids.ts";
import { createWalletAuth, datasetAccessOperation, isMessageSignature } from "./wallet-auth.ts";

export type DatasetAccessReads = {
  readLicense(licenseId: bigint): Promise<{ id: bigint; dataAssetId: bigint }>;
  isLicenseValid(licenseId: bigint, recipient: Address): Promise<boolean>;
  readAsset(assetId: bigint): Promise<{ id: bigint; dataHash: string }>;
  readDataset(assetId: bigint): Promise<{ filename: string; content: Buffer } | null>;
};

const parseJsonBody = express.json({ limit: "1kb" });
const dependencyUnavailable = new Error("Dataset access dependency unavailable");

function errorStatus(error: unknown) {
  if (error && typeof error === "object" && "status" in error && typeof error.status === "number") {
    return error.status;
  }
}

function handleJsonError(code: "invalid_json" | "invalid_request"): ErrorRequestHandler {
  return (error: unknown, _request, response, next) => {
    const status = errorStatus(error);
    if (status === 413) {
      response.status(413).json({ error: "body_too_large" });
    } else if (status !== undefined && status >= 400 && status < 500) {
      response.status(400).json({ error: code });
    } else {
      next(error);
    }
  };
}

const handleRequestError: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  response.removeHeader("Content-Disposition");
  response.type("application/json");
  if (error instanceof URIError && errorStatus(error) === 400) {
    response.status(400).json({ error: "invalid_request" });
  } else if (error === dependencyUnavailable) {
    response.status(503).json({ error: "dependency_unavailable" });
  } else {
    response.status(500).json({ error: "internal_error" });
  }
};

async function readAccessDependency<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch {
    throw dependencyUnavailable;
  }
}

function safeFilename(filename: string) {
  const cleaned = filename.replace(/[/\\\x00-\x1f\x7f-\x9f]/g, "_").trim();
  return cleaned && cleaned !== "." && cleaned !== ".." ? cleaned : "dataset";
}

export function createApp(checkDatabase: () => Promise<unknown>, access: DatasetAccessReads) {
  const app = express();
  const walletAuth = createWalletAuth();

  app.use((_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });

  app.get("/health", async (_request, response) => {
    try {
      await checkDatabase();
    } catch {
      response.status(503).json({ status: "unavailable", database: "down" });
      return;
    }

    response.json({ status: "ok", database: "up" });
  });

  app.post("/auth/challenge", parseJsonBody, handleJsonError("invalid_json"), (request: Request, response: Response) => {
    const body = request.body as { licenseId?: unknown; address?: unknown } | undefined;
    const result = walletAuth.issueChallenge(body?.licenseId, body?.address);

    if (!result.ok) {
      response.status(result.error === "challenge_capacity" ? 429 : 400).json({ error: result.error });
      return;
    }

    response.status(201).json(result.challenge);
  });

  app.post(
    "/licenses/:licenseId/dataset",
    parseJsonBody,
    handleJsonError("invalid_request"),
    async (request: Request, response: Response) => {
      const body = request.body as { challengeId?: unknown; signature?: unknown } | undefined;
      if (typeof body?.challengeId !== "string" || !/^[0-9a-f]{64}$/.test(body.challengeId)
        || !isMessageSignature(body.signature)) {
        response.status(400).json({ error: "invalid_request" });
        return;
      }

      let licenseId: bigint;
      try {
        licenseId = parsePositiveUint256(request.params.licenseId, "License ID");
      } catch {
        response.status(400).json({ error: "invalid_request" });
        return;
      }

      const signer = await walletAuth.verifyChallenge(body.challengeId, body.signature, {
        licenseId, operation: datasetAccessOperation,
      });
      if (!signer) {
        response.set("WWW-Authenticate", "WalletSignature").status(401).json({ error: "authentication_failed" });
        return;
      }

      const license = await readAccessDependency(() => access.readLicense(licenseId));
      if (license.id !== licenseId || license.dataAssetId <= 0n) {
        response.status(403).json({ error: "access_denied" });
        return;
      }

      const valid = await readAccessDependency(() => access.isLicenseValid(licenseId, signer.address));
      if (!valid) {
        response.status(403).json({ error: "access_denied" });
        return;
      }

      const assetId = license.dataAssetId;
      const asset = await readAccessDependency(() => access.readAsset(assetId));
      if (asset.id !== assetId) {
        response.status(404).json({ error: "dataset_not_found" });
        return;
      }

      const dataset = await readAccessDependency(() => access.readDataset(assetId));
      if (!dataset) {
        response.status(404).json({ error: "dataset_not_found" });
        return;
      }

      if (hashDataset(dataset.content) !== asset.dataHash.toLowerCase()) {
        response.status(500).json({ error: "dataset_integrity_failed" });
        return;
      }

      response.attachment(safeFilename(dataset.filename))
        .type("application/octet-stream")
        .set("X-Content-Type-Options", "nosniff")
        .set("Content-Length", String(dataset.content.length))
        .status(200).end(dataset.content);
    },
  );

  app.use(handleRequestError);

  return app;
}
