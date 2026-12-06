use anchor_lang::prelude::*;

use crate::error::validate;
use crate::state::*;

#[derive(Accounts)]
pub struct Register<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        init,
        payer = owner,
        space = 8 + BackupKeys::INIT_SPACE,
        seeds = [BACKUP_SEED, owner.key().as_ref()],
        bump,
    )]
    pub backup: Account<'info, BackupKeys>,

    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<Register>, commitment: [u8; 32], schemes: u8) -> Result<()> {
    validate(&commitment, schemes)?;
    let now = Clock::get()?.unix_timestamp;
    let b = &mut ctx.accounts.backup;
    b.owner = ctx.accounts.owner.key();
    b.commitment = commitment;
    b.schemes = schemes;
    b.created_at = now;
    b.updated_at = now;
    b.bump = ctx.bumps.backup;
    emit!(BackupRegistered { owner: b.owner, commitment, schemes, timestamp: now });
    Ok(())
}
