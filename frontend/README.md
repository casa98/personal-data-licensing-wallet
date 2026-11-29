# Personal Data Licensing Wallet frontend

A React and TypeScript app built with Vite. Viem reads and registers assets on the existing **DataLicensing** contract at `0x00776a5A8F03549808Cc6090Bb95278AB47491e3` on **Sepolia (11155111)**.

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

## Checks

```sh
npm run build
npm run lint
npm test
```

The frontend tests mock public RPC responses and the wallet provider. They send no real transactions.

## Contract and scope

The typed ABI in `src/blockchain/abi.ts` was generated from the compiled Hardhat artifact `../artifacts/contracts/DataLicensing.sol/DataLicensing.json` and matches the checked-in Sepolia deployment artifact. `src/blockchain/config.ts` contains the frontend’s contract address and chain settings.

Asset discovery reads each registered ID and is intended for a small demo dataset. Hash entry is manual. License workflows, audit history, and off-chain dataset access belong to later milestones.
