import type { Env } from "./regeck/env";
import { cg, cgSoft } from "./regeck/cg";
import { topPool } from "./regeck/evidence";
import { tidyDex, type Pool } from "./regeck/pools";

/** CoinGecko RWA list entry. */
export interface Rwa { id: string; symbol: string; name: string; asset_type: string }

/** One Solana token that tracks a real-world asset, with the live pool the Regeck picker chose. */
export interface StockToken {
  coinId: string;
  mint: string;
  symbol: string;
  name: string;
  issuer: string | null;
  pool: string;
  dex: string | null;
  liquidity: number;
  vol24h: number;
  priceUsd: number;
}

export interface StockMatch { rwa: Rwa; tokens: StockToken[] }

const ISSUERS: [RegExp, string][] = [
  [/xstock/i, "xStocks"],
  [/ondo/i, "Ondo"],
  [/backpack/i, "Backpack"],
  [/securitize/i, "Securitize"],
  [/dinari/i, "Dinari"],
  [/remora|rstock/i, "Remora"],
  [/prestock/i, "PreStocks"],
];
export const issuerOf = (coinId: string): string | null => ISSUERS.find(([re]) => re.test(coinId))?.[1] ?? null;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9&]/g, "");

/** Spoken or typed names that differ from CoinGecko's RWA names. */
const ALIAS: Record<string, string> = {
  google: "googl", alphabet: "googl", facebook: "meta", sp500: "spy", "s&p500": "spy", "s&p": "spy", snp500: "spy",
  nasdaq: "qqq", nasdaq100: "qqq", microstrategy: "mstr", strategy: "mstr", berkshire: "brk.b", gold: "xau", silver: "xag",
};

export async function rwaList(env: Env): Promise<Rwa[]> {
  return (await cg<Rwa[]>(env, "/rwas/list", 86400)) ?? [];
}

/** Match a phrase like "tesla", "TSLA", "TSLAx" or "nvidia stock" to CoinGecko RWAs. Best match first. */
export async function findRwas(env: Env, phrase: string): Promise<Rwa[]> {
  const raw = phrase.toLowerCase().replace(/\b(stock|stocks|shares|share|token|xstock|etf|price|the|inc|corp)\b/g, " ").trim();
  if (!raw) return [];
  let q = norm(raw);
  q = ALIAS[q] ?? q;
  const list = await rwaList(env);
  const sym = (r: Rwa) => norm(r.symbol);
  const exactSym = list.filter((r) => sym(r) === q || sym(r) + "x" === q);
  const exactName = list.filter((r) => norm(r.name) === q);
  const prefix = q.length >= 4 ? list.filter((r) => norm(r.name).startsWith(q)) : [];
  const seen = new Set<string>();
  return [...exactSym, ...exactName, ...prefix].filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true))).slice(0, 4);
}

/** Solana tokens for an RWA, each with its live pool. Tokens with no trading pool are dropped. */
export async function solanaTokensFor(env: Env, rwaId: string): Promise<StockToken[]> {
  const d = await cgSoft<any>(env, `/rwas/${encodeURIComponent(rwaId)}?tokens=true`, 3600);
  const toks: any[] = Array.isArray(d?.tokens) ? d.tokens : [];
  const sol = toks.filter((t) => typeof t?.platforms?.solana === "string" && t.platforms.solana.length >= 32).slice(0, 6);
  const out = await Promise.all(
    sol.map(async (t): Promise<StockToken | null> => {
      try {
        const { top } = await topPool(env, t.platforms.solana);
        if (!top || top.vol24h <= 0 || top.liquidity < 5000) return null;
        return toToken(t.id, t.platforms.solana, top, t.symbol, t.name);
      } catch {
        return null;
      }
    }),
  );
  return out.filter((x): x is StockToken => !!x).sort((a, b) => b.vol24h - a.vol24h || b.liquidity - a.liquidity);
}

function toToken(coinId: string, mint: string, p: Pool, symbol?: string, name?: string): StockToken {
  return {
    coinId, mint,
    symbol: String(symbol ?? p.symbol).toUpperCase().replace(/X$/, "x"),
    name: String(name ?? p.name),
    issuer: issuerOf(coinId),
    pool: p.pool, dex: tidyDex(p.dex), liquidity: p.liquidity, vol24h: p.vol24h, priceUsd: p.priceUsd,
  };
}

export async function matchStock(env: Env, phrase: string): Promise<StockMatch | null> {
  for (const rwa of await findRwas(env, phrase)) {
    const tokens = await solanaTokensFor(env, rwa.id);
    if (tokens.length) return { rwa, tokens };
  }
  return null;
}

/** Find which RWA a Solana mint belongs to, from its CoinGecko coin categories and name. */
export async function rwaForCoin(env: Env, coinId: string | null): Promise<Rwa | null> {
  if (!coinId) return null;
  const coin = await cgSoft<any>(env, `/coins/${coinId}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`, 86400);
  const cats: string[] = Array.isArray(coin?.categories) ? coin.categories : [];
  if (!cats.some((c) => /tokenized stock|tokenized etf|tokenized asset|real world asset/i.test(c))) return null;
  const base = String(coin?.name ?? "").replace(/\b(xstock|ondo tokenized stock|tokenized stock|backpack securities|securitize tokenized stock|wrapped)\b/gi, "").trim();
  const hits = await findRwas(env, base);
  return hits[0] ?? null;
}

/** Aggregated tokenized-market data for an RWA (not the stock's own exchange price). */
export async function rwaMarket(env: Env, rwaId: string): Promise<{ price: number | null; ch24h: number | null; assetType: string | null; name: string; image: string | null } | null> {
  const d = await cgSoft<any>(env, `/rwas/${encodeURIComponent(rwaId)}?tokenized_market_data=true`, 120);
  if (!d) return null;
  const m = d.tokenized_market_data ?? {};
  return {
    price: typeof m.current_price === "number" ? m.current_price : null,
    ch24h: typeof m.price_change_percentage_24h === "number" ? m.price_change_percentage_24h : null,
    assetType: d.asset_type ?? null,
    name: d.name ?? rwaId,
    image: d.image?.small ?? null,
  };
}

/** Commodity spot from CoinGecko exchange rates (gold XAU, silver XAG), in USD per troy ounce. */
export async function commoditySpot(env: Env, symbol: string): Promise<number | null> {
  const code = symbol.toLowerCase();
  if (code !== "xau" && code !== "xag") return null;
  const r = await cgSoft<any>(env, "/exchange_rates", 600);
  const usd = r?.rates?.usd?.value, c = r?.rates?.[code]?.value;
  return usd && c ? usd / c : null;
}

// ---- US market session ------------------------------------------------------------------

const HOLIDAYS = new Set([
  "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
  "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
]);

/** Whether the NYSE regular session is open right now. No clock time is ever shown to the user. */
export function usMarketOpen(t = new Date()): boolean {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(t).map((p) => [p.type, p.value]),
  );
  if (parts.weekday === "Sat" || parts.weekday === "Sun") return false;
  if (HOLIDAYS.has(`${parts.year}-${parts.month}-${parts.day}`)) return false;
  const mins = Number(parts.hour) * 60 + Number(parts.minute);
  return mins >= 570 && mins < 960;
}
