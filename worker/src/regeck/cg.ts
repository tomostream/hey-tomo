import type { Env } from "./env";
import { HttpError } from "./env";
import { cacheGet, cacheSet } from "./cache";

/**
 * CoinGecko Pro API client. Every call goes through the shared response cache.
 * The key comes from the COINGECKO_API_KEY Worker secret and is only ever sent as a request header.
 */
const BASE = "https://pro-api.coingecko.com/api/v3";


export async function cg<T = any>(env: Env, path: string, ttlSec: number): Promise<T> {
  const key = "cg:" + path;
  const hit = await cacheGet<T>(env, key);
  if (hit) return hit;
  if (!env.COINGECKO_API_KEY) throw new HttpError(503, "no_key", "The data source is not configured.");
  let res: Response;
  try {
    res = await fetch(BASE + path, { headers: { accept: "application/json", "x-cg-pro-api-key": env.COINGECKO_API_KEY } });
  } catch {
    const stale = await cacheGet<T>(env, key, true);
    if (stale) return stale;
    throw new HttpError(502, "upstream_unreachable");
  }
  if (res.status === 404) throw new HttpError(404, "not_found");
  if (res.status === 429 || res.status >= 500) {
    const stale = await cacheGet<T>(env, key, true);
    if (stale) return stale;
    throw new HttpError(503, "upstream_busy", "The market data provider is busy. Try again in a minute.");
  }
  if (!res.ok) throw new HttpError(502, "upstream_error", `status ${res.status}`);
  const json = (await res.json()) as T;
  await cacheSet(env, key, json, ttlSec);
  return json;
}

/** Same as cg() but resolves to null instead of throwing, for optional evidence. */
export async function cgSoft<T = any>(env: Env, path: string, ttlSec: number): Promise<T | null> {
  try {
    return await cg<T>(env, path, ttlSec);
  } catch (e) {
    return null;
  }
}

/** Public pages a reader can open to check a figure. */
export const links = {
  pool: (pool: string) => `https://www.geckoterminal.com/solana/pools/${pool}`,
  token: (mint: string) => `https://www.geckoterminal.com/solana/tokens/${mint}`,
  coin: (id: string) => `https://www.coingecko.com/en/coins/${id}`,
  category: (id: string) => `https://www.coingecko.com/en/categories/${id}`,
  gtCategory: (id: string) => `https://www.geckoterminal.com/category/${id}`,
  gainers: () => "https://www.coingecko.com/en/crypto-gainers-losers",
  trending: () => "https://www.geckoterminal.com/solana/pools",
};
