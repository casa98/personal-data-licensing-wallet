# Personal Data Licensing Wallet

Blockchain-based prototype for managing licenses over personal data assets.

## Overview

The goal of this project is to explore how blockchain smart contracts can be used to manage permissions associated with personal data.

The personal data itself is kept **off-chain**. The blockchain stores information such as:

- Data asset ownership
- Dataset hashes
- License recipients
- Purpose of use
- License validity periods
- Revocation status
- Audit events

A typical workflow is:

1. A user registers a data asset.
2. The actual dataset remains off-chain.
3. Another blockchain user receives a license for that asset.
4. The smart contract records the license conditions.
5. The license can later expire or be revoked.
6. An off-chain service may check the blockchain license state before allowing access to the dataset.

## Tech Stack

- Solidity
- Hardhat 3
- TypeScript
- Viem
- Node.js

A web frontend and wallet integration such as MetaMask will be added later.

## Current Implementation

The current smart contract supports registration of data assets.

A `DataAsset` contains:

- ID
- Owner blockchain address
- Dataset hash
- Category
- Creation timestamp

The owner is automatically determined using `msg.sender`.

Dataset registration also emits a `DataAssetRegistered` event.

Automated tests verify that a data asset can be registered and that its information is correctly stored in the contract state.

## Development

Install dependencies:

```bash
npm install
```

Run the tests:

```bash
npx hardhat test
```
