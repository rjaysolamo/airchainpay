# AirChainPay

AirChainPay is a self-custodial mobile wallet proof of concept for transferring a signed native ETH transaction between nearby phones over Bluetooth Low Energy (BLE).

## Proof-of-concept scope

- Network: Base Sepolia (chain ID 84532) only.
- Asset: native ETH only.
- Sender: constructs and signs the transaction locally; the private key never leaves the sender's wallet.
- Bluetooth: transfers the signed raw transaction between phones.
- Receiver: validates the signed transaction and broadcasts those exact signed bytes to Base Sepolia.
- Settlement: the sender verifies that the receiver returned the same transaction hash and that the on-chain receipt succeeded.

Bluetooth is only the transport. It does not create an offline blockchain settlement: the receiver needs internet access to broadcast, and the payment is not complete until Base Sepolia confirms it.

## Smart contracts

No Solidity contract is required for this proof of concept. A native ETH transfer is a standard EOA-to-EOA transaction whose recipient and value are encoded and signed by the sender. Deploying an escrow, vault, token, or meta-transaction contract would add an unnecessary dependency and change the transfer being demonstrated.

The old experimental Solidity contracts, deployment scripts, deployment records, and contract tests have been removed. Do not add a contract unless a future, separately scoped feature demonstrably requires on-chain program logic.

## Repository layout

- `airchainpay-wallet/`: React Native / Expo mobile wallet and BLE transaction flow.
- `airchainpay-wallet-core/`: Rust wallet-core experiments and native integration.
- `airchainpay-relay-rust/`: optional Rust relay infrastructure; not required for the direct BLE proof-of-concept flow.
- `airchainpay-landing/`: project landing page.

## Development

Requirements:
- Rust stable toolchain
- Node.js 20
- npm
- Android SDK for Android builds
- Xcode only when building for iOS

Mobile checks:

```sh
cd airchainpay-wallet
npm ci
npm run lint
npm run typecheck
npm test -- --runInBand
```

Rust checks from the repository root:

```sh
cargo fmt --all -- --check
cargo check --workspace --all-targets
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
```

## Security

- Never commit seed phrases, private keys, passwords, RPC credentials, or signing secrets.
- Treat every Bluetooth message as untrusted input.
- Validate the chain ID, recovered sender, recipient, value, calldata, and signed transaction hash before broadcasting.
- Never ask the receiver to sign on behalf of the sender.
- Never report a Bluetooth handoff as payment settlement.
- Require a successful Base Sepolia receipt before showing a transfer as confirmed.
