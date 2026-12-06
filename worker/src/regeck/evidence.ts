import type { Env } from "./env";
import { HttpError } from "./env";
import { cg, cgSoft, links } from "./cg";
import { parsePools, pickMainPool, volumeMultiple, type Pool } from "./pools";
import { fmtMult, fmtPct, fmtShare, fmtUsd, num } from "./util";

/** One checkable figure. Every number Regeck writes must come from one of these. */
export interface Fact {
  id: string;
  label: string;
  value: string;
  source: string; // short source name, shown next to the figure
  endpoint: string; // CoinGecko API path it came from
  url: string; // public page where a reader can check it
}

export interface Pack {
  mint: string;
  symbol: string;
  name: string;
  pool: string;
  dex: string | null;
  coinId: string | null;
  image: string | null;
  priceUsd: number;
  ch1h: number;
  ch6h: number;
  ch24h: number;
  liquidity: number;
  mcap: number | null;
  volMult: number;
  candles: [number, number][]; // [ms, close], oldest first
  trades: { n: number; minutes: number; buyShare: number | null; largestShare: number | null; largestUsd: number | null } | null;
  newPool: { dex: string | null; hours: number; liquidity: number } | null;
  holders: { count: number | null; top10: number | null; top1: number | null; excludedPools?: boolean } | null;
  fdv: number | null;
  vol24h: number;
  flags: { mintAuthority: boolean | null; freezeAuthority: boolean | null; gtScore: number | null; honeypot: string | null };
  category: { id: string; name: string; ch24h: number } | null;
  peers: { id: string; name: string; n: number; up: number; medianH1: number } | null;
  gainers: { list: "gainers" | "losers"; rank: number; ch1h: number } | null;
  insight: { title: string; description: string; postedAt: number } | null;
  news: { title: string; url: string; source: string; postedAt: number } | null;
  facts: Fact[];
  builtAt: number;
}

const median = (xs: number[]) => {
  const s = xs.slice().sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

/** Categories that say "where it lives", not "what it is". Skipped when matching a sector. */
const ECOSYSTEM = /ecosystem|index|portfolio|made in|launchpad|binance|coinbase|alleged|fan token|holdings/i;

const tidySymbol = (raw: string) => { const s = raw.replace(/^\$+/, "").trim() || raw; return (s.length <= 10 && /^[A-Za-z0-9]+$/.test(s) ? s.toUpperCase() : s).slice(0, 24); };

export async function topPool(env: Env, mint: string): Promise<{ pools: Pool[]; top: Pool; token: any | null }> {
  const [j, tok] = await Promise.all([
    cg<any>(env, `/onchain/networks/solana/tokens/${mint}/pools?include=base_token&page=1`, 120),
    cgSoft<any>(env, `/onchain/networks/solana/tokens/${mint}`, 120),
  ]);
  const pools = parsePools(j).filter((p) => p.mint === mint);
  if (!pools.length) throw new HttpError(404, "token_not_found", "I could not find a Solana pool for that token.");
  const dest = tok?.data?.attributes?.launchpad_details?.migrated_destination_pool_address;
  const listed = tok?.data?.relationships?.top_pools?.data?.[0]?.id;
  const top = pickMainPool(pools, dest || listed);
  if (!top) throw new HttpError(404, "token_not_found", "I could not find a Solana pool for that token.");
  return { pools, top, token: tok };
}

export async function buildPack(env: Env, mint: string): Promise<Pack> {
  const { pools, top, token: tok } = await topPool(env, mint);
  const p = top;
  const ta = tok?.data?.attributes ?? {};
  const now = Date.now();

  const [ohlcv, trades, info, holders, gainers, categories, news] = await Promise.all([
    cgSoft<any>(env, `/onchain/networks/solana/pools/${p.pool}/ohlcv/minute?aggregate=5&limit=72&currency=usd`, 240),
    cgSoft<any>(env, `/onchain/networks/solana/pools/${p.pool}/trades`, 180),
    cgSoft<any>(env, `/onchain/networks/solana/tokens/${mint}/info`, 3600),
    cgSoft<any>(env, `/onchain/networks/solana/tokens/${mint}/top_holders?holders=40`, 3600),
    cgSoft<any>(env, `/coins/top_gainers_losers?vs_currency=usd&duration=1h&top_coins=1000`, 300),
    cgSoft<any[]>(env, `/coins/categories`, 1800),
    cgSoft<any[]>(env, `/news?per_page=20&page=1`, 600),
  ]);

  const ia = info?.data?.attributes ?? {};
  const coinId: string | null = typeof ia.coingecko_coin_id === "string" ? ia.coingecko_coin_id : null;
  const gtCats: string[] = Array.isArray(ia.gt_category_ids) ? ia.gt_category_ids : [];
  const gtCatNames: string[] = Array.isArray(ia.categories) ? ia.categories : [];

  const [coin, insights, peerPools] = await Promise.all([
    coinId ? cgSoft<any>(env, `/coins/${coinId}?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=false`, 3600) : null,
    coinId ? cgSoft<any[]>(env, `/insights?coin_id=${coinId}&per_page=5`, 1800) : null,
    gtCats[0] ? cgSoft<any>(env, `/onchain/categories/${gtCats[0]}/pools?page=1&sort=h24_volume_usd_desc&include=base_token`, 900) : null,
  ]);

  // Price series, oldest first.
  const list: number[][] = ohlcv?.data?.attributes?.ohlcv_list ?? [];
  const candles = list
    .map((r) => [num(r[0]) * 1000, num(r[4])] as [number, number])
    .filter((r) => r[1] > 0)
    .sort((a, b) => a[0] - b[0]);

  // Trade flow over the last hour.
  let tr: Pack["trades"] = null;
  if (trades?.data?.length) {
    const cutoff = now - 3600_000;
    let buy = 0, total = 0, max = 0, n = 0, oldest = now;
    for (const t of trades.data) {
      const a = t?.attributes;
      const ts = Date.parse(a?.block_timestamp ?? "");
      if (!Number.isFinite(ts) || ts < cutoff || a?.is_anomalous) continue;
      const v = num(a.volume_in_usd);
      total += v;
      n++;
      if (ts < oldest) oldest = ts;
      // "kind" is relative to the pool's base token, so read the direction from the token that was received.
      const isBuy = a.to_token_address ? a.to_token_address === mint : a.kind === "buy";
      if (isBuy) buy += v;
      if (v > max) max = v;
    }
    if (n >= 5 && total > 0) tr = { n, minutes: Math.max(1, Math.round((now - oldest) / 60_000)), buyShare: buy / total, largestShare: max / total, largestUsd: max };
  }

  // A pool for this token opened in the last day.
  const fresh = pools.filter((x) => x.createdAt && now - x.createdAt < 24 * 3600_000 && x.liquidity >= 10_000).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0];
  const newPool = fresh ? { dex: fresh.dex, hours: Math.max(1, Math.round((now - (fresh.createdAt ?? now)) / 3600_000)), liquidity: fresh.liquidity } : null;

  // Holders. Skip bonding-curve, pool and burn accounts so concentration is about wallets.
  const dist = ia.holders?.distribution_percentage ?? null;
  const hl: any[] = holders?.data?.attributes?.holders ?? holders?.data ?? [];
  const holdClean = cleanHolders(Array.isArray(hl) ? hl : [], pools.map((x) => x.pool));
  const top10 = holdClean.top10 ?? (dist?.top_10 != null && !holdClean.excluded ? num(dist.top_10) : null);
  const hold = ia.holders || holdClean.used || holdClean.top10 != null
    ? { count: ia.holders?.count ?? null, top10, top1: holdClean.top1, excludedPools: holdClean.excluded > 0 }
    : null;

  // Sector: the CoinGecko category with market data that best matches this coin.
  let category: Pack["category"] = null;
  const coinCats: string[] = Array.isArray(coin?.categories) ? coin.categories : [];
  if (coinCats.length && Array.isArray(categories)) {
    const byName = new Map(categories.map((c: any) => [String(c.name), c]));
    const ranked = coinCats.filter((n) => !ECOSYSTEM.test(n)).map((n) => byName.get(n)).filter(Boolean) as any[];
    // Prefer Solana-specific sectors, then the smallest (most specific) one.
    ranked.sort((a, b) => Number(/solana/i.test(b.name)) - Number(/solana/i.test(a.name)) || num(a.market_cap) - num(b.market_cap));
    const c = ranked[0];
    if (c && Number.isFinite(Number(c.market_cap_change_24h))) category = { id: c.id, name: c.name, ch24h: num(c.market_cap_change_24h) };
  }

  // Peers in the same onchain category, last hour.
  let peers: Pack["peers"] = null;
  if (peerPools?.data?.length) {
    const ps = parsePools(peerPools).filter((x) => x.mint !== mint && x.liquidity >= 20_000);
    if (ps.length >= 4) peers = { id: gtCats[0], name: gtCatNames[0] ?? gtCats[0], n: ps.length, up: ps.filter((x) => x.ch1h > 0).length, medianH1: median(ps.map((x) => x.ch1h)) };
  }

  // CoinGecko top gainers and losers, 1h.
  let gl: Pack["gainers"] = null;
  if (coinId && gainers) {
    const gi = (gainers.top_gainers ?? []).findIndex((c: any) => c.id === coinId);
    const li = (gainers.top_losers ?? []).findIndex((c: any) => c.id === coinId);
    if (gi >= 0) gl = { list: "gainers", rank: gi + 1, ch1h: num(gainers.top_gainers[gi].usd_1h_change) };
    else if (li >= 0) gl = { list: "losers", rank: li + 1, ch1h: num(gainers.top_losers[li].usd_1h_change) };
  }

  // Coin Insight from the last three days.
  let insight: Pack["insight"] = null;
  if (Array.isArray(insights)) {
    const i = insights.map((x) => ({ ...x, t: Date.parse(x.posted_at) })).filter((x) => Number.isFinite(x.t) && now - x.t < 3 * 86400_000).sort((a, b) => b.t - a.t)[0];
    if (i) insight = { title: String(i.title).slice(0, 160), description: String(i.description ?? "").slice(0, 400), postedAt: i.t };
  }

  // News that names this coin, last two days.
  let nw: Pack["news"] = null;
  if (coinId && Array.isArray(news)) {
    const n = news.find((x: any) => Array.isArray(x.related_coin_ids) && x.related_coin_ids.includes(coinId) && now - Date.parse(x.posted_at) < 2 * 86400_000 && /^https:\/\//.test(x.url));
    if (n) nw = { title: String(n.title).slice(0, 180), url: n.url, source: String(n.source_name ?? n.author ?? "News").slice(0, 60), postedAt: Date.parse(n.posted_at) };
  }

  const pack: Pack = {
    mint,
    symbol: tidySymbol(String(ia.symbol ?? p.symbol)),
    name: String(ia.name ?? p.name).slice(0, 60),
    pool: p.pool,
    dex: p.dex,
    coinId,
    image: typeof ia.image_url === "string" && ia.image_url.startsWith("https://") ? ia.image_url : null,
    priceUsd: num(ta.price_usd) || p.priceUsd,
    ch1h: p.ch1h,
    ch6h: p.ch6h,
    ch24h: p.ch24h,
    liquidity: p.liquidity,
    mcap: ta.market_cap_usd != null ? num(ta.market_cap_usd) : p.mcap,
    fdv: ta.fdv_usd != null ? num(ta.fdv_usd) : p.fdv,
    vol24h: num(ta.volume_usd?.h24) || p.vol24h,
    volMult: volumeMultiple(p),
    candles,
    trades: tr,
    newPool,
    holders: hold,
    flags: {
      mintAuthority: ia.mint_authority === "yes" ? true : ia.mint_authority === "no" ? false : null,
      freezeAuthority: ia.freeze_authority === "yes" ? true : ia.freeze_authority === "no" ? false : null,
      gtScore: ia.gt_score != null ? num(ia.gt_score) : null,
      honeypot: typeof ia.is_honeypot === "string" ? ia.is_honeypot : ia.is_honeypot === true ? "yes" : ia.is_honeypot === false ? "no" : null,
    },
    category,
    peers,
    gainers: gl,
    insight,
    news: nw,
    facts: [],
    builtAt: now,
  };
  pack.facts = factsFor(pack);
  return pack;
}

export function factsFor(k: Pack): Fact[] {
  const f: Fact[] = [];
  const add = (label: string, value: string, source: string, endpoint: string, url: string) => f.push({ id: `F${f.length + 1}`, label, value, source, endpoint, url });
  const poolEp = `/onchain/networks/solana/tokens/{mint}/pools`;
  add("Price", fmtUsd(k.priceUsd), "Top pool", poolEp, links.pool(k.pool));
  add("1h change", fmtPct(k.ch1h), "Top pool", poolEp, links.pool(k.pool));
  add("24h change", fmtPct(k.ch24h), "Top pool", poolEp, links.pool(k.pool));
  add("Top pool liquidity", fmtUsd(k.liquidity), "Top pool", poolEp, links.pool(k.pool));
  if (k.mcap) add("Market cap", fmtUsd(k.mcap), "Token", "/onchain/networks/solana/tokens/{mint}", links.token(k.mint));
  else if (k.fdv) add("FDV", fmtUsd(k.fdv), "Token", "/onchain/networks/solana/tokens/{mint}", links.token(k.mint));
  if (k.vol24h > 0) add("24h volume", fmtUsd(k.vol24h), "Top pool", poolEp, links.pool(k.pool));
  if (k.volMult > 0) add("Volume vs prior hours", fmtMult(k.volMult), "Top pool", poolEp, links.pool(k.pool));
  const tEp = `/onchain/networks/solana/pools/{pool}/trades`;
  const win = k.trades && k.trades.minutes < 55 ? `last ${k.trades.minutes} min` : "1h";
  if (k.trades?.buyShare != null) add(`Buy share of volume, ${win}`, fmtShare(k.trades.buyShare), "Recent trades", tEp, links.pool(k.pool));
  if (k.trades?.largestShare != null) add(`Largest trade share, ${win}`, fmtShare(k.trades.largestShare), "Recent trades", tEp, links.pool(k.pool));
  if (k.trades?.largestUsd != null) add("Largest trade", fmtUsd(k.trades.largestUsd), "Recent trades", tEp, links.pool(k.pool));
  if (k.newPool) {
    add("New pool age", `${k.newPool.hours} h`, "Token pools", poolEp, links.token(k.mint));
    add("New pool liquidity", fmtUsd(k.newPool.liquidity), "Token pools", poolEp, links.token(k.mint));
  }
  if (k.category) add(`${k.category.name} category, 24h`, fmtPct(k.category.ch24h), "CoinGecko categories", "/coins/categories", links.category(k.category.id));
  if (k.peers) {
    add(`${k.peers.name} pools up, 1h`, `${k.peers.up} of ${k.peers.n}`, "Onchain category", "/onchain/categories/{id}/pools", links.gtCategory(k.peers.id));
    add(`${k.peers.name} median, 1h`, fmtPct(k.peers.medianH1), "Onchain category", "/onchain/categories/{id}/pools", links.gtCategory(k.peers.id));
  }
  if (k.gainers) add(`Rank on CoinGecko top ${k.gainers.list}, 1h`, `#${k.gainers.rank}`, "Top gainers and losers", "/coins/top_gainers_losers", links.gainers());
  if (k.holders?.top10 != null) add(k.holders.excludedPools ? "Top 10 holders, excluding pools" : "Top 10 holders", `${k.holders.top10.toFixed(1)}%`, "Top holders", "/onchain/networks/solana/tokens/{mint}/top_holders", links.token(k.mint));
  if (k.holders?.count != null) add("Holders", k.holders.count.toLocaleString("en-US"), "Token info", "/onchain/networks/solana/tokens/{mint}/info", links.token(k.mint));
  if (k.flags.mintAuthority != null) add("Mint authority", k.flags.mintAuthority ? "live" : "revoked", "Token info", "/onchain/networks/solana/tokens/{mint}/info", links.token(k.mint));
  if (k.flags.freezeAuthority != null) add("Freeze authority", k.flags.freezeAuthority ? "live" : "revoked", "Token info", "/onchain/networks/solana/tokens/{mint}/info", links.token(k.mint));
  if (k.flags.gtScore != null) add("GT score", k.flags.gtScore.toFixed(0), "Token info", "/onchain/networks/solana/tokens/{mint}/info", links.token(k.mint));
  if (k.insight) add("Coin Insight", k.insight.title, "CoinGecko Coin Insights", "/insights", k.coinId ? links.coin(k.coinId) : links.token(k.mint));
  if (k.news) add("News", k.news.title, k.news.source, "/news", k.news.url);
  return f;
}

const BURN = new Set(["1nc1nerator11111111111111111111111111111111", "11111111111111111111111111111111"]);
const SKIP_LABEL = /bonding.?curve|liquidity pool|pool vault|\bamm\b|\bburn\b|dead address|locker/i;

export function cleanHolders(raw: any[], poolAddrs: string[]): { top10: number | null; top1: number | null; excluded: number; used: number } {
  const pools = new Set(poolAddrs.map((a) => a.toLowerCase()));
  const kept: any[] = [];
  let excluded = 0;
  for (const h of raw) {
    const addr = String(h?.address ?? h?.attributes?.address ?? "").trim();
    const label = String(h?.label ?? h?.attributes?.label ?? "");
    if ((addr && (BURN.has(addr) || pools.has(addr.toLowerCase()))) || (label && SKIP_LABEL.test(label))) {
      excluded++;
      continue;
    }
    kept.push(h);
  }
  const top = kept.slice(0, 10);
  const pct = (h: any) => num(h?.percentage ?? h?.attributes?.percentage);
  const top10 = top.length ? top.reduce((s, h) => s + pct(h), 0) : null;
  return { top10, top1: top.length ? pct(top[0]) : null, excluded, used: kept.length };
}
