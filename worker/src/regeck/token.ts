import type { Env } from "./env";
import { HttpError } from "./env";
import { cgSoft, links } from "./cg";
import { topPool } from "./evidence";
import { tidyDex } from "./pools";
import { isMint, num } from "./util";

export interface TokenLink { label: string; url: string }

/** Live header for a note page: identity, socials, and the chosen live pool. */
export interface TokenCard {
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  solscan: string;
  links: TokenLink[];
  priceUsd: number | null;
  mcap: number | null;
  fdv: number | null;
  liquidity: number | null;
  vol24h: number | null;
  pool: string | null;
  dex: string | null;
  poolUrl: string | null;
  poolCreatedAt: number | null;
  tokenCreatedAt: number | null;
}

const https = (u: unknown): string | null =>
  typeof u === "string" && /^https:\/\//i.test(u.trim()) && u.trim().length < 300 ? u.trim() : null;

function handle(kind: "x" | "tg", raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const h = raw.trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?(x\.com|twitter\.com|t\.me)\//i, "").split(/[/?#]/)[0];
  if (!/^[A-Za-z0-9_]{1,32}$/.test(h)) return null;
  return kind === "x" ? `https://x.com/${h}` : `https://t.me/${h}`;
}

export async function tokenCard(env: Env, mint: string): Promise<TokenCard> {
  if (!isMint(mint)) throw new HttpError(400, "bad_mint");
  const [{ pools, top, token: tok }, info] = await Promise.all([
    topPool(env, mint),
    cgSoft<any>(env, `/onchain/networks/solana/tokens/${mint}/info`, 3600),
  ]);
  const ia = info?.data?.attributes ?? {};
  const ta = tok?.data?.attributes ?? {};
  const linksOut: TokenLink[] = [];
  const site = Array.isArray(ia.websites) ? ia.websites.map(https).find(Boolean) : https(ia.websites);
  if (site) linksOut.push({ label: "Website", url: site });
  const x = handle("x", ia.twitter_handle);
  if (x) linksOut.push({ label: "X", url: x });
  const tg = handle("tg", ia.telegram_handle);
  if (tg) linksOut.push({ label: "Telegram", url: tg });
  const disc = https(ia.discord_url);
  if (disc) linksOut.push({ label: "Discord", url: disc });

  const img = https(ia.image_url) ?? https(ta.image_url);
  const created = pools.map((p) => p.createdAt).filter((t): t is number => t != null);
  const tokenCreatedAt = created.length ? Math.min(...created) : null;
  const price = num(ta.price_usd) || top.priceUsd;
  const mcap = ta.market_cap_usd != null ? num(ta.market_cap_usd) : top.mcap;
  const fdv = ta.fdv_usd != null ? num(ta.fdv_usd) : top.fdv;
  const vol = num(ta.volume_usd?.h24) || top.vol24h;
  return {
    mint,
    symbol: String(ia.symbol ?? top.symbol).replace(/^\$+/, "").slice(0, 24),
    name: String(ia.name ?? top.name).slice(0, 60),
    image: img,
    solscan: `https://solscan.io/token/${mint}`,
    links: linksOut,
    priceUsd: price > 0 ? price : null,
    mcap: mcap && mcap > 0 ? mcap : null,
    fdv: fdv && fdv > 0 ? fdv : null,
    liquidity: top.liquidity > 0 ? top.liquidity : null,
    vol24h: vol > 0 ? vol : null,
    pool: top.pool,
    dex: tidyDex(top.dex),
    poolUrl: links.pool(top.pool),
    poolCreatedAt: top.createdAt,
    tokenCreatedAt,
  };
}
