# Personal Data Licensing Wallet backend

Express runs on the development machine, and Docker Compose runs PostgreSQL. Express handles wallet challenges and serves authorized dataset downloads. The frontend reads assets, licenses, and audit events directly from Sepolia and submits contract writes through MetaMask. A local command provisions files in PostgreSQL. [System architecture](../README.md#how-the-parts-fit-together)

## Local setup

Use Node.js 24.x with npm and a running Docker daemon with Compose. From the repository root, run:

```sh
cd backend
[ -f .env ] || cp .env.example .env
```

For a fresh database, replace the password placeholder in `.env` before starting PostgreSQL. Use single quotes around a password containing `$` so Compose reads it literally. If you have an existing database volume, keep the credentials that were used to initialize it. Run the remaining commands from `backend/`.

| Variable | Purpose |
| --- | --- |
| `POSTGRES_DB` | Database name used by Compose and the backend |
| `POSTGRES_USER` | PostgreSQL username |
| `POSTGRES_PASSWORD` | Local PostgreSQL password |
| `POSTGRES_PORT` | Published PostgreSQL port on `127.0.0.1`, defaults to `5432` |
| `PORT` | Backend HTTP port on `127.0.0.1`, defaults to `3001` |

PostgreSQL creates the database and user when it initializes the named volume. Update existing roles in PostgreSQL before changing the corresponding credentials in `.env`. Use `POSTGRES_PORT` if `5432` is already in use. Keep Express on port `3001` for the default Vite proxy.

```sh
docker compose up -d --wait db
npm ci
npm run db:init
npm run dev
```

`db:init` creates the `datasets` table if needed. Next, [load the demo file for Asset #3](#load-the-existing-demo-file-for-asset-3). For a compiled run, stop the development server with Ctrl+C, then use:

```sh
npm run build
npm run start
```

`npm run dev` and `npm run start` load `.env` when it exists. Environment variables already set in the shell take precedence. `npm run build` only compiles TypeScript.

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

## Load the existing demo file for Asset #3

After setup, open another terminal in `backend/` and load the repository's synthetic fitness fixture into the local database. Asset #3 is already registered on Sepolia, so this step uses a public chain read and a local database insert.

```sh
npm run --silent dataset:hash -- datasets/synthetic-fitness.json
npm run dataset:store -- 3 datasets/synthetic-fitness.json
```

The [synthetic fixture](datasets/synthetic-fitness.json) is **475 bytes** and contains fictional fitness metrics. Its registered SHA-256 is `0x000430f82873eb6cc02e341349c5be5a5102c40039683afe8196432cef69cb35`. If Asset #3 already has a row, the command reports a duplicate and preserves the existing bytes. Use the query below to verify that row.

Provisioning the file prepares the local data service. To download it, connect the recipient of a currently valid license for Asset #3. The previously demonstrated License #3 was revoked. Assets #1 and #2 have placeholder hashes and no provisioned files in the demo. A valid license for either asset can pass the authorization check and still receive `404 dataset_not_found`.

![Dataset provisioning from a local file and its registered Sepolia hash to a PostgreSQL row](../docs/diagrams/dataset-provisioning.svg)

[Editable draw.io diagram](../docs/diagrams/dataset-provisioning.drawio)

The CLI checks the returned asset ID and hash before storing the file. The asset ID links the local row to the public registration. Keeping provisioning separate lets a grader rebuild the local database without registering the same asset again.

Check the filename, size, and digest for the stored datasets:

```sh
docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
SELECT asset_id, filename, octet_length(content) AS bytes,
       '0x' || encode(sha256(content), 'hex') AS sha256, created_at
FROM datasets
ORDER BY asset_id;
SQL
```

PostgreSQL stores the file in `BYTEA`, preserving whitespace and line endings. Compare the row's digest with the file digest and the on-chain hash.

## Register and provision a new asset

Use this workflow for a new synthetic file. Registration is a Sepolia transaction and requires MetaMask and Sepolia ETH.

1. Run `npm run --silent dataset:hash -- /path/to/synthetic-file.json` and copy the `0x`-prefixed digest.
2. In **Data Assets**, open **Register Data Asset**, enter a category and the digest, then submit and confirm in MetaMask.
3. Open the confirmed transaction on Etherscan. Read the asset ID from `DataAssetRegistered`.
4. In `backend/`, run the commands below. Enter the confirmed decimal asset ID when prompted and use the exact file you hashed.

```sh
read -r ASSET_ID
npm run dataset:store -- "$ASSET_ID" /path/to/synthetic-file.json
```

## How a download works

![Authorized download sequence through the browser, MetaMask, Express, Sepolia, and PostgreSQL](../docs/diagrams/dataset-access-sequence.svg)

[Editable draw.io diagram](../docs/diagrams/dataset-access-sequence.drawio)

The signature proves who controls the wallet. The contract check answers a separate question about what that wallet may download at that moment. Express checks both independently of the browser so a stale badge or a direct API request cannot grant access. It then verifies the file against the registered hash before serving it. The comparison establishes that the bytes match the registration. The authenticity of the contents and ownership of the underlying data require separate evidence.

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

The backend recovers the wallet address from the signature and reads the license on Sepolia to obtain its asset ID. It calls `isLicenseValid` once with the recovered signer. If the license validity check succeeds, the backend reads the registered asset, fetches the stored `BYTEA` from PostgreSQL, and compares the SHA-256 of those exact bytes with the on-chain hash. Each attempt uses fresh reads at `latest`. A challenge remains consumed after a downstream failure, so request and sign a fresh one to retry.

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
