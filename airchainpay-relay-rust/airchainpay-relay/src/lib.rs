pub mod airchainpay {
    include!(concat!(env!("OUT_DIR"), "/airchainpay.rs"));
}

pub mod api;
pub mod app;
pub mod domain;
pub mod infrastructure;
pub mod middleware;
pub mod scripts;
pub mod utils;
pub mod validators;
