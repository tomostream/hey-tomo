export function usd(v: number | null | undefined): string {
  if (v == null || !isFinite(v)) return '-'
  const a = Math.abs(v)
  if (a >= 1e9) return `$${(v / 1e9).toFixed(2)}B`
  if (a >= 1e6) return `$${(v / 1e6).toFixed(2)}M`
  if (a >= 1e4) return `$${(v / 1e3).toFixed(1)}K`
  if (a >= 1) return `$${v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
  if (a === 0) return '$0'
  const digits = Math.min(12, Math.max(4, 3 - Math.floor(Math.log10(a))))
  return `$${v.toFixed(digits).replace(/0+$/, '')}`
}

export function pct(v: number | null | undefined, digits = 1): string {
  if (v == null || !isFinite(v)) return '-'
  return `${v >= 0 ? '+' : ''}${v.toFixed(Math.abs(v) < 1 ? 2 : digits)}%`
}

export function amount(v: number, max = 4): string {
  if (v >= 1e6) return v.toLocaleString('en-US', { maximumFractionDigits: 0 })
  if (v >= 1) return v.toLocaleString('en-US', { maximumFractionDigits: 2 })
  return v.toLocaleString('en-US', { maximumSignificantDigits: max })
}

export function age(ms: number | null | undefined): string {
  if (!ms) return '-'
  const d = (Date.now() - ms) / 86400000
  if (d < 1) return `${Math.max(1, Math.round(d * 24))} hours`
  if (d < 60) return `${Math.round(d)} days`
  if (d < 730) return `${Math.round(d / 30.4)} months`
  return `${(d / 365).toFixed(1)} years`
}

export function short(a: string, n = 4): string {
  return a.length > n * 2 + 3 ? `${a.slice(0, n)}…${a.slice(-n)}` : a
}
