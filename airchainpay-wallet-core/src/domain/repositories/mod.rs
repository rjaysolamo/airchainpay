//! Domain repositories
//!
//! This module contains repository traits for data access
//! following Domain-Driven Design principles.

pub mod storage_repository;
pub mod transaction_repository;

// Re-export repositories
pub use storage_repository::*;
pub use transaction_repository::*;
