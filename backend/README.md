# Personal Data Licensing Wallet backend

This milestone runs an Express server on the development machine and PostgreSQL in Docker Compose. `GET /health` runs `SELECT 1` through the shared PostgreSQL connection pool.

## Local setup

Use Node.js 24.x with npm and a running Docker daemon with Compose. From the repository root, run:

```sh
cd backend
cp .env.example .env
```

Set a local password in `.env` before starting PostgreSQL. Use single quotes around a password containing `$` so Compose reads it literally. Run the remaining commands from `backend/`.

| Variable | Purpose |
| --- | --- |
| `POSTGRES_DB` | Database name used by Compose and the backend |
| `POSTGRES_USER` | PostgreSQL username |
| `POSTGRES_PASSWORD` | Local PostgreSQL password |
| `POSTGRES_PORT` | Published PostgreSQL port on `127.0.0.1`, defaults to `5432` |
| `PORT` | Backend HTTP port on `127.0.0.1`, defaults to `3001` |

PostgreSQL creates the database and user and sets the password when it first initializes the named volume. Editing the initialization values in `.env` later does not update an existing database or role. Keep the values in sync with the database if you change them using PostgreSQL. Use `POSTGRES_PORT` to choose a different host port if `5432` is already in use.

```sh
docker compose up -d --wait db
npm ci
npm run dev
```

`npm run dev` uses Node's native TypeScript execution and watch mode. For a compiled run, stop the development server with Ctrl+C, then use:

```sh
npm run build
npm run start
```

Both commands load `.env` when it exists. Environment variables already set in the shell take precedence.

## Verify health and recovery

With the backend running, use another terminal in `backend/`:

```sh
curl -i http://127.0.0.1:3001/health
docker compose stop db
curl -i http://127.0.0.1:3001/health
docker compose up -d --wait db
curl -i http://127.0.0.1:3001/health
```

The expected sequence is HTTP `200` with `{"status":"ok","database":"up"}`, HTTP `503` with `{"status":"unavailable","database":"down"}`, and HTTP `200` again on the same backend process. Adjust the URL if you changed `PORT`.

Run the automated route tests with `npm test`. They use a controlled database check and work without Docker.

Stop the backend with Ctrl+C and run `docker compose stop db` to stop PostgreSQL and preserve its named volume.
