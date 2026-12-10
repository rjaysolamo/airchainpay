# AirChainPay Mobile Wallet

React Native and Expo application for the AirChainPay self-custodial cryptocurrency wallet.

## Responsibilities

- Create or import an EVM wallet.
- Store wallet secrets locally using supported operating-system secure storage.
- Build and sign transactions.
- Send and receive signed transaction payloads over Bluetooth Low Energy.
- Queue signed transactions while offline.
- Broadcast transactions and show their on-chain status when connectivity returns.

AirChainPay is a software wallet, not a hardware wallet. Bluetooth moves transaction data between devices; it does not settle a blockchain transaction. A transfer remains pending until it is broadcast and confirmed on-chain.

## Development

    npm ci
    npm run start

Checks:

    npm run lint
    npm test -- --runInBand

Android and iOS native builds require their respective platform toolchains.

## Security

Treat every Bluetooth payload as untrusted. Validate the chain ID, sender, recipient, amount, nonce, expiry, and signature before accepting it. Never treat a Bluetooth receipt as proof of payment. Never log private keys, seed phrases, passwords, or raw secure-storage values.

Never commit secrets or production credentials.
