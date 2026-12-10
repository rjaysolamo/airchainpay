//! Small error-construction helpers. Public APIs use `anyhow::Result<T>`.

pub struct WalletError;

impl WalletError {
    pub fn config(message: impl std::fmt::Display) -> anyhow::Error {
        anyhow::anyhow!("Configuration error: {message}")
    }

    pub fn crypto(message: impl std::fmt::Display) -> anyhow::Error {
        anyhow::anyhow!("Cryptographic error: {message}")
    }

    pub fn validation(message: impl std::fmt::Display) -> anyhow::Error {
        anyhow::anyhow!("Validation error: {message}")
    }

    pub fn storage(message: impl std::fmt::Display) -> anyhow::Error {
        anyhow::anyhow!("Storage error: {message}")
    }

    pub fn network(message: impl std::fmt::Display) -> anyhow::Error {
        anyhow::anyhow!("Network error: {message}")
    }

    pub fn wallet_not_found(message: impl std::fmt::Display) -> anyhow::Error {
        anyhow::anyhow!("Wallet not found: {message}")
    }

    pub fn wallet_already_exists(message: impl std::fmt::Display) -> anyhow::Error {
        anyhow::anyhow!("Wallet already exists: {message}")
    }

    pub fn transaction(message: impl std::fmt::Display) -> anyhow::Error {
        anyhow::anyhow!("Transaction error: {message}")
    }

    pub fn ble(message: impl std::fmt::Display) -> anyhow::Error {
        anyhow::anyhow!("BLE error: {message}")
    }

    pub fn internal(message: impl std::fmt::Display) -> anyhow::Error {
        anyhow::anyhow!("Internal error: {message}")
    }

    pub fn not_implemented(message: &str) -> anyhow::Error {
        anyhow::anyhow!("Not implemented: {message}")
    }
}

#[cfg(test)]
mod tests {
    use super::WalletError;

    #[test]
    fn error_helpers_preserve_context() {
        let error = WalletError::crypto("Encryption failed");
        assert!(error.to_string().contains("Cryptographic error"));
        assert!(error.to_string().contains("Encryption failed"));
    }
}
