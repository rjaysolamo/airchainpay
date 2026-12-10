# AirChainPay

AirChainPay is a self-custodial cryptocurrency wallet with peer-to-peer Bluetooth Low Energy (BLE) transfer support.

Its purpose is simple: let users create or import a wallet, prepare and sign cryptocurrency transactions, transfer signed transaction data between nearby devices over Bluetooth, and broadcast transactions to the relevant blockchain network.

AirChainPay is a software wallet. It is not a hardware wallet, hardware-security product, payment processor, or custody service.

## Core scope

- Create and import EVM-compatible wallets.
- Keep wallet secrets on the user's device using the platform's available secure storage.
- Build and sign transactions locally.
- Transfer transaction payloads and payment requests between nearby devices over Bluetooth Low Energy.
- Queue signed transactions when internet access is unavailable.
- Broadcast queued transactions when a blockchain RPC connection becomes available.
- Display transaction submission and on-chain confirmation status.

Bluetooth is a transport, not a blockchain. A transaction transferred while offline is pending until it is broadcast and confirmed by its blockchain. An offline Bluetooth receipt must never be presented as proof of payment or final settlement. The sender and receiver must account for replay, duplicate delivery, stale nonces, chain ID mismatch, expiry, and insufficient funds.

## Repository layout

- `airchainpay-wallet/`: React Native / Expo mobile application.
- `airchainpay-wallet-core/`: Rust wallet core for key operations, transaction signing, and FFI.
- `airchainpay-relay-rust/`: Rust service for transaction submission and blockchain broadcasting when a relay is required.
- `airchainpay-contracts/`: Solidity contracts only where a wallet transfer flow demonstrably requires them.

The landing page and optional infrastructure are not part of the wallet's critical transaction path.

## Backend and transaction architecture

The server-side relay and wallet cryptographic core are Rust. There is no Node.js backend in this repository. The Expo application and landing page still use JavaScript/TypeScript as frontend applications; the mobile app currently also contains Ethers.js transaction operations that are planned to move behind the Rust wallet-core native bridge.

The migration is tracked in [Rust transaction-engine migration](docs/architecture/rust-transaction-migration.md). Do not remove the mobile Ethers.js dependency until the Rust native bridge and transaction lifecycle have equivalent tested behavior on supported platforms. Solidity contracts remain Solidity for EVM compatibility.

## Development requirements

- Rust stable toolchain
- Node.js 20 or the version required by the Expo SDK
- npm
- Android SDK for Android builds
- Xcode only when building for iOS

## Build and test

Run Rust checks from the repository root:

```sh
cargo fmt --all -- --check
cargo check --workspace --all-targets
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
```

Run the mobile application checks:

```sh
cd airchainpay-wallet
npm ci
npm run lint
npm test -- --runInBand
```

Run smart contract checks:

```sh
cd airchainpay-contracts
npm ci
npm run compile
npm test
```

## Security

- Never commit seed phrases, private keys, passwords, RPC credentials, or signing secrets.
- Never log wallet secrets or raw sensitive storage values.
- Validate chain ID, destination, value, nonce, fee fields, and transaction signature before accepting a transaction payload.
- Treat all Bluetooth messages as untrusted input.
- Do not mark an offline transfer as paid or confirmed.
- Require blockchain confirmation before showing settlement as complete.
- Do not deploy contracts until their access control, replay protection, withdrawal paths, and emergency controls have been independently reviewed.

Report security vulnerabilities privately through GitHub's security reporting feature when it is enabled for this repository. Do not publish exploit details in an issue.

## Scope discipline

New features must directly support wallet creation, wallet recovery, transaction construction/signing, Bluetooth transfer, transaction broadcasting, or transaction status. Features without a clear role in those flows should not be added.
