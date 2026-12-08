import { HttpError } from "./regeck/env";
import { SOL_MINT, USDC_MINT } from "./regeck/pools";
import { isMint } from "./regeck/util";
import type { Env } from "./regeck/env";
import { cgSoft } from "./regeck/cg";

export async function decimalsOf(env: Env, mint: string): Promise<number | null> {
  if (mint === SOL_MINT) return 9;
  if (mint === USDC_MINT) return 6;
  const t = await cgSoft<any>(env, `/onchain/networks/solana/tokens/${mint}`, 3600);
  const d = t?.data?.attributes?.decimals;
  return typeof d === "number" ? d : null;
}

const JUP = "https://lite-api.jup.ag/swap/v1";

/** Convert a human amount to base units. SOL has 9 decimals, USDC has 6. */
export function baseUnits(amount: string | number, unit: "sol" | "usdc"): string {
  const dec = unit === "sol" ? 9 : 6;
  const m = String(amount).trim().match(/^(\d{1,7})(?:\.(\d+))?$/);
  if (!m) throw new HttpError(400, "bad_amount", "Say an amount, for example 0.1 SOL or 10 dollars.");
  const raw = (m[1] + (m[2] ?? "").slice(0, dec).padEnd(dec, "0")).replace(/^0+(?=\d)/, "");
  if (raw === "0") throw new HttpError(400, "bad_amount", "The amount has to be more than zero.");
  const cap = unit === "sol" ? 20n * 10n ** 9n : 2000n * 10n ** 6n;
  if (BigInt(raw) > cap) throw new HttpError(400, "bad_amount", unit === "sol" ? "Hey Tomo caps a single buy at 20 SOL." : "Hey Tomo caps a single buy at 2,000 USDC.");
  return raw;
}

export async function quote(mint: string, amount: string | number, unit: "sol" | "usdc", slippageBps = 50) {
  if (!isMint(mint)) throw new HttpError(400, "bad_mint");
  const input = unit === "sol" ? SOL_MINT : USDC_MINT;
  const r = await fetch(`${JUP}/quote?inputMint=${input}&outputMint=${mint}&amount=${baseUnits(amount, unit)}&slippageBps=${slippageBps}&restrictIntermediateTokens=true`);
  const q: any = await r.json().catch(() => ({}));
  if (!r.ok || !q.outAmount) throw new HttpError(502, "no_route", q?.error ?? "Jupiter has no route for this token right now.");
  return q;
}

export function quoteSummary(q: any, outDecimals: number | null = null) {
  return {
    outDecimals,
    inputMint: q.inputMint,
    outputMint: q.outputMint,
    inAmount: q.inAmount,
    outAmount: q.outAmount,
    otherAmountThreshold: q.otherAmountThreshold,
    slippageBps: q.slippageBps,
    priceImpactPct: Number(q.priceImpactPct ?? 0) * 100,
    route: [...new Set((q.routePlan ?? []).map((x: any) => x?.swapInfo?.label).filter(Boolean))],
    swapUsdValue: q.swapUsdValue != null ? Number(q.swapUsdValue) : null,
  };
}

/** Unsigned versioned swap transaction for the user's wallet to sign through MWA. Hey Tomo never sees a private key. */
export async function buildSwap(env: Env, mint: string, amount: string | number, unit: "sol" | "usdc", account: string, slippageBps = 50) {
  if (!isMint(account)) throw new HttpError(400, "bad_account", "That is not a Solana address.");
  const q = await quote(mint, amount, unit, slippageBps);
  const r = await fetch(`${JUP}/swap`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ quoteResponse: q, userPublicKey: account, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true, prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 200000, priorityLevel: "medium" } } }),
  });
  const s: any = await r.json().catch(() => ({}));
  if (!r.ok || !s.swapTransaction) throw new HttpError(502, "swap_failed", s?.error ?? "Jupiter could not build the swap.");
  return { transaction: s.swapTransaction as string, lastValidBlockHeight: s.lastValidBlockHeight ?? null, quote: quoteSummary(q, await decimalsOf(env, mint)) };
}

/** Sell quote: a token amount in base units back to SOL. */
export async function quoteSell(mint: string, raw: string, slippageBps = 100) {
  if (!isMint(mint) || mint === SOL_MINT) throw new HttpError(400, "bad_mint");
  if (!/^\d{1,30}$/.test(String(raw)) || BigInt(raw) <= 0n) throw new HttpError(400, "bad_amount", "The amount to sell has to be more than zero.");
  const bps = Math.min(Math.max(Math.round(slippageBps), 10), 1000);
  const r = await fetch(`${JUP}/quote?inputMint=${mint}&outputMint=${SOL_MINT}&amount=${raw}&slippageBps=${bps}&restrictIntermediateTokens=true`);
  const q: any = await r.json().catch(() => ({}));
  if (!r.ok || !q.outAmount) throw new HttpError(502, "no_route", q?.error ?? "Jupiter has no route to sell this token right now.");
  return q;
}

/** Unsigned sell transaction (token to SOL) for the wallet to sign through MWA. */
export async function buildSell(env: Env, mint: string, raw: string, account: string, slippageBps = 100) {
  if (!isMint(account)) throw new HttpError(400, "bad_account", "That is not a Solana address.");
  const q = await quoteSell(mint, raw, slippageBps);
  const r = await fetch(`${JUP}/swap`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ quoteResponse: q, userPublicKey: account, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true, prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 200000, priorityLevel: "medium" } } }),
  });
  const s: any = await r.json().catch(() => ({}));
  if (!r.ok || !s.swapTransaction) throw new HttpError(502, "swap_failed", s?.error ?? "Jupiter could not build the sell.");
  return { transaction: s.swapTransaction as string, lastValidBlockHeight: s.lastValidBlockHeight ?? null, quote: { ...quoteSummary(q, 9), inDecimals: await decimalsOf(env, mint) } };
}
