//! Transaction processing functionality.
//!
//! RPC responses are treated as untrusted input. A missing receipt is pending;
//! only an explicit successful receipt is considered confirmed.

use crate::core::crypto::signatures::SignatureManager;
use crate::shared::error::WalletError;
use crate::shared::types::{
    Amount, Network, SignedTransaction, Transaction, TransactionHash, TransactionStatus,
};
use reqwest::Client;
use serde_json::{json, Value};

/// Transaction manager for handling blockchain transactions.
pub struct TransactionManager {
    signature_manager: SignatureManager,
    rpc_url: String,
    client: Client,
}

impl TransactionManager {
    pub fn new(rpc_url: String) -> Self {
        Self {
            signature_manager: SignatureManager::new(),
            rpc_url,
            client: Client::new(),
        }
    }

    async fn rpc_call(&self, method: &str, params: Value) -> Result<Value, WalletError> {
        let body = json!({
            "jsonrpc": "2.0",
            "method": method,
            "params": params,
            "id": 1
        });
        let response = self
            .client
            .post(&self.rpc_url)
            .json(&body)
            .send()
            .await
            .map_err(|error| WalletError::network(format!("RPC request failed: {error}")))?
            .error_for_status()
            .map_err(|error| WalletError::network(format!("RPC HTTP error: {error}")))?;

        let payload: Value = response
            .json()
            .await
            .map_err(|error| WalletError::network(format!("Invalid RPC response: {error}")))?;

        if let Some(error) = payload.get("error") {
            return Err(WalletError::network(format!(
                "RPC method {method} failed: {error}"
            )));
        }

        payload
            .get("result")
            .cloned()
            .ok_or_else(|| WalletError::network(format!("RPC method {method} returned no result")))
    }

    pub async fn init(&self) -> Result<(), WalletError> {
        log::info!("Initializing transaction manager");
        Ok(())
    }

    pub async fn create_transaction(
        &self,
        to: String,
        value: Amount,
        network: Network,
    ) -> Result<Transaction, WalletError> {
        if to.is_empty() {
            return Err(WalletError::validation("Recipient address cannot be empty"));
        }
        if value.is_empty() {
            return Err(WalletError::validation("Transaction value cannot be empty"));
        }
        Ok(Transaction {
            to,
            value,
            data: None,
            gas_limit: None,
            gas_price: None,
            nonce: None,
            chain_id: network.chain_id(),
        })
    }

    pub async fn sign_transaction(
        &self,
        transaction: &Transaction,
        private_key_id: &str,
        storage: &dyn crate::infrastructure::platform::PlatformStorage,
    ) -> Result<SignedTransaction, WalletError> {
        if private_key_id.is_empty() {
            return Err(WalletError::crypto("Private key ID cannot be empty"));
        }
        if transaction.nonce.is_none()
            || transaction.gas_price.is_none()
            || transaction.gas_limit.is_none()
        {
            return Err(WalletError::validation(
                "Transaction requires nonce, gas_price, and gas_limit",
            ));
        }

        let private_key =
            crate::core::crypto::keys::SecurePrivateKey::new(private_key_id.to_string());
        let (raw_tx, tx_hash) = private_key.with_key(storage, |key_bytes| {
            self.signature_manager
                .sign_legacy_raw(transaction, key_bytes)
        })?;

        Ok(SignedTransaction {
            transaction: transaction.clone(),
            signature: raw_tx,
            hash: tx_hash,
        })
    }

    pub async fn send_transaction(
        &self,
        signed_transaction: &SignedTransaction,
    ) -> Result<TransactionHash, WalletError> {
        if signed_transaction.signature.is_empty() {
            return Err(WalletError::validation(
                "Signed transaction cannot be empty",
            ));
        }

        let tx_hex = format!("0x{}", hex::encode(&signed_transaction.signature));
        let result = self
            .rpc_call("eth_sendRawTransaction", json!([tx_hex]))
            .await?;
        let hash = result
            .as_str()
            .filter(|hash| {
                hash.starts_with("0x")
                    && hash.len() == 66
                    && hash[2..]
                        .chars()
                        .all(|character| character.is_ascii_hexdigit())
            })
            .ok_or_else(|| WalletError::network("RPC returned an invalid transaction hash"))?;

        Ok(hash.to_string())
    }

    pub async fn get_transaction_status(
        &self,
        transaction_hash: &TransactionHash,
    ) -> Result<TransactionStatus, WalletError> {
        if transaction_hash.is_empty() {
            return Err(WalletError::validation("Transaction hash cannot be empty"));
        }

        let receipt = self
            .rpc_call("eth_getTransactionReceipt", json!([transaction_hash]))
            .await?;
        transaction_status_from_receipt(&receipt)
    }

    pub async fn estimate_gas(&self, to_address: &str, amount: u64) -> Result<u64, WalletError> {
        if to_address.is_empty() {
            return Err(WalletError::validation("Recipient address cannot be empty"));
        }
        let result = self
            .rpc_call(
                "eth_estimateGas",
                json!([{ "to": to_address, "value": format!("0x{amount:x}") }]),
            )
            .await?;
        parse_rpc_quantity(&result, "gas estimate")
    }

    pub async fn get_gas_price(&self, _network: Network) -> Result<u64, WalletError> {
        let result = self.rpc_call("eth_gasPrice", json!([])).await?;
        parse_rpc_quantity(&result, "gas price")
    }
}

fn transaction_status_from_receipt(receipt: &Value) -> Result<TransactionStatus, WalletError> {
    if receipt.is_null() {
        return Ok(TransactionStatus::Pending);
    }

    match receipt.get("status").and_then(Value::as_str) {
        Some("0x1") => Ok(TransactionStatus::Confirmed),
        Some("0x0") => Ok(TransactionStatus::Failed),
        Some(_) => Err(WalletError::network(
            "RPC returned an unsupported transaction receipt status",
        )),
        None => Err(WalletError::network(
            "RPC returned a transaction receipt without a status",
        )),
    }
}

fn parse_rpc_quantity(value: &Value, field: &str) -> Result<u64, WalletError> {
    let quantity = value
        .as_str()
        .and_then(|value| value.strip_prefix("0x"))
        .filter(|digits| !digits.is_empty())
        .ok_or_else(|| WalletError::network(format!("RPC returned an invalid {field}")))?;

    u64::from_str_radix(quantity, 16)
        .map_err(|_| WalletError::network(format!("RPC returned an invalid {field}")))
}

/// Initialize transactions.
pub async fn init() -> Result<(), WalletError> {
    log::info!("Initializing transactions");
    Ok(())
}

/// Cleanup transactions.
pub async fn cleanup() -> Result<(), WalletError> {
    log::info!("Cleaning up transactions");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_transactions_init() {
        assert!(init().await.is_ok());
    }

    #[tokio::test]
    async fn test_transactions_cleanup() {
        assert!(cleanup().await.is_ok());
    }

    #[tokio::test]
    async fn test_transaction_manager_creates_valid_transaction() {
        let manager = TransactionManager::new("http://localhost:8545".to_string());
        let transaction = manager
            .create_transaction(
                "0x742d35Cc6634C0532925a3b8D4C9db96C4b4d8b6".to_string(),
                "1000000000000000000".to_string(),
                Network::CoreTestnet,
            )
            .await;

        assert!(transaction.is_ok());
        let Some(transaction) = transaction.ok() else {
            return;
        };
        assert_eq!(transaction.to, "0x742d35Cc6634C0532925a3b8D4C9db96C4b4d8b6");
        assert_eq!(transaction.value, "1000000000000000000");
        assert_eq!(transaction.chain_id, 1114);
    }

    #[test]
    fn null_receipt_is_pending() {
        assert!(matches!(
            transaction_status_from_receipt(&Value::Null),
            Ok(TransactionStatus::Pending)
        ));
    }

    #[test]
    fn successful_receipt_is_confirmed() {
        assert!(matches!(
            transaction_status_from_receipt(&json!({ "status": "0x1" })),
            Ok(TransactionStatus::Confirmed)
        ));
    }

    #[test]
    fn reverted_receipt_is_failed() {
        assert!(matches!(
            transaction_status_from_receipt(&json!({ "status": "0x0" })),
            Ok(TransactionStatus::Failed)
        ));
    }

    #[test]
    fn receipt_without_status_is_rejected() {
        assert!(transaction_status_from_receipt(&json!({ "blockNumber": "0x1" })).is_err());
    }

    #[test]
    fn rpc_quantity_requires_valid_hex() {
        assert_eq!(
            parse_rpc_quantity(&json!("0x5208"), "gas estimate").ok(),
            Some(21_000)
        );
        assert!(parse_rpc_quantity(&json!("21000"), "gas estimate").is_err());
        assert!(parse_rpc_quantity(&json!("0x"), "gas estimate").is_err());
    }
}
