# Personal Data Licensing Wallet frontend

The React and TypeScript frontend uses Viem to read the deployed contract and MetaMask to sign wallet actions. Express and PostgreSQL are needed when you request a dataset download. [System architecture and deployment](../README.md#how-the-parts-fit-together)

## Start locally

Use Node.js 24.x with npm. From the repository root:

```sh
cd frontend
npm ci
npm run dev
```

Open the URL Vite prints. To try a download, start the services in the [backend setup guide](../backend/README.md#local-setup). The Vite dev server sends browser requests under `/api` to Express at `127.0.0.1:3001` after removing the prefix. A separately hosted frontend needs equivalent routing. [Vite proxy configuration](vite.config.ts)

## The four tabs

| Tab | What to do there |
| --- | --- |
| **Data Assets** | Browse registered assets and expand **Details** for addresses, hashes, timestamps, and copy controls. Open **Register Data Asset** to submit a new asset or select **Request License** on an eligible asset. |
| **License Requests** | Inspect incoming requests for assets you own and outgoing requests you submitted. The owner can approve or reject a pending request. |
| **Licenses** | Inspect granted and received licenses, accept or revoke where eligible, check validity, or request a dataset download. |
| **Audit History** | Browse public on-chain events by block range and open their Etherscan links. |

The wallet panel and transaction feedback stay visible across tabs. The app keeps form drafts and audit results when you switch tabs. The cards show actions and important messages first, with technical fields in **Details**. Account changes filter the already loaded records. A single account can own assets and request other assets.

## Read and write on Sepolia

**Data Assets** and **Audit History** are public. The app uses a public Sepolia RPC for contract reads and event logs, regardless of the network selected in MetaMask. If a read fails or a confirmed change takes time to appear, use the relevant **Retry** or **Refresh** button. Public reads need no signature or gas.

For a contract write, connect MetaMask, select Sepolia using the wallet panel, and use an account funded with Sepolia ETH. The app first simulates the transaction, then asks MetaMask to sign and submit it. If the receipt cannot be confirmed, check Etherscan before choosing **I’ve checked the transaction**. This releases the app’s write lock while the outcome remains unverified.

- **Register.** In **Data Assets**, open **Register Data Asset**. Enter a category and a nonzero hash with `0x` followed by 64 hexadecimal characters, then click **Register Asset**. The account that registers the asset becomes its owner. To register and provision a new file, follow the [backend registration guide](../backend/README.md#register-and-provision-a-new-asset).
- **Request and review.** In **Data Assets**, select **Request License**, choose a purpose, and enter a positive whole number of days. After confirmation, open **License Requests** to see it under **Outgoing requests**. The asset owner sees it under **Incoming requests** and can choose **Approve** or **Reject**. Approval creates the license and starts the clock. Use ordinary demo durations.
- **Accept, check, or revoke.** In **Licenses**, the recipient can choose **Accept License** before the license expires or is revoked. The owner can revoke any unrevoked license for their asset. **Check validity** asks the contract about the license's intended recipient, even when the owner clicks it. The displayed badge uses the last retrieved block timestamp and may lag behind that check. [License lifecycle diagram](../README.md#licensing-lifecycle)

### Where the rules are enforced

The frontend guides the user away from requests for their own assets, duplicate pending requests, and requests when the same account has an unexpired, unrevoked license for the asset, regardless of purpose. These are UI eligibility checks. The contract enforces asset ownership for review and revocation, recipient identity for acceptance, and the required lifecycle conditions. The backend authorizes each download using the recovered wallet signer and current on-chain validity. The browser’s **Active** badge is useful feedback, but the backend makes its own decision.

## Access a licensed dataset

1. Start the local dataset service and connect the recipient’s MetaMask account on Sepolia. Open **Licenses → Received licenses** and choose **Access Dataset** on an active license. Use **Refresh licenses** if the displayed state is stale.
2. Review and sign the download challenge in MetaMask. The signature proves control of the wallet for this attempt. It uses no gas and creates no transaction.
3. After the backend verifies the license and file, the card shows **Download initiated**. Check your browser’s downloads. Use a valid received license linked to the asset ID you provisioned. The existing demo asset is #3. [Provision the existing fixture and verify its hash](../backend/README.md#load-the-existing-demo-file-for-asset-3)

If you decline the signature, choose **Access Dataset** again to get a new challenge. Changing accounts or networks, or disconnecting during access, cancels the attempt. Respond to or dismiss any open MetaMask prompt before retrying. You can change app tabs while keeping the same wallet context.

If the backend denies access, check the selected recipient and refresh the license. A valid license for an asset with no local file returns `404 dataset_not_found`. If the service is unreachable, verify that Express and PostgreSQL are running and that you opened the frontend through Vite.

## Inspect audit history

**Audit History** starts with up to the latest 1,000 Sepolia blocks, beginning no earlier than deployment block `12171248`. Enter **From block** and **To block**, then click **Load range**. Both endpoints count toward the 1,000-block limit.

| Block range | Demo history |
| --- | --- |
| `12174490–12174510` | Initial Asset #1 registration |
| `12239000–12239650` | Earlier licensing lifecycle, including License #2 |
| `12249000–12249700` | License #3 lifecycle |

The panel lists events newest first. Approval and the resulting grant have separate entries with the same transaction link. **Refresh history** reloads the applied range, and **Recent activity** returns to the recent window. An empty result refers to the selected range. Audit History shows historical contract events. Use **Licenses** to inspect current validity.

## Checks

From `frontend/`:

```sh
npm run build
npm run lint
npm test
```

The frontend tests use controlled RPC responses and a mock wallet provider. They send no transactions.
