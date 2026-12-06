export const API = 'https://hey-tomo-api.gooddevweb3.workers.dev'

export type Candle = [number, number]
export type Link = { label: string; url: string }
export type StockInfo = {
  rwaId: string
  name: string
  symbol: string
  assetType: string
  issuer: string | null
  tokenizedAvgUsd: number | null
  spreadVsTokenizedPct: number | null
  spotUsd: number | null
  premiumVsSpotPct: number | null
  alternatives: { mint: string; symbol: string; issuer: string | null; liquidity: number }[]
  eligibility: string | null
}
export type Card = {
  mint: string
  symbol: string
  name: string
  image: string | null
  solscan: string
  links: Link[]
  priceUsd: number | null
  mcap: number | null
  fdv: number | null
  liquidity: number
  vol24h: number
  pool: string
  dex: string
  poolUrl: string
  poolCreatedAt: number | null
  tokenCreatedAt: number | null
  ch1h: number
  ch24h: number
  holders: { count: number | null; top10: number | null; top1: number | null; excludedPools: boolean } | null
  flags: { mintAuthority: boolean | null; freezeAuthority: boolean | null; gtScore: number | null; honeypot: string } | null
  candles: Candle[]
  stock: StockInfo | null
}
export type Quote = {
  outDecimals: number | null
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string
  otherAmountThreshold: string
  slippageBps: number
  priceImpactPct: number
  route: string[]
  swapUsdValue: number | null
  error?: string
}
export type Intent =
  | { kind: 'why' | 'price' | 'watch'; subject: string }
  | { kind: 'buy'; subject: string; amount: number; unit: 'sol' | 'usdc' }
  | { kind: 'movers' }
  | { kind: 'unknown'; text: string }
export type Candidate = { mint: string; symbol: string; name: string; issuer: string | null; liquidity: number; vol24h: number; dex: string }
export type Answer = {
  intent: Intent
  resolved?: { kind: 'token' | 'stock'; mint: string; candidates: Candidate[]; rwa: { id: string; name: string; symbol: string } | null }
  needsPick?: boolean
  text: string
  spoken: string
  /** Bundled Tomo line played before the spoken sentence, and an optional one after it. */
  lead?: string | null
  tail?: string | null
  causes?: { text: string }[]
  card: Card | null
  quote: Quote | null
  movers?: { mint: string; symbol: string; ch1h: number; priceUsd: number }[]
}
export type PriceRow = { mint: string; symbol?: string; name?: string; image?: string | null; priceUsd?: number; ch1h?: number; ch24h?: number; liquidity?: number; pool?: string; dex?: string; error?: string }
export type Alert = { mint: string; symbol: string; ch1h: number; priceUsd: number; pool: string; text: string }

async function j<T>(path: string, init?: RequestInit, timeoutMs = 20000): Promise<T> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const r = await fetch(API + path, { ...init, signal: ctl.signal })
    const body = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(body?.message ?? `Request failed (${r.status})`)
    return body as T
  } finally {
    clearTimeout(t)
  }
}

export const api = {
  ask: (text: string, extra?: { intent?: Intent; pick?: string }) =>
    j<Answer>('/v1/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, ...extra }) }, 30000),
  token: (mint: string) => j<Card>(`/v1/token/${mint}`),
  chart: (pool: string, tf: string) => j<{ candles: Candle[] }>(`/v1/chart/${pool}?tf=${tf}`),
  prices: (mints: string[]) => j<{ items: PriceRow[] }>(`/v1/prices?mints=${mints.join(',')}`),
  defaults: () => j<{ watchlist: string[]; skr: string }>('/v1/defaults'),
  quote: (mint: string, amount: string, unit: 'sol' | 'usdc') => j<Quote>(`/v1/quote?mint=${mint}&amount=${amount}&unit=${unit}`),
  swap: (mint: string, amount: string, unit: 'sol' | 'usdc', account: string) =>
    j<{ transaction: string; lastValidBlockHeight: number | null; quote: Quote }>('/v1/swap', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mint, amount, unit, account }),
    }),
  alerts: (mints: string[], min = 5) => j<{ items: Alert[]; at: number }>(`/v1/alerts?mints=${mints.join(',')}&min=${min}`),
}
