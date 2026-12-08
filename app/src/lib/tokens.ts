import { address } from '@solana/kit'

import { mainnetRpc } from '@/features/wallet/data-access/mainnet-rpc'

export const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
export const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'

/** One token account the wallet owns, read straight from chain. */
export type TokenAccount = {
  pubkey: string
  mint: string
  program: string
  raw: bigint
  decimals: number
  ui: number
  lamports: bigint
  /** Empty, owned by this wallet and safe to close for its rent. */
  closable: boolean
}

function parse(list: any[], program: string, owner: string): TokenAccount[] {
  return list.map((a) => {
    const info = a.account.data.parsed.info
    const raw = BigInt(info.tokenAmount.amount)
    const exts: string[] = (info.extensions ?? []).map((e: any) => e.extension)
    // Token-2022 extensions like withheld fees block a close; only plain accounts are offered.
    const plainExts = exts.every((e) => e === 'immutableOwner')
    const closeOk = !info.closeAuthority || info.closeAuthority === owner
    return {
      pubkey: String(a.pubkey),
      mint: String(info.mint),
      program,
      raw,
      decimals: Number(info.tokenAmount.decimals),
      ui: Number(info.tokenAmount.uiAmountString ?? info.tokenAmount.uiAmount ?? 0),
      lamports: BigInt(a.account.lamports),
      closable: raw === 0n && info.state === 'initialized' && !info.isNative && plainExts && closeOk,
    }
  })
}

/** Every SPL and Token-2022 account the wallet owns, on mainnet. */
export async function tokenAccounts(owner: string): Promise<TokenAccount[]> {
  const get = (program: string) =>
    mainnetRpc
      .getTokenAccountsByOwner(address(owner), { programId: address(program) }, { encoding: 'jsonParsed', commitment: 'confirmed' })
      .send()
      .then((r) => parse(r.value as any[], program, owner))
  const [a, b] = await Promise.all([get(TOKEN_PROGRAM), get(TOKEN_2022_PROGRAM).catch(() => [] as TokenAccount[])])
  return [...a, ...b]
}

/** Total balance of one mint across the wallet's accounts. */
export function balanceOf(accounts: TokenAccount[], mint: string): { raw: bigint; decimals: number; ui: number } {
  const mine = accounts.filter((a) => a.mint === mint)
  const raw = mine.reduce((s, a) => s + a.raw, 0n)
  const decimals = mine[0]?.decimals ?? 0
  return { raw, decimals, ui: Number(raw) / 10 ** decimals }
}

/** Part of a raw balance, rounded down. pct is 1 to 100. */
export function portion(raw: bigint, pct: number): bigint {
  if (pct >= 100) return raw
  return (raw * BigInt(Math.round(pct * 100))) / 10000n
}
