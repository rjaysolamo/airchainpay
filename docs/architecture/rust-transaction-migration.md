# Rust transaction-engine migration

## Target architecture

- **Rust wallet core** owns seed handling, private-key access, EVM transaction construction, EIP-1559 and legacy signing, EIP-712 signing, nonce handling, fee/gas validation, and raw transaction encoding.
- **Rust relay** accepts already-signed raw transactions, validates their chain and transaction envelope, queues them, broadcasts them, and reports receipt status. It must never receive seed phrases or private keys.
- **Expo / React Native** remains the presentation and device-integration layer: screens, navigation, Bluetooth scanning/transport, QR rendering, and user interaction. TypeScript must not perform private-key operations or sign blockchain transactions once migration is complete.
- **Solidity contracts** remain Solidity because they execute on EVM networks. Contract compilation, testing, and deployment tooling is separate from the production backend.

## Current repository findings

- There is no Node.js/Express/Fastify backend in this repository.
- The relay service is already implemented in Rust under `airchainpay-relay-rust/airchainpay-relay`.
- The wallet core is already a Rust crate under `airchainpay-wallet-core`.
- The Expo app still contains Ethers.js wallet and transaction services. These are client-side transaction operations, not a Node.js backend.
- The existing Rust C FFI is not yet wired to a React Native native module. Its current exported surface does not provide the complete transaction lifecycle required by the app.
- The Rust transaction manager currently signs legacy transactions and has incomplete RPC error/receipt handling. It is not yet a safe drop-in replacement for the app's Ethers.js services.

## Progress

- The existing Rust transaction manager now reuses its HTTP client, surfaces JSON-RPC and HTTP errors, validates returned transaction hashes and quantities, and distinguishes pending, successful, and reverted receipts. It no longer treats a JSON `result: null` as confirmation or substitutes fake gas estimates/prices when RPC data is missing.
- This is a correctness improvement to the Rust foundation, not completion of the client migration. The mobile app still uses Ethers.js for transaction construction, wallet signing, and contract calls.
- The native React Native bridge, stable wallet identifier contract, EIP-1559 signing, and EIP-712 signing remain outstanding.

## Migration stages

### M1 — Native bridge and stable wallet identity

- Add an explicit React Native native-module bridge to the Rust wallet core.
- Make wallet creation/import return a stable opaque wallet identifier together with public wallet metadata.
- Keep private keys inside Rust-managed secure storage; never return private-key bytes to TypeScript.
- Add bridge tests for invalid input, storage errors, and wallet lifecycle operations.
- Do not switch app call sites until the bridge is built and verified on Android. Add the iOS bridge before claiming cross-platform parity.

### M2 — Rust transaction primitives

- Implement checked transaction request types with explicit chain ID, destination, value, calldata, nonce, gas limit, and EIP-1559 fee fields.
- Implement EIP-1559 and legacy signing using the key identified by the opaque wallet ID.
- Implement EIP-712 typed-data signing for the exact contract schemas used by AirChainPay.
- Validate address shape, chain ID, amount bounds, nonce, deadline, and fee fields before signing.
- Add deterministic unit tests and known-vector tests. Do not log secrets or signed payloads containing sensitive application metadata.

### M3 — Rust RPC and transaction lifecycle

- Implement RPC calls for chain ID, pending nonce, gas estimation, fee data, raw transaction broadcast, and receipt polling.
- Parse JSON-RPC errors explicitly; do not treat a null receipt as confirmation.
- Return typed pending/confirmed/failed states. A transaction is confirmed only after a non-null successful receipt and the configured confirmation policy.
- Keep retry behavior idempotent and distinguish retryable transport errors from permanent transaction reverts.

### M4 — Migrate app call sites

- Replace Ethers.js wallet creation/import/signing and transaction execution in the Expo app with the native Rust API.
- Keep TypeScript responsible for display models and invoking the native bridge only.
- Preserve Bluetooth and QR as untrusted transports for signed payloads; validate payloads again before broadcast.
- Remove Ethers.js from the mobile app only after every import and runtime call has been migrated and Android/iOS tests pass.

### M5 — Backend and CI boundary

- Keep the Rust relay as the only server-side transaction service.
- Keep contract source in Solidity and choose a supported EVM toolchain independently of the runtime backend.
- Audit JavaScript dependencies only for the remaining mobile/landing-page development toolchains; do not label them as backend dependencies.
- Require Rust formatting, check, clippy, tests, dependency audit, native bridge builds, and mobile integration tests before merging.

## Security invariants

- The relay never receives or stores seed phrases or private keys.
- No private key is returned across FFI or serialized into JSON.
- Signing is performed locally by the Rust wallet core.
- A Bluetooth or QR delivery acknowledgement is not proof of blockchain settlement.
- A missing or null transaction receipt is pending, not confirmed.
- Unsupported chains and malformed transaction fields fail closed.
- Do not remove the existing Ethers.js implementation until the Rust replacement has equivalent tested behavior.
