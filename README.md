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

The Vite frontend browses and registers assets on Sepolia, connects to MetaMask, submits license requests, displays incoming and outgoing requests for the connected account, and lets asset owners approve or reject pending requests. Approval creates a license automatically. The frontend also displays granted and received licenses, supports recipient acceptance and owner revocation, and checks validity through the contract. See the [frontend setup guide](frontend/README.md).

## Current Implementation

The smart contract supports data asset registration, license requests and owner review, license acceptance and revocation, and license validity checks.

A `DataAsset` contains:

- ID
- Owner blockchain address
- Dataset hash
- Category
- Creation timestamp

The owner is automatically determined using `msg.sender`.

The frontend's public **Audit History** panel shows emitted Sepolia events for asset registration, license requests, request approval or rejection, license grants, acceptance, and revocation. It opens on the most recent 1,000 blocks, starting no earlier than the contract's deployment at block `12171248`. Enter older block numbers to inspect another window of up to 1,000 blocks, including both endpoints. The panel shows the retrieved range and links each event to its transaction on Sepolia Etherscan. Approval and grant appear as separate events from the same transaction.

The panel reads historical contract events. Current license status comes from contract state. Expiration and read-only validity checks emit no events. Public RPC limits can cause a read to fail, in which case the panel offers a retry. An empty result refers to the displayed range. Off-chain data access enforcement is planned separately.

Automated tests cover asset registration, the license lifecycle, authorization, and expiry.

## Development

Install dependencies:

```bash
npm install
```

Run the tests:

```bash
npx hardhat test
```

The frontend prevents self-requests and duplicate pending requests based on the latest retrieved state. These are frontend workflow restrictions. The contract permits both operations. Public asset browsing works without a wallet.

My Licenses displays the retrieved Sepolia block timestamp and derives lifecycle status from it. Refresh updates this display. Contract validity checks are explicit point-in-time reads. Off-chain data access enforcement is planned for a later stage. The frontend prevents new requests while a pending request or unexpired, unrevoked license exists for that asset and recipient, regardless of purpose. The contract supports multiple requests and licenses, including different purposes.
