use anchor_lang::prelude::*;

#[error_code]
pub enum RegistryError {
    #[msg("schemes must be a non-empty subset of 1 Falcon-512, 2 ML-DSA-44, 4 SLH-DSA-128s")]
    InvalidSchemes,
    #[msg("commitment must not be all zeros")]
    EmptyCommitment,
}

pub fn validate(commitment: &[u8; 32], schemes: u8) -> Result<()> {
    require!(
        schemes != 0 && schemes & !crate::state::SCHEMES_ALL == 0,
        RegistryError::InvalidSchemes
    );
    require!(commitment.iter().any(|b| *b != 0), RegistryError::EmptyCommitment);
    Ok(())
}
