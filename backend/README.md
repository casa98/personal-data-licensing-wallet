# Personal Data Licensing Wallet backend

The backend runs an Express server on the development machine and PostgreSQL in Docker Compose. `GET /health` runs `SELECT 1` through the PostgreSQL connection pool. Local commands initialize dataset storage and verify files against hashes registered on Sepolia.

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

Run `npm test` for the health and dataset tests. The automated tests use controlled database and blockchain responses and work without Docker.

Stop the backend with Ctrl+C and run `docker compose stop db` to stop PostgreSQL and preserve its named volume.

## Register and store the synthetic dataset

Run these commands from `backend/` with your local `.env` configured.

```sh
docker compose up -d --wait db
npm ci
npm run db:init
npm run --silent dataset:hash -- datasets/synthetic-fitness.json
```

`db:init` creates the `datasets` table if it is missing and can be rerun on an initialized volume. The fixture at `datasets/synthetic-fitness.json` contains fictional dates and daily fitness metrics. Real private datasets belong outside the source repository.

1. Copy the `0x`-prefixed SHA-256 digest printed by the hash command.
2. In the frontend, connect your MetaMask account on Sepolia. In **Register Data Asset**, enter `Synthetic daily fitness` as the category and paste the digest into **Data hash**. Submit the transaction and wait for confirmation.
3. Follow the transaction link and read `id` from the `DataAssetRegistered` event. Use that new ID and leave the existing placeholder assets #1 and #2 untouched.
4. Run the following commands in the backend terminal. Paste the confirmed decimal ID when `read` waits for input, then store the same file you hashed.

```sh
read -r ASSET_ID
npm run dataset:store -- "$ASSET_ID" datasets/synthetic-fitness.json
```

The local storage command reads the asset from the public Sepolia RPC and inserts the file only if the returned ID and registered hash match. It reports any failure with a nonzero exit status. A second insert for the same asset leaves the existing row intact.

Use the following query to check the filename, size, and digest for each stored dataset.

```sh
docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
SELECT asset_id, filename, octet_length(content) AS bytes,
       '0x' || encode(sha256(content), 'hex') AS sha256, created_at
FROM datasets
ORDER BY asset_id;
SQL
```

Find the row for your confirmed ID and compare its digest with the file digest and the on-chain hash. `BYTEA` preserves the original bytes, including whitespace and line endings. `NUMERIC(78,0)` stores the entire positive `uint256` range exactly. The command validates the ID as `bigint` and sends it to PostgreSQL as a decimal string.

A matching digest verifies that the bytes match the registered hash. Dataset ownership and the authenticity of its contents require separate evidence. Wallet authentication and license-based authorization for dataset delivery are later milestones.
