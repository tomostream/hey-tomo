import type { Env } from "./env";

/**
 * Response cache on the Workers Cache API (free, per data center).
 * Each value is written twice: a fresh copy that expires after ttl, and a stale copy kept for 6 hours
 * so a busy or unreachable upstream can still be answered with the last good data.
 */
const url = (key: string, stale: boolean) => `https://cache.hey-tomo.internal/${stale ? "s" : "f"}/${encodeURIComponent(key)}`;

export async function cacheGet<T = unknown>(_env: Env, key: string, allowStale = false): Promise<T | null> {
  const c = caches.default;
  const hit = (await c.match(url(key, false))) ?? (allowStale ? await c.match(url(key, true)) : undefined);
  if (!hit) return null;
  try {
    return (await hit.json()) as T;
  } catch {
    return null;
  }
}

export async function cacheSet(_env: Env, key: string, value: unknown, ttlSec: number): Promise<void> {
  const body = JSON.stringify(value);
  const c = caches.default;
  await Promise.all([
    c.put(url(key, false), new Response(body, { headers: { "content-type": "application/json", "cache-control": `max-age=${Math.max(10, ttlSec)}` } })),
    c.put(url(key, true), new Response(body, { headers: { "content-type": "application/json", "cache-control": "max-age=21600" } })),
  ]);
}
