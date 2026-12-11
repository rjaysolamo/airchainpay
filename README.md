# AirChainPay

AirChainPay is a minimal mobile proof of concept for transferring a signed native ETH transaction between two phones over Bluetooth Low Energy (BLE).

## Intended transfer flow

1. Phone A creates and signs a native ETH transaction locally.
2. Phone A transfers the signed transaction bytes to Phone B over BLE.
3. Phone B validates the signed transaction and broadcasts those exact bytes to Base Sepolia.
4. Phone B returns the transaction hash over BLE.
5. Phone A checks that the returned hash matches its locally computed hash and verifies a successful on-chain receipt.

**Bluetooth is transport, not settlement.** The receiving phone needs internet access to broadcast the transaction, and the payment is only complete after Base Sepolia confirms it.

## Current implementation status

The Android app now includes a native GATT peripheral server. The receiver accepts framed BLE writes, reads a receiver payment quote, validates the signed native-ETH transaction, broadcasts the exact signed bytes to Base Sepolia, and notifies the sender after a successful receipt. The sender independently verifies the transaction and receipt. This implementation has not yet been verified on two physical devices; do not treat the POC as proven until that device test passes.

## Deliberate scope

- Network: Base Sepolia (chain ID 84532) only.
- Asset: native ETH only.
- Wallet: the mobile app signs locally; private keys never leave the sender's device.
- Transport: Android BLE central + native GATT peripheral for the transfer proof. The receiver currently requires Android; iOS receiver mode is not implemented.
- No Rust wallet core, relay server, Solidity contract, escrow, ERC-20, multi-chain routing, or offline transaction queue.

A standard EOA-to-EOA native ETH transfer needs no Solidity contract. A relay is also unnecessary: the receiving phone can submit the signed transaction directly to the network RPC.

## Development

Requirements: Node.js 20, npm, Android SDK for Android builds. iOS builds require Xcode.

```sh
cd airchainpay-wallet
npm ci
npm run lint
npm run typecheck
npm test -- --runInBand
```

## Security boundaries

- Treat all BLE input as untrusted.
- Validate chain ID, recovered sender, recipient, value, calldata, and transaction hash before broadcasting.
- Broadcast the exact signed bytes received; never reconstruct or re-sign the sender's transaction.
- Never expose private keys or seed phrases over Bluetooth.
- Do not display a transfer as confirmed until the transaction receipt succeeds.
