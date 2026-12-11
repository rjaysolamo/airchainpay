# AirChainPay Mobile Wallet

A minimal React Native / Expo wallet for testing native ETH transaction transfer over Bluetooth Low Energy.

## Scope

- One network: Base Sepolia (chain ID 84532).
- One asset: native ETH.
- Wallet keys stay on the sender's device.
- The sender signs an EIP-1559 transaction locally.
- The receiver should broadcast the exact signed bytes to Base Sepolia and return the transaction hash over BLE.

Bluetooth only transports the signed transaction. The receiver needs internet access to broadcast it, and the transfer is complete only after a successful on-chain receipt.

## Current limitation

The sender-side BLE central flow exists, but the receiver-side GATT peripheral server is not implemented. Advertising a device is not enough to receive GATT writes. The two-phone transfer is not yet proven.

## Development

Requirements: Node.js 20, npm, Android SDK for Android builds. iOS builds require Xcode.

```sh
npm ci
npm run lint
npm run typecheck
npm test -- --runInBand
```

## Security rules

- Never send private keys or seed phrases over Bluetooth.
- Treat all received BLE bytes as untrusted.
- Validate chain ID, recovered sender, recipient, value, calldata, and transaction hash before broadcasting.
- Broadcast the exact signed bytes received; do not reconstruct or re-sign the transaction.
- A BLE acknowledgement is not proof of payment. Verify the Base Sepolia transaction receipt.
