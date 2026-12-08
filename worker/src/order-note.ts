/**
 * Jupiter Trigger orders need at least $10 of the token. The order reply says so, and when the
 * request names the wallet, says how much of the token that wallet holds.
 */
export const MIN_ORDER_USD = 10;
const RPCS = ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com", "https://api.mainnet.solana.com"];

export function usdAbout(v: number): string {
  if (v <= 0) return "$0";
  if (v < 0.01) return "less than $0.01";
  if (v < 10) return `$${v.toFixed(2)}`;
  return `$${Math.round(v).toLocaleString("en-US")}`;
}

/** Extra sentence for a stop loss or take profit reply. heldUsd is null when the wallet is unknown. */
export function orderMinimumNote(heldUsd: number | null): string {
  if (heldUsd == null) return `Jupiter orders need at least $${MIN_ORDER_USD} of the token.`;
  if (heldUsd < MIN_ORDER_USD) return `You hold about ${usdAbout(heldUsd)}, so this order can't be placed yet.`;
  return "";
}

/** UI amount of one mint held by an owner, read from mainnet (a mint filter covers SPL and Token-2022). Null if no RPC answers. */
export async function heldAmount(owner: string, mint: string): Promise<number | null> {
  for (const rpc of RPCS) {
    try {
      const r = await fetch(rpc, {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": "hey-tomo-api" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenAccountsByOwner", params: [owner, { mint }, { encoding: "jsonParsed", commitment: "confirmed" }] }),
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) throw new Error(`${new URL(rpc).host} ${r.status}`);
      const j: any = await r.json();
      if (j.error || !Array.isArray(j?.result?.value)) throw new Error(`${new URL(rpc).host} error`);
      let ui = 0;
      for (const a of j.result.value) {
        const amt = a?.account?.data?.parsed?.info?.tokenAmount;
        ui += Number(amt?.uiAmountString ?? amt?.uiAmount ?? 0);
      }
      return ui;
    } catch {
      // try the next RPC
    }
  }
  return null;
}
