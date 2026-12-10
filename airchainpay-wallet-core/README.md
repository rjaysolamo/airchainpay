# AirChainPay Wallet Core

Rust library for the cryptographic operations required by the AirChainPay mobile software wallet.

## Responsibilities

- Generate and import wallet keys.
- Derive wallet addresses.
- Sign transaction payloads.
- Encrypt and decrypt locally stored wallet data where required.
- Expose a narrow C-compatible interface to the mobile application.

The core supports a software wallet. It does not implement or claim to be a hardware wallet. Platform secure storage is an operating-system integration used by the mobile application.

Bluetooth transport is handled by the mobile application. The Rust core is responsible for validating and signing transaction data, not for advertising hardware-security capabilities.

## Development

From this directory:

    cargo fmt --all -- --check
    cargo check
    cargo test
    cargo clippy --all-targets -- -D warnings

Keep the dependency set limited to libraries used by the active wallet and signing paths. Do not add speculative no_std, WASM, hardware-wallet, multisig, metrics, or benchmarking features without a concrete supported use case.

## Security

- Use established cryptographic implementations.
- Use cryptographically secure randomness.
- Zeroize secret material where practical.
- Validate all FFI pointers, lengths, and input data before use.
- Never log private keys, seed phrases, passwords, or derived secret material.
- Keep transaction signing local to the user's device.
