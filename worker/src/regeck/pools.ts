import { num } from "./util";

export interface Pool {
  pool: string;
  mint: string;
  symbol: string;
  name: string;
  dex: string | null;
  priceUsd: number;
  ch5m: number;
  ch1h: number;
  ch6h: number;
  ch24h: number;
  vol1h: number;
  vol24h: number;
  liquidity: number;
  mcap: number | null;
  fdv: number | null;
  createdAt: number | null;
  buys1h: number;
  sells1h: number;
}

export function parsePool(p: any, included: any[] = []): Pool | null {
  const a = p?.attributes;
  if (!a || !p.id) return null;
  const baseId: string | undefined = p.relationships?.base_token?.data?.id;
  if (!baseId || !baseId.startsWith("solana_")) return null;
  const tok = included.find((i) => i?.id === baseId)?.attributes;
  const nm = String(a.name ?? "").split(" / ")[0];
  const created = a.pool_created_at ? Date.parse(a.pool_created_at) : NaN;
  const tx = a.transactions?.h1 ?? {};
  return {
    pool: a.address ?? String(p.id).replace(/^solana_/, ""),
    mint: baseId.slice(7),
    symbol: String(tok?.symbol ?? nm).slice(0, 24),
    name: String(tok?.name ?? nm).slice(0, 60),
    dex: p.relationships?.dex?.data?.id ?? null,
    priceUsd: num(a.base_token_price_usd),
    ch5m: num(a.price_change_percentage?.m5),
    ch1h: num(a.price_change_percentage?.h1),
    ch6h: num(a.price_change_percentage?.h6),
    ch24h: num(a.price_change_percentage?.h24),
    vol1h: num(a.volume_usd?.h1),
    vol24h: num(a.volume_usd?.h24),
    liquidity: num(a.reserve_in_usd),
    mcap: a.market_cap_usd != null ? num(a.market_cap_usd) : null,
    fdv: a.fdv_usd != null ? num(a.fdv_usd) : null,
    createdAt: Number.isFinite(created) ? created : null,
    buys1h: num(tx.buys),
    sells1h: num(tx.sells),
  };
}

export function parsePools(json: any): Pool[] {
  const inc = json?.included ?? [];
  return (json?.data ?? []).map((p: any) => parsePool(p, inc)).filter(Boolean) as Pool[];
}

/** Pump.fun bonding-curve DEX id. After graduation this pool often keeps a stale reserve and a frozen price. */
export const PUMPFUN_CURVE = "pump-fun";

export const isCurvePool = (p: Pool): boolean => (p.dex ?? "").toLowerCase() === PUMPFUN_CURVE;

/**
 * Pick the pool to quote, chart and link.
 * Drop a pump-fun bonding curve when any other pool exists (the token has migrated).
 * Drop zero 24h-volume pools when at least one pool is still trading.
 * Rank the rest by 24h volume, then by liquidity. `prefer` (token endpoint top pool, or a
 * graduated destination) wins if it survives those filters.
 */
export function pickMainPool(pools: Pool[], prefer?: string | null): Pool | null {
  if (!pools.length) return null;
  const rest = pools.filter((p) => !isCurvePool(p));
  let list = rest.length ? rest : pools.slice();
  const live = list.filter((p) => p.vol24h > 0);
  if (live.length) list = live;
  if (prefer) {
    const id = prefer.replace(/^solana_/, "");
    const hit = list.find((p) => p.pool === id);
    if (hit) return hit;
  }
  list.sort((a, b) => b.vol24h - a.vol24h || b.liquidity - a.liquidity);
  return list[0];
}

/** Short DEX name for display. Unknown ids are returned as-is. */
export function tidyDex(id: string | null | undefined): string | null {
  if (!id) return null;
  const k = id.toLowerCase();
  const names: Record<string, string> = {
    "pump-fun": "Pump.fun",
    pumpswap: "PumpSwap",
    raydium: "Raydium",
    "raydium-cpmm": "Raydium",
    "raydium-clmm": "Raydium",
    orca: "Orca",
    whirlpool: "Orca",
    meteora: "Meteora",
    "meteora-dlmm": "Meteora",
    "meteora-damm-v2": "Meteora",
    phoenix: "Phoenix",
    lifinity: "Lifinity",
  };
  return names[k] ?? id;
}


/** Volume in the last hour against the average hour of the 23 before it. */
export function volumeMultiple(p: Pool): number {
  const prior = Math.max(p.vol24h - p.vol1h, 0) / 23;
  if (prior < 50) return 0;
  return p.vol1h / prior;
}

export const SOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
/** Majors and stables are not "movers". */
export const SKIP = new Set([
  SOL_MINT,
  USDC_MINT,
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So",
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn",
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs",
  "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB",
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
]);
/** Well-known Solana tokens Regeck always checks, on top of whatever is trending. */
export const WATCH = [
  "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", // BONK
  "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", // WIF
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", // JUP
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", // RAY
  "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", // PYTH
  "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", // JTO
  "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", // POPCAT
  "27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4", // JLP
  "TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6", // TNSR
  "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5", // MEW
  "9cRCn9rGT8V2imeM2BaKs13yhMEais3ruM3rPvTGpump", // ANSEM
];
/** Tickers people ask about most, pinned so a lookalike never wins the search. */
export const KNOWN: Record<string, string> = {
  bonk: WATCH[0], wif: WATCH[1], dogwifhat: WATCH[1], jup: WATCH[2], jupiter: WATCH[2], ray: WATCH[3], raydium: WATCH[3],
  pyth: WATCH[4], jto: WATCH[5], jito: WATCH[5], popcat: WATCH[6], jlp: WATCH[7], tnsr: WATCH[8], tensor: WATCH[8], mew: WATCH[9], ansem: WATCH[10],
  sol: SOL_MINT, usdc: USDC_MINT,
};
