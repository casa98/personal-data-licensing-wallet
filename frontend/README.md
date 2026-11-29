# Personal Data Licensing Wallet frontend

A React and TypeScript app built with Vite. Viem browses and registers assets, submits and reviews requests, and manages license acceptance, revocation, and validity checks on the existing **DataLicensing** contract at `0x00776a5A8F03549808Cc6090Bb95278AB47491e3` on **Sepolia (11155111)**.

## Local development

Use Node.js 22.13+ on the 22.x line, or Node.js 24 LTS.

```sh
cd frontend
npm ci
npm run dev
```

Open the URL printed by Vite to browse registered assets. The app uses Viem’s default public Sepolia RPC to read the next available ID and the assets below that ID. Browsing works without a wallet.

Use the MetaMask browser extension to connect an account. The wallet panel shows the selected network and offers **Switch to Sepolia** when another chain is active or a connected account’s network could not be determined. Account or network changes in MetaMask update the panel. Public reads stay on Sepolia regardless of the wallet’s network.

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

Asset, request, and license discovery read each registered ID and are intended for a small demo dataset. Hash entry is manual. Off-chain dataset access belongs to a later milestone.

Public RPC reads may briefly be stale after confirmation. The transaction lock applies to one running frontend instance. Confirmation means a successful receipt was retrieved. Acknowledgement unlocks controls without verifying the transaction.

Very large durations can fit the request's uint256 field but overflow when approval adds the block timestamp. Approval simulation will surface this revert. Such timestamps can also exceed JavaScript Date's range. Use ordinary demo durations. Off-chain data access is pending implementation.

Asset browsing stays public. The frontend prevents requests for your own assets and duplicate pending requests for the same asset based on the latest retrieved contract state. This is a frontend workflow restriction, not an on-chain guarantee. Expired or revoked license history permits a new request when no pending request or usable license exists. Historical approval alone does not establish a license outcome.

Account switching filters already loaded data without extra RPC calls. Request submission is temporarily unavailable while request data loads or a request read has failed. Outgoing requests remain visible if asset reads fail, while incoming ownership remains undetermined until assets load successfully.

## Inspect and manage licenses

Connect MetaMask to view **My Licenses**, grouped into licenses granted for your assets and licenses received by your address. Historical expired and revoked licenses remain visible. Recipients can accept an unaccepted, unrevoked, unexpired license on Sepolia. Asset owners can revoke any unrevoked license, including an unaccepted or expired license. Authorized actions stay visible but disabled during wallet activity, a pending transaction, or on the wrong network, with an explanation and a link to the relevant controls. Revocation is irreversible for that license and prevents future valid access, but cannot remove copies already obtained.

Lifecycle labels follow Revoked, Expired, Active, and Awaiting acceptance precedence. Expiration starts when approval grants the license and acceptance preserves the expiration time. The panel displays the retrieved Sepolia block timestamp. Labels use that timestamp and update only on refresh. Discovery and timestamp reads are not guaranteed to form one atomic snapshot. Extreme timestamps display as raw Unix values.

**Check validity** calls the contract's isLicenseValid function using the license's intended recipient, even when its owner performs the check. It needs no signature or gas. The explicit contract result is separate from displayed lifecycle fields and may reflect newer state. RPC errors are distinct from false results. Refresh clears previous results. A valid result does not yet provide access to off-chain data.

Requests are blocked while any unexpired, unrevoked license exists for the asset and recipient, regardless of purpose. This intentionally simple frontend policy also blocks requests for a different purpose. The contract supports multiple requests and licenses. Expired or revoked licenses do not permanently block requests. License read failures and loading temporarily block request submission.

For a manual demo, approve a consumer request as the asset owner, switch to that consumer and accept the granted license, then check validity. Switch back to the asset owner, revoke it, and check validity again. Inspect transaction links and refresh if public RPC state lags.

Eligibility messages link to the wallet, requests, or licenses section where appropriate. Personal panels hide empty groups and show an overall empty message. Ownership read failures remain distinct from an empty account history.

## Inspect audit history

**Audit History** is public and works without a wallet. It loads up to the latest 1,000 Sepolia blocks, starting no earlier than the contract's deployment at block `12171248`. To inspect older activity, enter whole block numbers in **From block** and **To block**, then choose **Load range**. Both endpoints count toward the 1,000-block limit. For example, blocks `12239000` through `12239650` include the grant, acceptance, and revocation of demonstration License #2.

The panel shows the exact range retrieved and orders events newest first. Each entry links to its transaction on Sepolia Etherscan. Request approval and the resulting grant appear separately, even when they share a transaction. An empty result means the selected range contains no matching events. **Refresh history** recalculates the recent window or reloads the selected custom range. **Recent activity** returns to the default window.

The panel queries the existing public Sepolia RPC and decodes the contract's six events using the deployed ABI. RPC rate limits, outages, or unreadable logs can cause a read to fail. Use **Retry history** to repeat the read. The panel shows recorded operations independently of current license state. Expiration and read-only validity checks emit no events. Off-chain data access enforcement is a separate milestone.
