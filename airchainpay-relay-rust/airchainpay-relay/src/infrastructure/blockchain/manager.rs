use crate::app::transaction_service::QueuedTransaction;
use crate::infrastructure::config::Config;
use anyhow::{anyhow, Result};
use ethers::{
    core::types::{Address, BlockNumber, Bytes, Filter, Log, H256, U256},
    prelude::*,
    providers::{Http, Provider},
};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Arc;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GasEstimate {
    pub gas_limit: U256,
    pub gas_price: U256,
    pub max_fee_per_gas: Option<U256>,
    pub max_priority_fee_per_gas: Option<U256>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransactionReceipt {
    pub transaction_hash: H256,
    pub block_number: Option<U256>,
    pub gas_used: U256,
    pub status: Option<U256>,
    pub logs: Vec<Log>,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum ContractType {
    AirChainPay,
    AirChainPayToken,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaymentEvent {
    pub from: Address,
    pub to: Address,
    pub amount: U256,
    pub payment_reference: String,
    pub is_relayed: bool,
    pub tx_hash: H256,
    pub block_number: u64,
    pub log_index: u64,
}

pub struct BlockchainManager {
    providers: HashMap<u64, Provider<Http>>,
    contracts: HashMap<u64, HashMap<ContractType, Contract<Provider<Http>>>>,
}

impl BlockchainManager {
    pub fn new(config: Config) -> Result<Self> {
        let mut providers = HashMap::new();
        let mut contracts = HashMap::new();

        for (chain_id, chain_config) in &config.supported_chains {
            let provider = Provider::<Http>::try_from(&chain_config.rpc_url).map_err(|e| {
                anyhow!(
                    "Failed to create HTTP provider for chain {}: {}",
                    chain_id,
                    e
                )
            })?;

            providers.insert(*chain_id, provider.clone());

            // Initialize contracts if addresses are provided
            let mut chain_contracts = HashMap::new();

            // Load AirChainPay contract
            if !chain_config.contract_address.is_empty() {
                let contract_address: Address =
                    chain_config.contract_address.parse().map_err(|e| {
                        anyhow!("Invalid contract address for chain {}: {}", chain_id, e)
                    })?;

                let abi_bytes = include_bytes!("../../abi/AirChainPay.json");
                let abi_value: serde_json::Value = serde_json::from_slice(abi_bytes).unwrap();
                let abi: ethers::abi::Abi = serde_json::from_value(abi_value).unwrap();
                let contract = Contract::new(contract_address, abi, Arc::new(provider.clone()));
                chain_contracts.insert(ContractType::AirChainPay, contract);
            }

            // Load AirChainPayToken contract (using the same address for now, but could be different)
            if !chain_config.contract_address.is_empty() {
                let contract_address: Address =
                    chain_config.contract_address.parse().map_err(|e| {
                        anyhow!("Invalid contract address for chain {}: {}", chain_id, e)
                    })?;

                let abi_bytes = include_bytes!("../../abi/AirChainPayToken.json");
                let abi_value: serde_json::Value = serde_json::from_slice(abi_bytes).unwrap();
                let abi: ethers::abi::Abi = serde_json::from_value(abi_value).unwrap();
                let contract = Contract::new(contract_address, abi, Arc::new(provider.clone()));
                chain_contracts.insert(ContractType::AirChainPayToken, contract);
            }

            if !chain_contracts.is_empty() {
                contracts.insert(*chain_id, chain_contracts);
            }
        }

        Ok(Self {
            providers,
            contracts,
        })
    }
}

#[derive(Debug, Clone)]
pub struct MetaTransactionParams {
    pub chain_id: u64,
    pub from: Address,
    pub to: Address,
    pub amount: U256,
    pub payment_reference: String,
    pub deadline: U256,
    pub signature: Bytes,
}

#[derive(Debug, Clone)]
pub struct TokenMetaTransactionParams {
    pub chain_id: u64,
    pub from: Address,
    pub to: Address,
    pub token: Address,
    pub amount: U256,
    pub payment_reference: String,
    pub deadline: U256,
    pub signature: Bytes,
}

// Removed new() methods to avoid too_many_arguments warning.
// Use struct literal initialization instead:
// MetaTransactionParams { chain_id, from, to, amount, payment_reference, deadline, signature }
// TokenMetaTransactionParams { chain_id, from, to, token, amount, payment_reference, deadline, signature }

/// Extract a required transaction receipt from a completed `PendingTransaction`.
///
/// A `PendingTransaction`'s future resolves to `Option<TransactionReceipt>`,
/// where `None` means the transaction was dropped from the mempool or timed out
/// before it was mined — a normal, recoverable blockchain condition. The
/// previous code called `.unwrap()` on this `Option`, which would **panic the
/// entire relay** whenever that happened. This helper instead returns a
/// descriptive, recoverable error so callers can surface a clean failure to the
/// client and keep the relay running.
fn require_receipt<T>(receipt: Option<T>, context: &str) -> Result<T> {
    receipt.ok_or_else(|| {
        anyhow!(
            "No transaction receipt available for {}: the transaction was dropped or timed out before it was mined",
            context
        )
    })
}

impl BlockchainManager {
    /// Execute a meta-transaction on the AirChainPay contract
    pub async fn execute_meta_transaction(&self, params: MetaTransactionParams) -> Result<H256> {
        let contract = self.get_contract(params.chain_id, ContractType::AirChainPay)?;

        let call = contract.method::<_, H256>(
            "executeMetaTransaction",
            (
                params.from,
                params.to,
                params.amount,
                params.payment_reference,
                params.deadline,
                params.signature,
            ),
        )?;

        let pending_tx = call.send().await?;
        let receipt = require_receipt(pending_tx.await?, "execute_meta_transaction")?;
        Ok(receipt.transaction_hash)
    }

    /// Execute a token meta-transaction on the AirChainPayToken contract
    pub async fn execute_token_meta_transaction(
        &self,
        params: TokenMetaTransactionParams,
    ) -> Result<H256> {
        let contract = self.get_contract(params.chain_id, ContractType::AirChainPayToken)?;

        let call = contract.method::<_, H256>(
            "executeTokenMetaTransaction",
            (
                params.from,
                params.to,
                params.token,
                params.amount,
                params.payment_reference,
                params.deadline,
                params.signature,
            ),
        )?;

        let pending_tx = call.send().await?;
        let receipt = require_receipt(pending_tx.await?, "execute_token_meta_transaction")?;
        Ok(receipt.transaction_hash)
    }

    /// Process a direct native payment
    pub async fn process_native_payment(
        &self,
        chain_id: u64,
        recipient: Address,
        payment_reference: String,
        value: U256,
    ) -> Result<H256> {
        let contract = self.get_contract(chain_id, ContractType::AirChainPay)?;

        let call = contract
            .method::<_, H256>("pay", (recipient, payment_reference))?
            .value(value);

        let pending_tx = call.send().await?;
        let receipt = require_receipt(pending_tx.await?, "process_native_payment")?;
        Ok(receipt.transaction_hash)
    }

    /// Process a direct token payment
    pub async fn process_token_payment(
        &self,
        chain_id: u64,
        token: Address,
        amount: U256,
        recipient: Address,
        payment_reference: String,
    ) -> Result<H256> {
        let contract = self.get_contract(chain_id, ContractType::AirChainPayToken)?;

        let call = contract.method::<_, H256>(
            "processTokenPayment",
            (token, amount, recipient, payment_reference),
        )?;

        let pending_tx = call.send().await?;
        let receipt = require_receipt(pending_tx.await?, "process_token_payment")?;
        Ok(receipt.transaction_hash)
    }

    /// Get the nonce for a user address
    pub async fn get_nonce(&self, chain_id: u64, address: Address) -> Result<U256> {
        let contract = self.get_contract(chain_id, ContractType::AirChainPay)?;

        let nonce: U256 = contract.method("nonces", address)?.call().await?;
        Ok(nonce)
    }

    /// Query the `OfflineSecurityVault`'s next expected logical nonce for `sender`.
    ///
    /// This reads `getNextLogicalNonce(address)` from the vault deployed at
    /// `vault_address` on `chain_id`. A minimal human-readable ABI is used so the
    /// relay does not need to bundle the full vault ABI or add config fields; the
    /// caller supplies the vault address (e.g. from deployment config/env).
    pub async fn get_next_logical_nonce(
        &self,
        chain_id: u64,
        vault_address: Address,
        sender: Address,
    ) -> Result<U256> {
        let provider = self
            .providers
            .get(&chain_id)
            .ok_or_else(|| anyhow!("No provider for chain_id {}", chain_id))?;

        let abi = ethers::abi::parse_abi(&[
            "function getNextLogicalNonce(address user) view returns (uint256)",
        ])
        .map_err(|e| anyhow!("Failed to parse vault ABI: {}", e))?;

        let contract = Contract::new(vault_address, abi, Arc::new(provider.clone()));
        let nonce: U256 = contract
            .method("getNextLogicalNonce", sender)?
            .call()
            .await?;
        Ok(nonce)
    }

    /// Broadcast an already-signed raw transaction (0x-hex) to `chain_id`.
    ///
    /// Thin wrapper over the provider used by the sequence resolver to release a
    /// quarantined transaction once its logical-nonce gap has been filled.
    pub async fn broadcast_raw(&self, chain_id: u64, signed_tx_hex: &str) -> Result<H256> {
        let provider = self
            .providers
            .get(&chain_id)
            .ok_or_else(|| anyhow!("No provider for chain_id {}", chain_id))?;
        let raw_tx_bytes = hex::decode(signed_tx_hex.trim_start_matches("0x"))?;
        let pending_tx = provider
            .send_raw_transaction(Bytes::from(raw_tx_bytes))
            .await?;
        let receipt = require_receipt(pending_tx.await?, "broadcast_raw")?;
        Ok(receipt.transaction_hash)
    }

    /// Get the payment typehash for EIP-712 signing
    pub async fn get_payment_typehash(&self, chain_id: u64) -> Result<H256> {
        let contract = self.get_contract(chain_id, ContractType::AirChainPay)?;

        let typehash: H256 = contract.method("PAYMENT_TYPEHASH", ())?.call().await?;
        Ok(typehash)
    }

    /// Get the token payment typehash for EIP-712 signing
    pub async fn get_token_payment_typehash(&self, chain_id: u64) -> Result<H256> {
        let contract = self.get_contract(chain_id, ContractType::AirChainPayToken)?;

        let typehash: H256 = contract
            .method("TOKEN_PAYMENT_TYPEHASH", ())?
            .call()
            .await?;
        Ok(typehash)
    }

    /// Get the EIP-712 domain for signing
    pub async fn get_eip712_domain(
        &self,
        chain_id: u64,
    ) -> Result<(u8, String, String, U256, Address, H256, Vec<U256>)> {
        let contract = self.get_contract(chain_id, ContractType::AirChainPay)?;

        let domain: (u8, String, String, U256, Address, H256, Vec<U256>) =
            contract.method("eip712Domain", ())?.call().await?;
        Ok(domain)
    }

    /// Check if a token is supported
    pub async fn is_token_supported(&self, chain_id: u64, token: Address) -> Result<bool> {
        let contract = self.get_contract(chain_id, ContractType::AirChainPayToken)?;

        let token_config: (bool, bool, u8, String, U256, U256) =
            contract.method("supportedTokens", token)?.call().await?;

        Ok(token_config.0) // isSupported field
    }

    /// Get contract instance for a specific chain and type
    fn get_contract(
        &self,
        chain_id: u64,
        contract_type: ContractType,
    ) -> Result<&Contract<Provider<Http>>> {
        let chain_contracts = self
            .contracts
            .get(&chain_id)
            .ok_or_else(|| anyhow!("No contracts found for chain_id {}", chain_id))?;

        let contract = chain_contracts.get(&contract_type).ok_or_else(|| {
            anyhow!(
                "Contract {:?} not found for chain_id {}",
                contract_type,
                chain_id
            )
        })?;

        Ok(contract)
    }

    pub async fn get_network_status(&self) -> Result<HashMap<String, String>> {
        // Return overall network status for all chains
        let mut status = HashMap::new();
        status.insert("overall_status".to_string(), "healthy".to_string());
        status.insert("total_chains".to_string(), self.providers.len().to_string());
        status.insert("timestamp".to_string(), chrono::Utc::now().to_rfc3339());
        Ok(status)
    }

    pub async fn send_transaction(&self, tx: &QueuedTransaction) -> Result<H256> {
        let chain_id = tx.chain_id;
        let signed_tx_hex = match &tx.metadata.get("signedTx") {
            Some(val) => val
                .as_str()
                .ok_or_else(|| anyhow!("signedTx is not a string"))?,
            None => return Err(anyhow!("No signedTx in transaction metadata")),
        };
        let provider = self
            .providers
            .get(&chain_id)
            .ok_or_else(|| anyhow!("No provider for chain_id {}", chain_id))?;
        let raw_tx_bytes = hex::decode(signed_tx_hex.trim_start_matches("0x"))?;
        let pending_tx = provider
            .send_raw_transaction(Bytes::from(raw_tx_bytes))
            .await?;
        let receipt = require_receipt(pending_tx.await?, "send_transaction")?;
        Ok(receipt.transaction_hash)
    }

    /// Fetch Payment events from contracts
    pub async fn get_contract_events(
        &self,
        chain_id: u64,
        from_block: Option<u64>,
        to_block: Option<u64>,
        from_address: Option<Address>,
        to_address: Option<Address>,
    ) -> Result<Vec<PaymentEvent>> {
        let provider = self
            .providers
            .get(&chain_id)
            .ok_or_else(|| anyhow!("Provider not found for chain_id {}", chain_id))?;

        // Payment event signature: Payment(address indexed from, address indexed to, uint256 amount, string paymentReference, bool isRelayed)
        let payment_event_signature = "Payment(address,address,uint256,string,bool)";
        let event_signature_hash =
            ethers::core::utils::keccak256(payment_event_signature.as_bytes());
        let event_hash = H256::from(event_signature_hash);

        let mut filter = Filter::new().topic0(event_hash);

        // Set block range
        if let Some(from) = from_block {
            filter = filter.from_block(BlockNumber::Number(from.into()));
        }
        if let Some(to) = to_block {
            filter = filter.to_block(BlockNumber::Number(to.into()));
        }

        // Add contract addresses for both AirChainPay and AirChainPayToken
        let mut contract_addresses = Vec::new();
        if let Ok(airchainpay_contract) = self.get_contract(chain_id, ContractType::AirChainPay) {
            contract_addresses.push(airchainpay_contract.address());
        }
        if let Ok(airchainpay_token_contract) =
            self.get_contract(chain_id, ContractType::AirChainPayToken)
        {
            contract_addresses.push(airchainpay_token_contract.address());
        }

        if !contract_addresses.is_empty() {
            filter = filter.address(contract_addresses);
        }

        // Add indexed parameter filters if provided
        if let Some(from_addr) = from_address {
            filter = filter.topic1(from_addr);
        }
        if let Some(to_addr) = to_address {
            filter = filter.topic2(to_addr);
        }

        let logs = provider
            .get_logs(&filter)
            .await
            .map_err(|e| anyhow!("Failed to fetch logs: {}", e))?;

        let mut events = Vec::new();
        for log in logs {
            if let Ok(event) = self.parse_payment_event(&log) {
                events.push(event);
            }
        }

        Ok(events)
    }

    /// Parse a Payment event from a log
    fn parse_payment_event(&self, log: &Log) -> Result<PaymentEvent> {
        if log.topics.len() < 3 {
            return Err(anyhow!("Invalid Payment event: insufficient topics"));
        }

        let from = Address::from(log.topics[1]);
        let to = Address::from(log.topics[2]);

        // Decode non-indexed parameters: amount, paymentReference, isRelayed
        let decoded = ethers::abi::decode(
            &[
                ethers::abi::ParamType::Uint(256),
                ethers::abi::ParamType::String,
                ethers::abi::ParamType::Bool,
            ],
            &log.data,
        )
        .map_err(|e| anyhow!("Failed to decode event data: {}", e))?;

        let amount = decoded[0]
            .clone()
            .into_uint()
            .ok_or_else(|| anyhow!("Invalid amount"))?;
        let payment_reference = decoded[1]
            .clone()
            .into_string()
            .ok_or_else(|| anyhow!("Invalid payment reference"))?;
        let is_relayed = decoded[2]
            .clone()
            .into_bool()
            .ok_or_else(|| anyhow!("Invalid isRelayed flag"))?;

        Ok(PaymentEvent {
            from,
            to,
            amount,
            payment_reference,
            is_relayed,
            tx_hash: log.transaction_hash.unwrap_or_default(),
            block_number: log.block_number.unwrap_or_default().as_u64(),
            log_index: log.log_index.unwrap_or_default().as_u64(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ethers::core::types::TransactionReceipt as EthersTransactionReceipt;

    /// Some(Receipt): a mined transaction resolves to a receipt, and the helper
    /// returns it so the caller can read `transaction_hash`. This mirrors exactly
    /// how the transaction flows in this module consume the receipt.
    #[test]
    fn require_receipt_returns_receipt_when_present() {
        let expected_hash = H256::from_low_u64_be(0x1234_5678);
        let receipt = EthersTransactionReceipt {
            transaction_hash: expected_hash,
            ..Default::default()
        };

        let resolved = require_receipt(Some(receipt), "execute_meta_transaction")
            .expect("a present receipt should be returned");
        assert_eq!(resolved.transaction_hash, expected_hash);
    }

    /// None: a dropped or timed-out transaction must yield a descriptive error
    /// instead of panicking (the bug this change fixes).
    #[test]
    fn require_receipt_errors_when_receipt_missing() {
        let result: Result<EthersTransactionReceipt> =
            require_receipt(None, "process_native_payment");
        let err = result.expect_err("a missing receipt must produce an error, not a panic");

        let msg = err.to_string();
        assert!(
            msg.contains("process_native_payment"),
            "error should include the calling context: {msg}"
        );
        assert!(
            msg.contains("dropped or timed out"),
            "error should explain that the transaction was dropped or timed out: {msg}"
        );
    }

    /// The helper only encodes `Option` handling and is independent of the
    /// concrete receipt type; verify both arms with a trivial value type too.
    #[test]
    fn require_receipt_is_generic_over_value_type() {
        assert_eq!(require_receipt(Some(42u64), "ctx").unwrap(), 42u64);
        assert!(require_receipt::<u64>(None, "ctx").is_err());
    }
}
