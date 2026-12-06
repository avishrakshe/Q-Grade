import bs58 from "bs58";
import {
  BPF_LOADER_1_ID,
  BPF_LOADER_2_ID,
  BPF_LOADER_UPGRADEABLE_ID,
  LOADER_V4_ID,
  NATIVE_LOADER_ID,
} from "../constants";
import type { EvidenceId } from "../types";
import { base64Data, isParsed, type SolanaReader } from "./rpc";

export type ProgramUpgradeInfo =
  | { status: "upgradeable"; authority: string; programData: string | null; evidence: EvidenceId[] }
  | { status: "final"; reason: string; programData: string | null; evidence: EvidenceId[] }
  | { status: "not_program"; reason: string; evidence: EvidenceId[] };

/**
 * Program -> programdata -> upgrade authority.
 * BPF Upgradeable Loader programdata layout: u32 tag (=3) | u64 slot | Option<Pubkey> (1 + 32).
 * We fetch only the first 45 bytes (dataSlice) rather than the whole ELF.
 */
export async function readProgramUpgradeAuthority(
  reader: SolanaReader,
  programId: string,
): Promise<ProgramUpgradeInfo> {
  const prog = await reader.getAccount(programId);
  const ev = [prog.evidenceId];
  const acc = prog.value;
  if (!acc) return { status: "not_program", reason: "account not found", evidence: ev };
  if (!acc.executable) return { status: "not_program", reason: `not executable (owner ${acc.owner})`, evidence: ev };

  if (acc.owner === BPF_LOADER_2_ID || acc.owner === BPF_LOADER_1_ID)
    return { status: "final", reason: "non-upgradeable loader", programData: null, evidence: ev };
  if (acc.owner === NATIVE_LOADER_ID)
    return { status: "final", reason: "native program (changes only with validator releases)", programData: null, evidence: ev };

  if (acc.owner === LOADER_V4_ID) {
    // LoaderV4 state: u64 slot | Pubkey authority_address_or_next_version | u64 status (0 retracted, 1 deployed, 2 finalized)
    const raw = await reader.getAccount(programId, { encoding: "base64", dataSlice: { offset: 0, length: 48 } });
    ev.push(raw.evidenceId);
    const b = raw.value ? base64Data(raw.value.data) : null;
    if (!b || b.length < 48) return { status: "not_program", reason: "loader-v4 state unreadable", evidence: ev };
    const status = b[40]!;
    if (status === 2) return { status: "final", reason: "loader-v4 finalized", programData: null, evidence: ev };
    return { status: "upgradeable", authority: bs58.encode(b.slice(8, 40)), programData: null, evidence: ev };
  }

  if (acc.owner !== BPF_LOADER_UPGRADEABLE_ID)
    return { status: "not_program", reason: `unknown loader ${acc.owner}`, evidence: ev };

  if (!isParsed(acc.data) || acc.data.parsed.type !== "program")
    return { status: "not_program", reason: "not a program account", evidence: ev };
  const programData = String(acc.data.parsed.info.programData);

  const pd = await reader.getAccount(programData, { encoding: "base64", dataSlice: { offset: 0, length: 45 } });
  ev.push(pd.evidenceId);
  const bytes = pd.value ? base64Data(pd.value.data) : null;
  if (!bytes || bytes.length < 13) return { status: "not_program", reason: "programdata unreadable", evidence: ev };
  const tag = bytes[0]! | (bytes[1]! << 8) | (bytes[2]! << 16) | (bytes[3]! << 24);
  if (tag !== 3) return { status: "not_program", reason: `programdata tag ${tag}`, evidence: ev };
  if (bytes[12] === 0) return { status: "final", reason: "upgrade authority is None", programData, evidence: ev };
  return { status: "upgradeable", authority: bs58.encode(bytes.slice(13, 45)), programData, evidence: ev };
}
