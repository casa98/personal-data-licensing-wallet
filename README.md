# Personal Data Licensing Wallet

A prototype for licensing access to a dataset. The Solidity contract on Ethereum Sepolia records who owns each asset, who can use it, and how long the license lasts. The dataset itself stays in PostgreSQL. The local backend checks the recipient's wallet and license before returning the file.

**Deployed contract** `0x00776a5A8F03549808Cc6090Bb95278AB47491e3` on Sepolia (chain ID `11155111`), deployed at block `12171248`. [View on Sepolia Etherscan](https://sepolia.etherscan.io/address/0x00776a5A8F03549808Cc6090Bb95278AB47491e3)

- [Frontend guide](frontend/README.md) for the four tabs and MetaMask workflow.
- [Backend guide](backend/README.md) for local setup, loading the demo file, and the download API.

## Quick start

Use Node.js 24.x with npm. Internet access is needed for public Sepolia reads. MetaMask is needed for wallet actions, and accounts submitting transactions need Sepolia ETH. Docker Compose is needed for the local dataset service.

Start the frontend from the repository root:

```sh
cd frontend
npm ci
npm run dev
```

Open the URL Vite prints, normally `http://localhost:5173/`. Start with **Data Assets** or **Audit History**, which work without a connected wallet or local database. To complete a download with your own wallets, follow [Run an end-to-end demo](#run-an-end-to-end-demo). To reuse the existing Sepolia registration for local provisioning and historical inspection, follow [Load the existing demo file for Asset #3](backend/README.md#load-the-existing-demo-file-for-asset-3).

## How the parts fit together

![System architecture showing the browser, local services, and Ethereum Sepolia](docs/diagrams/wallet-system-architecture.svg)

The browser reads public chain data directly, so browsing and audit history work while the local dataset service is stopped. MetaMask submits contract transactions and returns signed download challenges to the frontend. Express comes into play when the browser asks for a challenge or a file. The provisioning CLI loads files into PostgreSQL separately from the browser workflow. [Editable draw.io diagram](docs/diagrams/wallet-system-architecture.drawio)

**Why split storage this way?** Sepolia is public, so the contract stores a hash and licensing metadata while the file stays behind the backend. The backend checks the chain itself because a license badge in the browser can be stale and an API caller can bypass the UI. Before sending the file, the backend compares the SHA-256 of the stored bytes with the registered hash. A match verifies that the bytes correspond to the registered digest. Claims about who created the data or whether its contents are true require separate evidence.

## Licensing lifecycle

1. **Register an asset.** An owner registers a category and file hash on Sepolia using MetaMask. The local provisioning command can then match the file to the registered asset ID and store it.
2. **Request and review.** A recipient requests an asset for a purpose and duration. The asset owner approves or rejects the request. Approval grants the license and starts its expiry clock in the same transaction.
3. **Accept and download.** The intended recipient accepts the license on Sepolia. With a valid license and a provisioned file, the recipient can request a download and sign a separate MetaMask message. The backend verifies the signer, checks the license, then verifies the file hash and returns the original bytes.
4. **Expire or revoke.** Expiry or owner revocation blocks future downloads once the backend observes that state. Recipients retain copies they already downloaded.

![License lifecycle from request and approval through acceptance, expiry, or revocation](docs/diagrams/license-lifecycle.svg)

[Editable draw.io diagram](docs/diagrams/license-lifecycle.drawio)

The contract emits events for registration, requests, review decisions, grants, acceptance, and revocation. Approval and grant appear as separate events from one transaction. Expiry is derived from the recorded timestamp. Validity checks, wallet signatures, and downloads leave no lifecycle event. To see the demo’s request, grant, acceptance, and revocation, load blocks `12249000–12249700` in **Audit History**. Asset #3 was registered at block `12244804`. [Demo grant transaction](https://sepolia.etherscan.io/tx/0x66b81f4b027be8f38adb0d9e5a36cdd35fd90a8dcf8f124e309e16fd426398b4)

## Run an end-to-end demo

The existing Asset #3 is useful for [loading the demo file](backend/README.md#load-the-existing-demo-file-for-asset-3) and [inspecting its licensing history](frontend/README.md#inspect-audit-history). Its original owner must approve any new request for that asset.

For an independent demo, use two of your own MetaMask accounts, **Wallet A** and **Wallet B**, both funded with Sepolia ETH. Start the frontend and local dataset service.

1. **Wallet A** registers a new asset using the SHA-256 hash of the [synthetic fitness fixture](backend/datasets/synthetic-fitness.json). Use the newly assigned asset ID to provision that exact file in PostgreSQL. [Register and provision an asset](backend/README.md#register-and-provision-a-new-asset)
2. **Wallet B** requests a license for the new asset. Switch to **Wallet A** and approve it in **License Requests**. [Request and review instructions](frontend/README.md#read-and-write-on-sepolia)
3. **Wallet B** accepts the license in **Licenses**, chooses **Access Dataset**, and signs the download message in MetaMask. [Download instructions](frontend/README.md#access-a-licensed-dataset)
4. Optionally, **Wallet A** revokes the license. Switch back to **Wallet B**, refresh **Licenses**, and check that validity is false and **Access Dataset** is unavailable.

## Checks

From the repository root:

```sh
npm ci
npm --prefix backend ci
npm --prefix frontend ci

npx hardhat --network hardhatMainnet test
npm --prefix backend test
npm --prefix frontend test
npm --prefix backend run build
npm --prefix frontend run lint
npm --prefix frontend run build
```

The final verification run passed 22 smart contract tests, 80 backend tests, and 171 frontend tests. The contract suite uses Hardhat’s local simulated network. The application suites use controlled dependencies and require no live Sepolia, Docker, or MetaMask session.
