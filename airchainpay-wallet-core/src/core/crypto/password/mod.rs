//! Password management for the wallet core
//!
//! This module handles password hashing, verification, and generation.

pub mod password_algorithm;
pub mod password_config;
pub mod password_hasher;

// Re-export all public items from submodules
pub use password_algorithm::*;
pub use password_config::*;
pub use password_hasher::*;
