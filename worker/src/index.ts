import { Hono } from "hono";
import type { Env } from "./regeck/env";
import { HttpError } from "./regeck/env";
import { cgSoft, links } from "./regeck/cg";
import { buildPack, topPool } from "./regeck/evidence";
import { composeNote } from "./regeck/writer";
import { tokenCard } from "./regeck/token";
import { WATCH, tidyDex } from "./regeck/pools";
import { fmtPct, fmtUsd, isMint, num, sha256hex } from "./regeck/util";
import { parseIntent, type Intent } from "./intent";
import { resolveSubject, SKR_MINT, TOMO_MINT, type Resolved } from "./resolve";
import { commoditySpot, rwaForCoin, rwaMarket, usMarketOpen, issuerOf, type StockMatch } from "./stocks";
import { buildSwap, decimalsOf, quote, quoteSummary } from "./swap";

const app = new Hono<{ Bindings: Env }>();

app.use("*", async (c, next) => {
  await next();
  c.res.headers.set("access-control-allow-origin", "*");
  c.res.headers.set("x-data-source", "CoinGecko API");
});
app.options("*", (c) => c.body(null, 204, { "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type" }));

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.code, message: err.message }, err.status as any);
  console.error(err);
  return c.json({ error: "internal", message: "Something went wrong on our side. Try again." }, 500);
});

const ATTRIBUTION = { text: "Powered by CoinGecko API", url: "https://www.coingecko.com/en/api?utm_source=hey-tomo&utm_medium=referral" };

app.get("/", (c) => c.json({ name: "Hey Tomo API", attribution: ATTRIBUTION, docs: "https://github.com/tomostream/hey-tomo" }));
app.get("/v1/health", (c) => c.json({ ok: true, voice: !!c.env.TOMO_VOICE_URL }));

// ---- Token data -------------------------------------------------------------------------

const TF: Record<string, string> = {
  "1h": "minute?aggregate=1&limit=60",
  "24h": "minute?aggregate=15&limit=96",
  "7d": "hour?aggregate=4&limit=42",
  "30d": "day?aggregate=1&limit=30",
};

async function candles(env: Env, pool: string, tf: string): Promise<[number, number][]> {
  const q = TF[tf] ?? TF["24h"];
  const j = await cgSoft<any>(env, `/onchain/networks/solana/pools/${pool}/ohlcv/${q}&currency=usd`, tf === "1h" ? 60 : 300);
  const list: number[][] = j?.data?.attributes?.ohlcv_list ?? [];
  return list.map((r) => [num(r[0]) * 1000, num(r[4])] as [number, number]).filter((r) => r[1] > 0).sort((a, b) => a[0] - b[0]);
}

app.get("/v1/chart/:pool", async (c) => {
  const pool = c.req.param("pool");
  if (!isMint(pool)) throw new HttpError(400, "bad_pool");
  return c.json({ pool, tf: c.req.query("tf") ?? "24h", candles: await candles(c.env, pool, c.req.query("tf") ?? "24h"), attribution: ATTRIBUTION });
});

/** Stock block for a Solana token that tracks an RWA. Only CoinGecko-provided references are shown. */
async function stockBlock(env: Env, mint: string, priceUsd: number | null, coinId: string | null, match?: StockMatch) {
  const rwa = match?.rwa ?? (await rwaForCoin(env, coinId));
  if (!rwa) return null;
  const m = (await rwaMarket(env, rwa.id)) ?? (await rwaMarket(env, rwa.id));
  const spot = await commoditySpot(env, rwa.symbol);
  const ref = spot ?? null;
  const tokenizedAvg = m?.price ?? null;
  const alts = (match?.tokens ?? []).filter((t) => t.mint !== mint).map((t) => ({ mint: t.mint, symbol: t.symbol, issuer: t.issuer, liquidity: t.liquidity }));
  const isEquity = rwa.asset_type === "stock" || rwa.asset_type === "etf";
  return {
    rwaId: rwa.id,
    name: rwa.name,
    symbol: rwa.symbol.toUpperCase(),
    assetType: rwa.asset_type,
    issuer: coinId ? issuerOf(coinId) : match?.tokens.find((t) => t.mint === mint)?.issuer ?? null,
    tokenizedAvgUsd: tokenizedAvg,
    spreadVsTokenizedPct: tokenizedAvg && priceUsd ? ((priceUsd - tokenizedAvg) / tokenizedAvg) * 100 : null,
    spotUsd: ref,
    premiumVsSpotPct: ref && priceUsd ? ((priceUsd - ref) / ref) * 100 : null,
    usMarketOpen: isEquity ? usMarketOpen() : null,
    alternatives: alts,
    eligibility: coinId && /xstock/i.test(coinId) ? "xStocks are not offered to US persons." : null,
  };
}

async function fullCard(env: Env, mint: string, match?: StockMatch) {
  const [card, pack] = await Promise.all([tokenCard(env, mint), buildPack(env, mint)]);
  const stock = await stockBlock(env, mint, card.priceUsd, pack.coinId, match);
  return {
    ...card,
    coinId: pack.coinId,
    ch1h: pack.ch1h,
    ch24h: pack.ch24h,
    holders: pack.holders,
    flags: pack.flags,
    candles: pack.candles,
    facts: pack.facts,
    stock,
    attribution: ATTRIBUTION,
    pack,
  };
}

app.get("/v1/token/:mint", async (c) => {
  const mint = c.req.param("mint");
  if (!isMint(mint)) throw new HttpError(400, "bad_mint");
  const { pack, ...card } = await fullCard(c.env, mint);
  return c.json(card);
});

app.get("/v1/resolve", async (c) => {
  const r = await resolveSubject(c.env, c.req.query("q") ?? "");
  return c.json(resolvedOut(r));
});

function resolvedOut(r: Resolved) {
  return {
    kind: r.kind,
    mint: r.mint,
    candidates: r.kind === "stock" ? r.stock.tokens.map((t) => ({ mint: t.mint, symbol: t.symbol, name: t.name, issuer: t.issuer, liquidity: t.liquidity, vol24h: t.vol24h, dex: t.dex })) : [],
    rwa: r.kind === "stock" ? { id: r.stock.rwa.id, name: r.stock.rwa.name, symbol: r.stock.rwa.symbol.toUpperCase() } : null,
  };
}

/** Live prices for a list of mints (watchlist), from each token's live pool. */
app.get("/v1/prices", async (c) => {
  const mints = (c.req.query("mints") ?? "").split(",").filter(isMint).slice(0, 30);
  const out = await Promise.all(
    mints.map(async (m) => {
      try {
        const { top, token } = await topPool(c.env, m);
        const a = token?.data?.attributes ?? {};
        return { mint: m, symbol: top.symbol, name: top.name, image: a.image_url ?? null, priceUsd: top.priceUsd, ch1h: top.ch1h, ch24h: top.ch24h, liquidity: top.liquidity, pool: top.pool, dex: tidyDex(top.dex) };
      } catch {
        return { mint: m, error: "unavailable" };
      }
    }),
  );
  return c.json({ items: out, attribution: ATTRIBUTION });
});

app.get("/v1/defaults", (c) => c.json({ watchlist: [WATCH[0], WATCH[1], WATCH[2], SKR_MINT, TOMO_MINT], skr: SKR_MINT }));

/** Text that reads well out loud: no $ before tickers, signs become words, long decimals shortened. */
export function speakable(t: string): string {
  return t
    .replace(/\$([A-Za-z][A-Za-z0-9]{1,11})\b/g, "$1")
    .replace(/\$0\.0{3,}(\d{2,4})\d*/g, (_m, d) => `a fraction of a cent`)
    .replace(/([\s(])\+(\d+(?:\.\d+)?)%/g, "$1up $2%")
    .replace(/([\s(])-(\d+(?:\.\d+)?)%/g, "$1down $2%")
    .replace(/\s+/g, " ")
    .trim();
}

// ---- Ask -------------------------------------------------------------------------------

const say = {
  move: (ch: number) => (Math.abs(ch) < 0.05 ? "flat" : ch >= 0 ? `up ${Math.abs(ch).toFixed(Math.abs(ch) < 1 ? 2 : 1)}%` : `down ${Math.abs(ch).toFixed(Math.abs(ch) < 1 ? 2 : 1)}%`),
  usd: (v: number | null) => (v == null ? "no price" : fmtUsd(v)),
};

function spokenPrice(card: any): string {
  const name = card.stock ? `${card.stock.name}, as ${card.symbol},` : card.symbol;
  let s = `${name} is at ${say.usd(card.priceUsd)}, ${say.move(card.ch24h)} today.`;
  if (card.stock?.spreadVsTokenizedPct != null) {
    const sp = card.stock.spreadVsTokenizedPct;
    s += Math.abs(sp) < 0.05 ? ` That's in line with tokenized ${card.stock.name} elsewhere.` : ` That's ${Math.abs(sp).toFixed(2)}% ${sp > 0 ? "above" : "below"} the tokenized ${card.stock.name} average.`;
  } else if (card.vol24h) {
    s += ` ${fmtUsd(card.vol24h)} traded in the last day.`;
  }
  if (card.stock?.usMarketOpen === false) s += " The US market is closed, so it can drift from the stock until the open.";
  return s;
}

app.post("/v1/ask", async (c) => {
  const body = await c.req.json<{ text?: string; intent?: Intent; pick?: string }>().catch(() => ({} as any));
  const text = String(body.text ?? "").slice(0, 300);
  const intent: Intent = body.intent ?? parseIntent(text);
  if (intent.kind === "unknown") return c.json({ intent, spoken: "Sorry, I didn't catch that. Try a token or stock name, like BONK or Tesla.", card: null });
  if (intent.kind === "movers") {
    const prices = await Promise.all(WATCH.slice(0, 8).map((m) => topPool(c.env, m).then((r) => r.top).catch(() => null)));
    const list = prices.filter(Boolean).sort((a: any, b: any) => Math.abs(b.ch1h) - Math.abs(a.ch1h)).slice(0, 3) as any[];
    const spoken = list.length ? `Biggest moves this hour: ${list.map((p) => `${p.symbol} ${say.move(p.ch1h)}`).join(", ")}.` : "Nothing big is moving right now.";
    return c.json({ intent, text: spoken, spoken: speakable(spoken), movers: list.map((p) => ({ mint: p.mint, symbol: p.symbol, ch1h: p.ch1h, priceUsd: p.priceUsd })), card: null, attribution: ATTRIBUTION });
  }

  let r: Resolved;
  if (body.pick && isMint(body.pick)) {
    r = await resolveSubject(c.env, intent.subject);
    if (r.kind === "stock" && r.stock.tokens.some((t) => t.mint === body.pick)) r = { ...r, mint: body.pick };
    else r = { kind: "token", mint: body.pick, query: intent.subject };
  } else r = await resolveSubject(c.env, intent.subject);

  const resolved = resolvedOut(r);
  // Several live Solana tokens for the same stock: ask which one before trading.
  const needsPick = r.kind === "stock" && r.stock.tokens.length > 1 && !body.pick && intent.kind === "buy";
  const { pack, ...card } = await fullCard(c.env, r.mint, r.kind === "stock" ? r.stock : undefined);

  let spoken = "";
  let causes: { text: string }[] = [];
  if (intent.kind === "why" && !card.stock) {
    const note = await composeNote(c.env, pack, "ask-" + (await sha256hex(r.mint + Date.now())).slice(0, 10), "ask");
    spoken = note.summary;
    causes = note.causes.map((x) => ({ text: x.text }));
  } else {
    spoken = spokenPrice(card);
  }
  if (intent.kind === "watch") spoken = `Added ${card.symbol} to your watchlist. ${spoken}`;
  if (needsPick) {
    const opts = r.kind === "stock" ? r.stock.tokens.slice(0, 3).map((t) => `${t.symbol}${t.issuer ? ` from ${t.issuer}` : ""}`) : [];
    spoken = `${card.stock?.name ?? card.symbol} has ${opts.length} live tokens on Solana: ${opts.join(" or ")}. Which one do you want?`;
  }
  let quoteOut = null;
  if (intent.kind === "buy" && !needsPick && intent.amount > 0) {
    for (let i = 0; i < 2 && !quoteOut; i++) {
      try {
        quoteOut = quoteSummary(await quote(r.mint, intent.amount, intent.unit), await decimalsOf(c.env, r.mint));
      } catch (e) {
        if (i === 1) quoteOut = { error: e instanceof HttpError ? e.message : "No route right now." };
        else console.error("quote", String(e));
      }
    }
  }
  const display = spoken;
  spoken = speakable(spoken);
  return c.json({ intent, resolved, needsPick, text: display, spoken, causes, card, quote: quoteOut, voiceKey: await sha256hex(spoken), attribution: ATTRIBUTION });
});

// ---- Swap ------------------------------------------------------------------------------

app.get("/v1/quote", async (c) => {
  const unit = c.req.query("unit") === "usdc" ? "usdc" : "sol";
  const mint = c.req.query("mint") ?? "";
  return c.json(quoteSummary(await quote(mint, c.req.query("amount") ?? "", unit, Number(c.req.query("slippageBps") ?? 50)), await decimalsOf(c.env, mint)));
});

app.post("/v1/swap", async (c) => {
  const b = await c.req.json<{ mint: string; amount: string | number; unit?: string; account: string; slippageBps?: number }>();
  return c.json(await buildSwap(c.env, b.mint, b.amount, b.unit === "usdc" ? "usdc" : "sol", b.account, b.slippageBps ?? 50));
});

// ---- Watchlist and alerts ----------------------------------------------------------------

const ALERT_MOVE = 5; // percent over one hour

/**
 * Move check for the phone's background task. The phone sends its watchlist, gets back every token that moved
 * more than 5% in the last hour, and dedupes per token on the device. No cron and no stored user lists.
 */
app.get("/v1/alerts", async (c) => {
  const mints = [...new Set((c.req.query("mints") ?? "").split(",").filter(isMint))].slice(0, 30);
  const min = Math.max(1, Number(c.req.query("min") ?? ALERT_MOVE));
  const out = await Promise.all(
    mints.map(async (m) => {
      try {
        const { top } = await topPool(c.env, m);
        if (Math.abs(top.ch1h) < min || top.vol24h <= 0) return null;
        const text = `${top.symbol} is ${top.ch1h >= 0 ? "up" : "down"} ${Math.abs(top.ch1h).toFixed(1)}% in the last hour, now ${fmtUsd(top.priceUsd)}.`;
        return { mint: m, symbol: top.symbol, ch1h: top.ch1h, priceUsd: top.priceUsd, pool: top.pool, text, voiceKey: await sha256hex(text) };
      } catch {
        return null;
      }
    }),
  );
  return c.json({ items: out.filter(Boolean), at: Date.now(), attribution: ATTRIBUTION });
});

// ---- Tomo voice ------------------------------------------------------------------------

async function renderVoice(env: Env, text: string): Promise<ArrayBuffer | null> {
  const key = "v:" + (await sha256hex(text));
  const hit = await env.KV.get(key, "arrayBuffer");
  if (hit) return hit;
  if (!env.TOMO_VOICE_URL) return null;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (env.TOMO_VOICE_KEY) headers["x-tomo-key"] = env.TOMO_VOICE_KEY;
  const r = await fetch(env.TOMO_VOICE_URL.replace(/\/$/, "") + "/speak", { method: "POST", headers, body: JSON.stringify({ text: text.slice(0, 300) }) });
  if (!r.ok) return null;
  const buf = await r.arrayBuffer();
  await env.KV.put(key, buf, { expirationTtl: 30 * 86400 });
  return buf;
}

app.get("/v1/voice", async (c) => {
  const text = (c.req.query("text") ?? "").slice(0, 300);
  if (!text) throw new HttpError(400, "no_text");
  const buf = await renderVoice(c.env, text);
  if (!buf) return c.json({ error: "voice_unavailable", fallback: "device" }, 503);
  return c.body(buf, 200, { "content-type": "audio/mpeg", "cache-control": "public, max-age=86400" });
});

export default app;
