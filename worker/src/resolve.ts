import type { Env } from "./regeck/env";
import { HttpError } from "./regeck/env";
import { cg } from "./regeck/cg";
import { KNOWN, parsePools, pickMainPool } from "./regeck/pools";
import { isMint } from "./regeck/util";
import { matchStock, type StockMatch } from "./stocks";

export const SKR_MINT = "SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3";
export const TOMO_MINT = "EMQGeopasoZZUqiPDErvSL1QqvGr5WfZ1hbcvmAf8C3Y";
const PINNED: Record<string, string> = { ...KNOWN, skr: SKR_MINT, seeker: SKR_MINT, tomo: TOMO_MINT, solana: KNOWN.sol, "dog wif hat": KNOWN.wif, "dog with hat": KNOWN.wif, whiff: KNOWN.wif, bunk: KNOWN.bonk };

export interface Lookalike { mint: string; symbol: string; name: string; vol24h: number; liquidity: number; listed: boolean }

export type Resolved =
  | { kind: "token"; mint: string; query: string; others?: Lookalike[] }
  | { kind: "stock"; mint: string; query: string; stock: StockMatch };

/**
 * Crypto tokens by ticker or name, mint first. Several mints often share one meme ticker, so the pick is:
 * a mint the user already holds or watches, then a mint CoinGecko lists as a coin, then the busiest live pool.
 * The other live mints with the same name come back too, so the app can show them and the mint is never hidden.
 */
export async function resolveCrypto(env: Env, q: string, known: string[] = []): Promise<{ mint: string; others: Lookalike[] } | null> {
  if (isMint(q)) return { mint: q, others: [] };
  const pinned = PINNED[q.toLowerCase()] ?? PINNED[q.toLowerCase().replace(/\s+/g, "")];
  if (pinned) return { mint: pinned, others: [] };
  const j = await cg<any>(env, `/onchain/search/pools?query=${encodeURIComponent(q)}&network=solana&include=base_token&page=1`, 600);
  const all = parsePools(j);
  const inc: any[] = j?.included ?? [];
  const listed = (mint: string) => typeof inc.find((i) => i?.id === `solana_${mint}`)?.attributes?.coingecko_coin_id === "string";
  const lc = q.toLowerCase().replace(/\s+/g, "");
  const bySymbol = all.filter((p) => p.symbol.toLowerCase().replace(/\s+/g, "") === lc);
  const exact = bySymbol.length ? bySymbol : all.filter((p) => p.name.toLowerCase().replace(/\s+/g, "") === lc);
  if (!exact.length) return null;
  const byMint = new Map<string, typeof exact>();
  for (const p of exact) byMint.set(p.mint, [...(byMint.get(p.mint) ?? []), p]);
  const best = [...byMint.values()].map((ps) => pickMainPool(ps)).filter((p): p is NonNullable<typeof p> => !!p && p.vol24h > 0);
  if (!best.length) return null;
  const knownSet = new Set(known.filter(isMint));
  const rank = (p: (typeof best)[number]) => (knownSet.has(p.mint) ? 2 : 0) + (listed(p.mint) ? 1 : 0);
  best.sort((a, b) => rank(b) - rank(a) || b.vol24h - a.vol24h || b.liquidity - a.liquidity);
  const others = best.slice(1, 4).map((p) => ({ mint: p.mint, symbol: p.symbol, name: p.name, vol24h: p.vol24h, liquidity: p.liquidity, listed: listed(p.mint) }));
  return { mint: best[0].mint, others };
}

const STOCKISH = /\b(stock|stocks|shares|etf|xstock|equity)\b/i;

export async function resolveSubject(env: Env, subject: string, known: string[] = []): Promise<Resolved> {
  const q = subject.trim();
  if (!q) throw new HttpError(400, "no_subject", "Name a token or a stock, for example BONK or Tesla.");
  if (isMint(q)) return { kind: "token", mint: q, query: q };
  const pinned = PINNED[q.toLowerCase()];
  // A pinned crypto ticker wins unless the user clearly asked for a stock.
  if (pinned && !STOCKISH.test(q)) return { kind: "token", mint: pinned, query: q };
  const stock = await matchStock(env, q);
  // A CoinGecko RWA with a live Solana token beats a lookalike meme ticker ("tesla", "nvidia").
  if (stock) return { kind: "stock", mint: stock.tokens[0].mint, query: q, stock };
  const hit = await resolveCrypto(env, q.replace(STOCKISH, "").trim(), known);
  if (hit) return { kind: "token", mint: hit.mint, query: q, others: hit.others };
  throw new HttpError(404, "not_found", `I couldn't find a live Solana pool for ${q}.`);
}
