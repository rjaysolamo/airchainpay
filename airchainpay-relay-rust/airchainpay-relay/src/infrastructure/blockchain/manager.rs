use crate::app::transaction_service::QueuedTransaction;
use crate::infrastructure::config::Config;
use anyhow::{anyhow, Result};
use ethers::{
    core::types::{Bytes, H256},
    providers::{Http, Middleware, Provider},
};
use std::collections::HashMap;

pub struct BlockchainManager {
    providers: HashMap<u64, Provider<Http>>,
}

impl BlockchainManager {
    pub fn new(config: Config) -> Result<Self> {
        let mut providers = HashMap::new();

        for (chain_id, chain_config) in &config.supported_chains {
            let provider =
                Provider::<Http>::try_from(chain_config.rpc_url.as_str()).map_err(|error| {
                    anyhow!(
                        "Failed to create HTTP provider for chain {}: {}",
                        chain_id,
                        error
                    )
                })?;
            providers.insert(*chain_id, provider);
        }

        if providers.is_empty() {
            return Err(anyhow!("No RPC providers are configured"));
        }

        Ok(Self { providers })
    }

    pub async fn get_network_status(&self) -> Result<HashMap<String, String>> {
        let mut status = HashMap::new();
        let mut healthy = 0usize;

        for (chain_id, provider) in &self.providers {
            match provider.get_block_number().await {
                Ok(block_number) => {
                    healthy += 1;
                    status.insert(
                        format!("chain_{}", chain_id),
                        format!("healthy:{}", block_number),
                    );
                }
                Err(error) => {
                    status.insert(
                        format!("chain_{}", chain_id),
                        format!("unhealthy:{}", error),
                    );
                }
            }
        }

        let overall_status = if healthy == self.providers.len() {
            "healthy"
        } else if healthy > 0 {
            "degraded"
        } else {
            "unhealthy"
        };

        status.insert("overall_status".to_string(), overall_status.to_string());
        status.insert("total_chains".to_string(), self.providers.len().to_string());
        status.insert("healthy_chains".to_string(), healthy.to_string());
        status.insert("timestamp".to_string(), chrono::Utc::now().to_rfc3339());
        Ok(status)
    }

    pub async fn send_transaction(&self, tx: &QueuedTransaction) -> Result<H256> {
        let provider = self
            .providers
            .get(&tx.chain_id)
            .ok_or_else(|| anyhow!("No provider for chain_id {}", tx.chain_id))?;

        let signed_tx = tx
            .metadata
            .get("signedTx")
            .and_then(serde_json::Value::as_str)
            .ok_or_else(|| anyhow!("No signedTx string in transaction metadata"))?;
        let raw_tx = hex::decode(signed_tx.trim_start_matches("0x"))?;

        let pending_tx = provider.send_raw_transaction(Bytes::from(raw_tx)).await?;
        let receipt = pending_tx
            .await?
            .ok_or_else(|| anyhow!("Transaction was not mined before the provider timeout"))?;

        Ok(receipt.transaction_hash)
    }
}
