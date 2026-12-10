# AirChainPay Transaction Relay

A small Rust service for submitting signed cryptocurrency transactions to blockchain RPC endpoints when the mobile wallet cannot broadcast directly.

The relay is not a wallet and must never receive seed phrases or private keys. It accepts signed transaction data, validates its structure and network, and forwards it to the configured blockchain network.

## Scope

- Accept signed transaction submissions.
- Validate basic payload and network parameters.
- Broadcast to the configured RPC endpoint.
- Return the transaction hash and submission result.

Bluetooth communication belongs to the mobile wallet. The relay is not a Bluetooth server and does not need device discovery, hardware monitoring, backup systems, or unrelated infrastructure.

## Development

    cargo fmt --all -- --check
    cargo check
    cargo test
    cargo clippy --all-targets -- -D warnings

Configure only the RPC endpoint and service settings required by the active deployment. Never configure or log wallet private keys or seed phrases.

A successful RPC submission is not the same as a confirmed transaction. The wallet must track on-chain confirmation separately.
