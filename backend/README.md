# Personal Data Licensing Wallet backend

The backend runs an Express server on the development machine and PostgreSQL in Docker Compose. `GET /health` runs `SELECT 1` through the PostgreSQL connection pool. Local commands initialize dataset storage and verify files against hashes registered on Sepolia. The download endpoint checks wallet identity, license validity, and dataset integrity before returning the stored bytes.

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

Run `npm test` for the health, dataset storage, authentication, and download tests. They work without Docker, MetaMask, or live Sepolia access.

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

A matching digest verifies that the bytes match the registered hash. Dataset ownership and the authenticity of its contents require separate evidence.

## Request a wallet authentication challenge

With the backend running, post a license ID as a positive decimal `uint256` string and the address you intend to sign with. The endpoint validates the address with Viem and uses its checksum form in the message. The example below requests a challenge for license 42. Use your own wallet address when prompted.

```sh
read -r WALLET_ADDRESS
curl -i http://127.0.0.1:3001/auth/challenge \
  -H 'Content-Type: application/json' \
  -d "{\"licenseId\":\"42\",\"address\":\"$WALLET_ADDRESS\"}"
```

| HTTP status | Response |
| --- | --- |
| `201 Created` | `challengeId`, `message`, and `expiresAt` with `Cache-Control: no-store` |
| `400 Bad Request` | `{"error":"invalid_input"}` for invalid fields or `{"error":"invalid_json"}` for an unreadable JSON body |
| `413 Content Too Large` | `{"error":"body_too_large"}` for JSON bodies over 1 KiB |
| `429 Too Many Requests` | `{"error":"challenge_capacity"}` when all 500 slots are occupied |
| `500 Internal Server Error` | `{"error":"internal_error"}` for an unexpected backend failure |

The wallet signs the exact UTF-8 `message` with MetaMask `personal_sign`. The message uses LF line breaks and has no trailing newline.

```text
Personal Data Licensing Wallet
Operation: dataset:access
License ID: {licenseId}
Wallet address: {address}
Chain ID: 11155111
Contract: 0x00776a5A8F03549808Cc6090Bb95278AB47491e3
Challenge ID: {challengeId}
Expires at: {expiresAt}
```

The challenge ID is a 32-byte random nonce encoded in lowercase hex. The expiry is in UTC ISO 8601 with milliseconds. The verifier is internal. It checks the expected license and operation, recovers the signer from the server-stored message, and requires a match with the bound wallet address. A well-formed signature for the expected context consumes the challenge before recovery, including when recovery fails. Malformed signatures and context mismatches leave an otherwise live challenge available. A challenge must be live both before and after recovery.

Challenges expire after five minutes. Issuance clears expired entries before checking capacity. The in-memory store is for a single backend process, and restarting it loses all outstanding challenges. The capacity limit bounds memory use. A caller can still fill all slots, so the limit alone offers limited abuse protection. This flow supports externally owned accounts. License validity is checked when the signed challenge is submitted for a download.

## Download a licensed dataset

Request a challenge for the license and sign the exact `message` returned. Send it to the same backend process with `POST /licenses/<licenseId>/dataset`. The URL license ID must match the challenge and be a positive decimal `uint256` string. The JSON body is limited to 1 KiB and carries the challenge ID and a standard `0x`-prefixed 65-byte `personal_sign` signature.

```json
{
  "challengeId": "<64 lowercase hex characters>",
  "signature": "<0x-prefixed signature>"
}
```

The backend recovers the wallet address from the signature and reads the license on Sepolia to obtain its asset ID. It calls `isLicenseValid` once with the recovered signer. On approval it reads the registered asset, fetches the stored `BYTEA` from PostgreSQL, and compares the SHA-256 of those exact bytes with the on-chain hash. Each attempt uses fresh reads at `latest`. A challenge remains consumed after a downstream failure, so request and sign a fresh one to retry.

HTTP `200 OK` returns the original binary bytes with `Content-Type: application/octet-stream`, `Content-Disposition: attachment` with a sanitized filename, and `X-Content-Type-Options: nosniff`. All download responses include `Cache-Control: no-store`. Errors return only a JSON `error` code.

| HTTP status | Error code | Cause |
| --- | --- | --- |
| `400 Bad Request` | `invalid_request` | Invalid license ID, unreadable JSON body, or missing or malformed credentials |
| `401 Unauthorized` | `authentication_failed` | Invalid signature, wrong signer or context, or an unavailable challenge |
| `403 Forbidden` | `access_denied` | The license is missing or inconsistent, or the contract denies access |
| `404 Not Found` | `dataset_not_found` | The linked asset or its stored dataset cannot be found |
| `413 Content Too Large` | `body_too_large` | The JSON body exceeds 1 KiB |
| `500 Internal Server Error` | `dataset_integrity_failed` | The stored bytes fail the SHA-256 check |
| `500 Internal Server Error` | `internal_error` | An unexpected backend failure occurred |
| `503 Service Unavailable` | `dependency_unavailable` | A Sepolia or PostgreSQL read failed |

From `backend/`, run the complete HTTP flow using ephemeral test wallets and controlled dependency responses. The tests sign real messages offline and require no wallet credentials, Docker, or Sepolia access.

```sh
npm test -- test/dataset-access.test.ts
```

Authorization reflects the blockchain state observed when the backend checks validity. Revocation or expiry may occur before the response finishes because the blockchain check and off-chain delivery are separate operations. Revocation prevents future downloads once the backend observes it. Previously downloaded copies remain with their recipients.

The backend is the trusted access gateway. Direct access to its database or filesystem bypasses the license check, and the gateway cannot enforce the consumer's declared purpose after delivery.
