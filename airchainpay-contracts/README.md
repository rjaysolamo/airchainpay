# Smart-contract status

AirChainPay's Bluetooth transfer proof of concept does not require a Solidity contract.

The proof uses a standard native ETH transaction on Base Sepolia (chain ID 84532):
1. The sender constructs and signs the transaction locally.
2. The signed raw transaction is transferred over Bluetooth.
3. The receiver validates and broadcasts the exact signed bytes.
4. The sender verifies the transaction hash and successful receipt.

A contract would only be justified by a future feature that needs on-chain program logic, such as escrow or token handling. Neither is part of this proof of concept. The experimental contracts, deployment scripts, deployment records, tests, and Hardhat project have been removed.
