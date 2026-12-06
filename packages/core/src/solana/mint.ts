import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAMS } from "../constants";
import type { MintInfo } from "../types";
import { isParsed, type SolanaReader } from "./rpc";

export class NotAMintError extends Error {}

interface ExtJson {
  extension: string;
  state?: Record<string, unknown>;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);

/**
 * Read a Token or Token-2022 mint via jsonParsed (the RPC node decodes the layout and
 * every extension, so there is no hand-rolled parsing to get wrong).
 */
export async function readMint(reader: SolanaReader, mint: string): Promise<MintInfo> {
  const { value, slot, evidenceId } = await reader.getAccount(mint);
  if (!value) throw new NotAMintError(`${mint}: account not found`);
  if (!TOKEN_PROGRAMS.has(value.owner)) throw new NotAMintError(`${mint}: owner ${value.owner} is not a token program`);
  if (!isParsed(value.data) || value.data.parsed.type !== "mint")
    throw new NotAMintError(`${mint}: not a mint account`);

  const info = value.data.parsed.info;
  const exts = (info.extensions as ExtJson[] | undefined) ?? [];
  const ext = (name: string) => exts.find((e) => e.extension === name)?.state ?? null;

  const otherAuthorities: Record<string, string | null> = {};
  const note = (k: string, v: unknown) => {
    if (v !== undefined) otherAuthorities[k] = str(v);
  };
  note("closeAuthority", ext("mintCloseAuthority")?.closeAuthority);
  note("transferFeeConfigAuthority", ext("transferFeeConfig")?.transferFeeConfigAuthority);
  note("withdrawWithheldAuthority", ext("transferFeeConfig")?.withdrawWithheldAuthority);
  note("confidentialTransferAuthority", ext("confidentialTransferMint")?.authority);
  note("transferHookAuthority", ext("transferHook")?.authority);
  note("metadataPointerAuthority", ext("metadataPointer")?.authority);
  note("metadataUpdateAuthority", ext("tokenMetadata")?.updateAuthority);
  note("pausableAuthority", ext("pausableConfig")?.authority);
  note("scaledUiAmountAuthority", ext("scaledUiAmountConfig")?.authority);

  return {
    mint,
    program: value.owner,
    is2022: value.owner === TOKEN_2022_PROGRAM_ID,
    decimals: Number(info.decimals),
    supply: String(info.supply),
    mintAuthority: str(info.mintAuthority),
    freezeAuthority: str(info.freezeAuthority),
    permanentDelegate: str(ext("permanentDelegate")?.delegate),
    transferHookProgram: str(ext("transferHook")?.programId),
    otherAuthorities,
    slot,
    evidenceId,
  };
}
