# Personal Data Licensing Wallet frontend

A React and TypeScript app built with Vite. Viem browses and registers assets and submits and reviews license requests on the existing **DataLicensing** contract at `0x00776a5A8F03549808Cc6090Bb95278AB47491e3` on **Sepolia (11155111)**.

## Local development

Use Node.js 22.13+ on the 22.x line, or Node.js 24 LTS.

```sh
cd frontend
npm ci
npm run dev
```

Open the URL printed by Vite to browse registered assets. The app uses Viem’s default public Sepolia RPC to read the next available ID and the assets below that ID. Browsing works without a wallet.

Use the MetaMask browser extension to connect an account. The wallet panel shows the selected network and offers **Switch to Sepolia** when another chain is active. Account or network changes in MetaMask update the panel. Public reads stay on Sepolia regardless of the wallet’s network.

## Register a test asset

1. Connect a MetaMask account funded with Sepolia ETH. Select Sepolia using the wallet panel.
2. Enter a category and a synthetic data hash in **Register Data Asset**. Enter `0x` followed by 64 hexadecimal characters, with at least one nonzero digit. Keep the dataset off-chain.
3. Click **Register Asset**. Viem simulates the call against Sepolia, then requests the transaction through MetaMask. Review and approve it in MetaMask.
4. Open the transaction hash on Sepolia Etherscan. Once the app displays **Registration confirmed**, check the refreshed list for the new asset and inspect the `DataAssetRegistered` event in Etherscan.

Any connected Sepolia account can register and becomes the owner of the asset it submits. Demo labels are for display. MetaMask manages signing. The frontend requires no private key, seed phrase, RPC credential, or environment file.

If the app cannot verify confirmation, check the transaction on Etherscan and click **I’ve checked the transaction** to unlock the form. Your acknowledgement leaves the outcome unverified. If a confirmed asset is missing from the list, click **Refresh assets** to fetch the latest state. Use **Retry read** if the list failed to load.

## Request and review licenses

1. Connect a wallet to view **My License Requests**, grouped as incoming requests for assets you own and outgoing requests you submitted. To submit a request, connect a MetaMask account funded with Sepolia ETH, choose **Request License** on an asset, and select a purpose and a positive whole number of days. Submit and approve the transaction in MetaMask.
2. Once confirmed, the request appears as **PENDING**. Switch MetaMask to the asset's on-chain owner on Sepolia to see **Approve** and **Reject**. Unrelated requests are excluded from this account-specific view.
3. Approve or reject the request and wait for **APPROVED** or **REJECTED**. Approval creates the license in the same transaction. The license period starts at approval and the license initially awaits acceptance. Inspect the approval's `LicenseGranted` event and resulting license on Etherscan. A rejection emits no `LicenseGranted` event.

If the request list is stale, use **Refresh requests**. If a read fails, use **Retry requests**. Transaction confirmation stays visible while the list refreshes. Only one write can be pending at a time. An unconfirmed write keeps all write controls locked until you acknowledge the transaction.

## Checks

```sh
npm run build
npm run lint
npm test
```

The frontend tests mock public RPC responses and the wallet provider. They send no real transactions.

## Contract and scope

The typed ABI in `src/blockchain/abi.ts` was generated from the compiled Hardhat artifact `../artifacts/contracts/DataLicensing.sol/DataLicensing.json` and matches the checked-in Sepolia deployment artifact. `src/blockchain/config.ts` contains the frontend’s contract address and chain settings.

Asset and request discovery read each registered ID and are intended for a small demo dataset. Hash entry is manual. License browsing, acceptance, revocation, validity checks, audit history, and off-chain dataset access belong to later milestones.

Public RPC reads may briefly be stale after confirmation. The transaction lock applies to one running frontend instance. Confirmation means a successful receipt was retrieved. Acknowledgement unlocks controls without verifying the transaction.

Very large durations can fit the request's uint256 field but overflow when approval adds the block timestamp. Approval simulation will surface this revert. Such timestamps can also exceed JavaScript Date's range. Use ordinary demo durations. Off-chain data access is pending implementation.

Asset browsing stays public. The frontend prevents requests for your own assets and duplicate pending requests for the same asset based on the latest retrieved contract state. This is a frontend workflow restriction, not an on-chain guarantee. Rejected and historically approved requests allow later requests when no pending request exists. Approval creates a license that requires acceptance.

Account switching filters already loaded data without extra RPC calls. Request submission is temporarily unavailable while request data loads or a request read has failed. Outgoing requests remain visible if asset reads fail, while incoming ownership remains undetermined until assets load successfully.
