import express from "express";
import type { ErrorRequestHandler, Request, Response } from "express";
import { createWalletAuth } from "./wallet-auth.ts";

const handleChallengeJsonError: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  const type = error && typeof error === "object" && "type" in error ? error.type : undefined;
  if (type === "entity.parse.failed") {
    response.set("Cache-Control", "no-store").status(400).json({ error: "invalid_json" });
  } else if (type === "entity.too.large") {
    response.set("Cache-Control", "no-store").status(413).json({ error: "body_too_large" });
  } else {
    next(error);
  }
};

export function createApp(checkDatabase: () => Promise<unknown>) {
  const app = express();
  const walletAuth = createWalletAuth();

  app.get("/health", async (_request, response) => {
    response.set("Cache-Control", "no-store");

    try {
      await checkDatabase();
    } catch {
      response.status(503).json({ status: "unavailable", database: "down" });
      return;
    }

    response.json({ status: "ok", database: "up" });
  });

  app.post("/auth/challenge", express.json({ limit: "1kb" }), (request: Request, response: Response) => {
    const body = request.body as { licenseId?: unknown; address?: unknown } | undefined;
    const result = walletAuth.issueChallenge(body?.licenseId, body?.address);
    response.set("Cache-Control", "no-store");

    if (!result.ok) {
      response.status(result.error === "challenge_capacity" ? 429 : 400).json({ error: result.error });
      return;
    }

    response.status(201).json(result.challenge);
  }, handleChallengeJsonError);

  return app;
}
