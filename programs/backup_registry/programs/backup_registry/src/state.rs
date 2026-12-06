use anchor_lang::prelude::*;

pub const BACKUP_SEED: &[u8] = b"backup";

pub const SCHEME_FALCON_512: u8 = 1;
pub const SCHEME_ML_DSA_44: u8 = 2;
pub const SCHEME_SLH_DSA_128S: u8 = 4;
pub const SCHEMES_ALL: u8 = SCHEME_FALCON_512 | SCHEME_ML_DSA_44 | SCHEME_SLH_DSA_128S;

/// PDA ["backup", owner]
#[account]
#[derive(InitSpace)]
pub struct BackupKeys {
    pub owner: Pubkey,
    pub commitment: [u8; 32],
    pub schemes: u8,
    pub created_at: i64,
    pub updated_at: i64,
    pub bump: u8,
}

#[event]
pub struct BackupRegistered {
    pub owner: Pubkey,
    pub commitment: [u8; 32],
    pub schemes: u8,
    pub timestamp: i64,
}

#[event]
pub struct BackupUpdated {
    pub owner: Pubkey,
    pub commitment: [u8; 32],
    pub schemes: u8,
    pub timestamp: i64,
}

#[event]
pub struct BackupClosed {
    pub owner: Pubkey,
    pub timestamp: i64,
}
