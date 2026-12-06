//! Q-Grade post-quantum backup registry — DEVNET PROTOTYPE, not the official Solana program.
//!
//! Mirrors the shape of the planned native registry: an owner commits to a set of post-quantum
//! public keys (32-byte commitment) and pays a refundable rent deposit. Private keys never touch
//! the chain; the commitment is
//!   sha256( concat over entries sorted by scheme_id of (scheme_id:u8 || pubkey_bytes) )
//! with scheme ids 1 = Falcon-512, 2 = ML-DSA-44, 4 = SLH-DSA-128s (also the `schemes` bitmask).
pub mod error;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use instructions::*;
pub use state::*;

declare_id!("FBvWi26i3TLjrXRkKGHknSNFGCwhAbZ82GR41hSMZYud");

#[program]
pub mod backup_registry {
    use super::*;

    /// Register a backup commitment for the signing owner. Owner pays rent (refunded on close).
    pub fn register(ctx: Context<Register>, commitment: [u8; 32], schemes: u8) -> Result<()> {
        instructions::register::handler(ctx, commitment, schemes)
    }

    /// Replace the commitment (e.g. key rotation).
    pub fn update(ctx: Context<Update>, commitment: [u8; 32], schemes: u8) -> Result<()> {
        instructions::update::handler(ctx, commitment, schemes)
    }

    /// Close the record and return the deposit to the owner.
    pub fn close(ctx: Context<Close>) -> Result<()> {
        instructions::close::handler(ctx)
    }
}
