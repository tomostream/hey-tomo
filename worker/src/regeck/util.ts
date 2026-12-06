const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const isMint = (s: unknown): boolean => typeof s === "string" && B58.test(s);

export const num = (v: unknown, d = 0): number => {
  const x = typeof v === "string" ? Number(v) : (v as number);
  return typeof x === "number" && Number.isFinite(x) ? x : d;
};

export const dayKey = (t = Date.now()): string => new Date(t).toISOString().slice(0, 10);

export async function sha256hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function fmtUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "n/a";
  const a = Math.abs(v);
  if (a >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  if (a >= 1) return `$${v.toFixed(2)}`;
  if (a >= 0.01) return `$${v.toFixed(4)}`;
  if (a === 0) return "$0";
  // Small prices: keep four significant digits, written out in full.
  const digits = Math.min(12, Math.max(4, -Math.floor(Math.log10(a)) + 3));
  return `$${v.toFixed(digits)}`;
}

export const fmtPct = (v: number, dp = 1): string => `${v >= 0 ? "+" : ""}${v.toFixed(dp)}%`;
export const fmtShare = (v: number): string => `${Math.round(v * 100)}%`;
export const fmtMult = (v: number): string => `${v >= 10 ? Math.round(v) : v.toFixed(1)}x`;

export function ago(ms: number, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - ms) / 60_000));
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
}
