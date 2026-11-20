# Personal Data Licensing Wallet frontend

A React and TypeScript app built with Vite. Viem reads the existing **DataLicensing** contract at `0x00776a5A8F03549808Cc6090Bb95278AB47491e3` on **Sepolia (11155111)**.

## Local development

Use Node.js 22.13+ on the 22.x line, or Node.js 24 LTS.

```sh
cd frontend
npm ci
npm run dev
```

Open the URL printed by Vite. The app reads the next data asset ID and Data Asset #1 using Viem’s default public Sepolia RPC. The deployed asset’s expected category is **Health and fitness**. The counter reflects the current on-chain value.

Use the MetaMask browser extension to connect an account. The wallet panel shows the selected network and offers **Switch to Sepolia** when another chain is active. Account or network changes in MetaMask update the panel. Public reads stay on Sepolia regardless of the wallet’s network.

The frontend uses the injected MetaMask provider for account access and network switching. A future transaction flow will use MetaMask for signing, with user confirmation. No private key, seed phrase, RPC credential, or environment file is required for this frontend.

## Checks

```sh
npm run build
npm run lint
npm test
```

The tests simulate the browser provider and public read responses. To check the extension manually, load the asset before connecting, connect on a different network, switch to Sepolia, and change accounts in MetaMask.

## Contract and scope

The typed ABI in `src/blockchain/abi.ts` was generated from the compiled Hardhat artifact `../artifacts/contracts/DataLicensing.sol/DataLicensing.json` and matches the checked-in Sepolia deployment artifact. `src/blockchain/config.ts` contains the frontend’s contract address and chain settings.

This milestone covers the public Asset #1 preview and wallet connection. Asset registration, license workflows, audit history, and off-chain dataset access belong to later milestones.
