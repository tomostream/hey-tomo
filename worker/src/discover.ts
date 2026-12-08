import type { Env } from "./regeck/env";
import { HttpError } from "./regeck/env";
import { cg, cgSoft } from "./regeck/cg";
import { cacheGet, cacheSet } from "./regeck/cache";
import { parsePool, SKIP, tidyDex, type Pool } from "./regeck/pools";
import { issuerOf } from "./stocks";
import { num } from "./regeck/util";

/** One coin row in a browse list. Every number comes straight from CoinGecko. */
export interface Row {
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  priceUsd: number | null;
  ch1h: number | null;
  ch24h: number | null;
  vol24h: number | null;
  liquidity: number | null;
  mcap: number | null;
  dex: string | null;
  createdAt: number | null;
  issuer?: string | null;
}

export const TABS = ["trending", "gainers", "losers", "new", "stocks", "meme", "ai", "defi"] as const;
export type Tab = (typeof TABS)[number];

const ASCII = /^[\x20-\x7E]+$/;

function poolRow(p: Pool, inc: any[], hourly = true): Row {
  const tok = inc.find((i) => i?.id === `solana_${p.mint}`)?.attributes ?? {};
  const img = typeof tok.image_url === "string" && !tok.image_url.includes("missing") ? tok.image_url : null;
  return {
    mint: p.mint,
    symbol: p.symbol,
    name: p.name,
    image: img,
    priceUsd: p.priceUsd || null,
    // A pool with no trades this hour reports 0%. Show that as no data instead of a fake flat line.
    ch1h: !hourly || p.vol1h > 0 ? p.ch1h : null,
    ch24h: p.vol24h > 0 ? p.ch24h : null,
    vol24h: p.vol24h,
    liquidity: p.liquidity,
    mcap: p.mcap ?? p.fdv,
    dex: tidyDex(p.dex),
    createdAt: p.createdAt,
    issuer: typeof tok.coingecko_coin_id === "string" ? issuerOf(tok.coingecko_coin_id) : null,
  };
}

/** Pools to rows: Solana only, one row per mint (the busiest pool), no majors, no lookalike symbols. */
function poolRows(json: any, minLiq: number): Row[] {
  const inc: any[] = json?.included ?? [];
  const seen = new Set<string>();
  const out: Row[] = [];
  // Category lists carry h24_volume_usd and no hourly volume, so hourly change is taken as given there.
  const hourly = !(json?.data ?? []).some((d: any) => d?.attributes && !d.attributes.volume_usd && d.attributes.h24_volume_usd != null);
  const pools = ((json?.data ?? []) as any[])
    .filter((d) => (d?.relationships?.network?.data?.id ?? "solana") === "solana")
    .map((d) => (d?.attributes && !d.attributes.volume_usd && d.attributes.h24_volume_usd != null ? { ...d, attributes: { ...d.attributes, volume_usd: { h24: d.attributes.h24_volume_usd } } } : d))
    .map((d) => parsePool(d, inc))
    .filter((p): p is Pool => !!p);
  for (const p of pools) {
    if (seen.has(p.mint) || SKIP.has(p.mint)) continue;
    if (!ASCII.test(p.symbol) || p.liquidity < minLiq || p.priceUsd <= 0) continue;
    seen.add(p.mint);
    out.push(poolRow(p, inc, hourly));
  }
  return out;
}

/** CoinGecko coin id to Solana mint, built once a day from the coin list. */
async function solanaMints(env: Env): Promise<Record<string, string>> {
  const hit = await cacheGet<Record<string, string>>(env, "solmap:v2");
  if (hit) return hit;
  const list = await cg<any[]>(env, "/coins/list?include_platform=true", 86400);
  const map: Record<string, string> = {};
  for (const c of list ?? []) {
    // Native Solana coins only: CoinGecko lists the home chain first, so bridged copies (LINK, AAVE) drop out.
    const first = Object.keys(c?.platforms ?? {})[0];
    const m = c?.platforms?.solana;
    if (first === "solana" && typeof m === "string" && m.length >= 32) map[c.id] = m;
  }
  await cacheSet(env, "solmap:v2", map, 86400);
  return map;
}

async function markets(env: Env, category: string, pages = 1): Promise<any[]> {
  const out: any[] = [];
  for (let page = 1; page <= pages; page++) {
    const j = await cg<any[]>(env, `/coins/markets?vs_currency=usd&category=${category}&order=volume_desc&per_page=250&page=${page}&price_change_percentage=1h,24h`, 300);
    out.push(...(j ?? []));
    if ((j ?? []).length < 250) break;
  }
  return out;
}

function coinRow(c: any, mint: string): Row {
  return {
    mint,
    symbol: String(c.symbol ?? "").toUpperCase(),
    name: String(c.name ?? ""),
    image: c.image ?? null,
    priceUsd: typeof c.current_price === "number" ? c.current_price : null,
    ch1h: typeof c.price_change_percentage_1h_in_currency === "number" ? c.price_change_percentage_1h_in_currency : null,
    ch24h: typeof c.price_change_percentage_24h === "number" ? c.price_change_percentage_24h : null,
    vol24h: typeof c.total_volume === "number" ? c.total_volume : null,
    liquidity: null,
    mcap: typeof c.market_cap === "number" && c.market_cap > 0 ? c.market_cap : null,
    dex: null,
    createdAt: null,
  };
}

const STABLE = /usd|eur|stable|dai\b|wrapped|staked|bridged/i;

export async function discover(env: Env, tab: string): Promise<Row[]> {
  const key = `disc:v3:${tab}`;
  const hit = await cacheGet<Row[]>(env, key);
  if (hit) return hit;
  let rows: Row[];
  switch (tab as Tab) {
    case "trending": {
      const j = await cg<any>(env, "/onchain/networks/solana/trending_pools?include=base_token&page=1", 120);
      rows = poolRows(j, 20_000);
      break;
    }
    case "new": {
      const j = await cg<any>(env, "/onchain/pools/megafilter?networks=solana&pool_created_hour_max=72&sort=h24_volume_usd_desc&reserve_in_usd_min=25000&h24_volume_usd_min=100000&include=base_token&page=1", 180);
      rows = poolRows(j, 25_000).filter((r) => !r.createdAt || Date.now() - r.createdAt < 4 * 86400_000);
      break;
    }
    case "stocks": {
      const [a, b] = await Promise.all([
        cg<any>(env, "/onchain/categories/tokenized-stocks/pools?sort=h24_volume_usd_desc&include=base_token&page=1", 300),
        cgSoft<any>(env, "/onchain/categories/tokenized-stocks/pools?sort=h24_volume_usd_desc&include=base_token&page=2", 300),
      ]);
      const merged = { data: [...(a?.data ?? []), ...(b?.data ?? [])], included: [...(a?.included ?? []), ...(b?.included ?? [])] };
      rows = poolRows(merged, 5_000).sort((x, y) => (y.vol24h ?? 0) - (x.vol24h ?? 0));
      break;
    }
    case "gainers":
    case "losers": {
      const [map, list] = await Promise.all([solanaMints(env), markets(env, "solana-ecosystem", 2)]);
      const liquid = list.filter((c) => map[c.id] && num(c.total_volume) >= 500_000 && typeof c.price_change_percentage_24h === "number" && !STABLE.test(`${c.id} ${c.name}`));
      liquid.sort((x, y) => (tab === "gainers" ? y.price_change_percentage_24h - x.price_change_percentage_24h : x.price_change_percentage_24h - y.price_change_percentage_24h));
      rows = liquid
        .filter((c) => (tab === "gainers" ? c.price_change_percentage_24h > 0 : c.price_change_percentage_24h < 0))
        .slice(0, 25)
        .map((c) => coinRow(c, map[c.id]));
      break;
    }
    case "meme": {
      const [map, list] = await Promise.all([solanaMints(env), markets(env, "solana-meme-coins")]);
      rows = list.filter((c) => map[c.id]).slice(0, 30).map((c) => coinRow(c, map[c.id]));
      break;
    }
    case "ai":
    case "defi": {
      const [map, list] = await Promise.all([solanaMints(env), markets(env, tab === "ai" ? "ai-agents" : "decentralized-finance-defi", 2)]);
      rows = list.filter((c) => map[c.id] && num(c.total_volume) >= 50_000 && !STABLE.test(`${c.id} ${c.name}`)).slice(0, 30).map((c) => coinRow(c, map[c.id]));
      break;
    }
    default:
      throw new HttpError(400, "bad_tab", `Pick one of ${TABS.join(", ")}.`);
  }
  rows = rows.filter((r) => !SKIP.has(r.mint)).slice(0, 30);
  await cacheSet(env, key, rows, tab === "trending" ? 90 : 240);
  return rows;
}
