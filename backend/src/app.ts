import express from "express";

export function createApp(checkDatabase: () => Promise<unknown>) {
  const app = express();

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

  return app;
}
