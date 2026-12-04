#![cfg_attr(not(feature = "std"), no_std)]

#[cfg(not(feature = "std"))]
extern crate alloc;

pub mod debug;
pub mod ec;
pub mod field;
pub mod hash;
pub mod relations;
pub mod shplemini;
pub mod sumcheck;
pub mod transcript;
pub mod types;
pub mod utils;
pub mod verifier;

/// Proof size for a circuit of 2^log_n gates:
/// 16 pairing + 8 commitments + 8 univariate evals per round + 41 evals
/// + (log_n-1) folds + log_n gemini evals + 2 final commitments.
pub const fn proof_bytes(log_n: usize) -> usize {
    (16 + 8 * 2 + 8 * log_n + 41 + 2 * (log_n - 1) + log_n + 2 * 2) * 32
}

pub use verifier::UltraHonkVerifier;
