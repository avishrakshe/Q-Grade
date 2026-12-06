use anchor_lang::prelude::*;

use crate::state::*;

#[derive(Accounts)]
pub struct Close<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [BACKUP_SEED, owner.key().as_ref()],
        bump = backup.bump,
        has_one = owner,
        close = owner,
    )]
    pub backup: Account<'info, BackupKeys>,
}

pub fn handler(ctx: Context<Close>) -> Result<()> {
    emit!(BackupClosed { owner: ctx.accounts.owner.key(), timestamp: Clock::get()?.unix_timestamp });
    Ok(())
}
