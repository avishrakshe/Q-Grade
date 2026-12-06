use {
    anchor_lang::{
        prelude::Pubkey, solana_program::instruction::Instruction, system_program, AccountDeserialize,
        InstructionData, ToAccountMetas,
    },
    backup_registry::{accounts, instruction, BackupKeys, BACKUP_SEED},
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const SO: &[u8] = include_bytes!("../../../target/deploy/backup_registry.so");

fn setup() -> (LiteSVM, Keypair) {
    let mut svm = LiteSVM::new();
    svm.add_program(backup_registry::id(), SO).unwrap();
    let owner = Keypair::new();
    svm.airdrop(&owner.pubkey(), 2_000_000_000).unwrap();
    (svm, owner)
}

fn pda(owner: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[BACKUP_SEED, owner.as_ref()], &backup_registry::id()).0
}

fn send(svm: &mut LiteSVM, ix: Instruction, signer: &Keypair) -> bool {
    svm.expire_blockhash();
    let msg = Message::new_with_blockhash(&[ix], Some(&signer.pubkey()), &svm.latest_blockhash());
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[signer]).unwrap();
    svm.send_transaction(tx).is_ok()
}

fn register_ix(owner: &Pubkey, commitment: [u8; 32], schemes: u8) -> Instruction {
    Instruction::new_with_bytes(
        backup_registry::id(),
        &instruction::Register { commitment, schemes }.data(),
        accounts::Register { owner: *owner, backup: pda(owner), system_program: system_program::ID }.to_account_metas(None),
    )
}

fn update_ix(owner: &Pubkey, backup: Pubkey, commitment: [u8; 32], schemes: u8) -> Instruction {
    Instruction::new_with_bytes(
        backup_registry::id(),
        &instruction::Update { commitment, schemes }.data(),
        accounts::Update { owner: *owner, backup }.to_account_metas(None),
    )
}

fn read(svm: &LiteSVM, addr: &Pubkey) -> Option<BackupKeys> {
    let acc = svm.get_account(addr)?;
    if acc.data.is_empty() {
        return None;
    }
    BackupKeys::try_deserialize(&mut acc.data.as_slice()).ok()
}

#[test]
fn register_stores_commitment() {
    let (mut svm, owner) = setup();
    let c = [7u8; 32];
    assert!(send(&mut svm, register_ix(&owner.pubkey(), c, 0b111), &owner));
    let b = read(&svm, &pda(&owner.pubkey())).expect("account");
    assert_eq!(b.owner, owner.pubkey());
    assert_eq!(b.commitment, c);
    assert_eq!(b.schemes, 7);
    assert_eq!(b.created_at, b.updated_at);
    // registering twice fails (PDA already initialised)
    assert!(!send(&mut svm, register_ix(&owner.pubkey(), [8u8; 32], 1), &owner));
}

#[test]
fn register_rejects_bad_input() {
    let (mut svm, owner) = setup();
    assert!(!send(&mut svm, register_ix(&owner.pubkey(), [1u8; 32], 0), &owner)); // no schemes
    assert!(!send(&mut svm, register_ix(&owner.pubkey(), [1u8; 32], 8), &owner)); // unknown scheme bit
    assert!(!send(&mut svm, register_ix(&owner.pubkey(), [0u8; 32], 1), &owner)); // empty commitment
    assert!(read(&svm, &pda(&owner.pubkey())).is_none());
}

#[test]
fn update_by_owner_only() {
    let (mut svm, owner) = setup();
    assert!(send(&mut svm, register_ix(&owner.pubkey(), [1u8; 32], 1), &owner));
    let backup = pda(&owner.pubkey());

    // another key cannot update someone else's record
    let mallory = Keypair::new();
    svm.airdrop(&mallory.pubkey(), 1_000_000_000).unwrap();
    assert!(!send(&mut svm, update_ix(&mallory.pubkey(), backup, [9u8; 32], 2), &mallory));

    assert!(send(&mut svm, update_ix(&owner.pubkey(), backup, [2u8; 32], 6), &owner));
    let b = read(&svm, &backup).unwrap();
    assert_eq!(b.commitment, [2u8; 32]);
    assert_eq!(b.schemes, 6);
}

#[test]
fn close_refunds_owner() {
    let (mut svm, owner) = setup();
    assert!(send(&mut svm, register_ix(&owner.pubkey(), [3u8; 32], 2), &owner));
    let backup = pda(&owner.pubkey());
    let deposit = svm.get_account(&backup).unwrap().lamports;
    assert!(deposit > 0);
    let before = svm.get_balance(&owner.pubkey()).unwrap();

    let ix = Instruction::new_with_bytes(
        backup_registry::id(),
        &instruction::Close {}.data(),
        accounts::Close { owner: owner.pubkey(), backup }.to_account_metas(None),
    );
    assert!(send(&mut svm, ix, &owner));
    assert!(read(&svm, &backup).is_none());
    let after = svm.get_balance(&owner.pubkey()).unwrap();
    // deposit returned minus the 5000-lamport fee
    assert_eq!(after, before + deposit - 5000);
}
