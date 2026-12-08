import type { Env } from "./regeck/env";
import { cgSoft } from "./regeck/cg";
import { parsePool, tidyDex } from "./regeck/pools";
import { isMint, num } from "./regeck/util";

/** Market data for tokens a wallet holds. The phone reads balances on chain and only sends mints here. */
export interface Holding {
  mint: string;
  symbol: string | null;
  name: string | null;
  image: string | null;
  decimals: number | null;
  priceUsd: number | null;
  ch1h: number | null;
  ch24h: number | null;
  liquidity: number | null;
  dex: string | null;
  listed: boolean;
  spam: boolean;
  spamReason: string | null;
}

/** Phrases airdrop spam uses to lure people to a drainer site. */
const LURE = /(https?:|www\.|\.com|\.io|\.xyz|\.app|\.net|t\.me|claim|visit|reward|airdrop|voucher|bonus|gift|free\s|\$\d|✅|🎁)/i;

export async function holdings(env: Env, mintsIn: string[]): Promise<Holding[]> {
  const mints = [...new Set(mintsIn.filter(isMint))].slice(0, 90);
  const chunks: string[][] = [];
  for (let i = 0; i < mints.length; i += 30) chunks.push(mints.slice(i, i + 30));
  const found = new Map<string, Holding>();
  await Promise.all(
    chunks.map(async (c) => {
      const j = await cgSoft<any>(env, `/onchain/networks/solana/tokens/multi/${c.join(",")}?include=top_pools`, 120);
      const inc: any[] = j?.included ?? [];
      for (const d of (j?.data ?? []) as any[]) {
        const a = d?.attributes ?? {};
        const mint = String(a.address ?? String(d.id).replace(/^solana_/, ""));
        const poolIds: string[] = (d?.relationships?.top_pools?.data ?? []).map((x: any) => x.id);
        const pools = poolIds.map((id) => inc.find((i) => i.id === id)).filter(Boolean).map((p) => parsePool(p, [])).filter((p) => p?.mint === mint);
        const top = pools.filter((p): p is NonNullable<typeof p> => !!p).sort((x, y) => y.vol24h - x.vol24h || y.liquidity - x.liquidity)[0] ?? null;
        const liq = num(a.total_reserve_in_usd);
        const symbol = a.symbol ? String(a.symbol).slice(0, 24) : null;
        const name = a.name ? String(a.name).slice(0, 60) : null;
        const lure = LURE.test(`${symbol ?? ""} ${name ?? ""}`);
        const listed = typeof a.coingecko_coin_id === "string";
        const dead = !listed && liq < 1000 && (top?.vol24h ?? 0) < 100;
        found.set(mint, {
          mint,
          symbol,
          name,
          image: typeof a.image_url === "string" && !a.image_url.includes("missing") ? a.image_url : null,
          decimals: typeof a.decimals === "number" ? a.decimals : null,
          priceUsd: a.price_usd != null ? num(a.price_usd) : null,
          ch1h: top && top.vol1h > 0 ? top.ch1h : null,
          ch24h: top && top.vol24h > 0 ? top.ch24h : null,
          liquidity: liq,
          dex: tidyDex(top?.dex ?? null),
          listed,
          spam: lure || dead,
          spamReason: lure ? "Its name pushes a link or a claim, a common airdrop scam." : dead ? "No real market: almost no liquidity and no trades today." : null,
        });
      }
    }),
  );
  return mints.map(
    (m) =>
      found.get(m) ?? {
        mint: m, symbol: null, name: null, image: null, decimals: null, priceUsd: null, ch1h: null, ch24h: null, liquidity: null, dex: null, listed: false,
        spam: true, spamReason: "CoinGecko has no market for this token.",
      },
  );
}
