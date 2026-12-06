use anchor_lang::prelude::*;

use crate::error::validate;
use crate::state::*;

#[derive(Accounts)]
pub struct Update<'info> {
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [BACKUP_SEED, owner.key().as_ref()],
        bump = backup.bump,
        has_one = owner,
    )]
    pub backup: Account<'info, BackupKeys>,
}

pub fn handler(ctx: Context<Update>, commitment: [u8; 32], schemes: u8) -> Result<()> {
    validate(&commitment, schemes)?;
    let now = Clock::get()?.unix_timestamp;
    let b = &mut ctx.accounts.backup;
    b.commitment = commitment;
    b.schemes = schemes;
    b.updated_at = now;
    emit!(BackupUpdated { owner: b.owner, commitment, schemes, timestamp: now });
    Ok(())
}
