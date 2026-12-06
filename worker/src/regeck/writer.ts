import type { Env } from "./env";
import type { Fact, Pack } from "./evidence";
import { fmtMult, fmtPct, fmtShare, fmtUsd } from "./util";

export interface Cause {
  text: string;
  facts: string[]; // fact ids behind this line
}

export interface Note {
  id: string;
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  pool: string;
  createdAt: number;
  origin: "watch" | "ask";
  direction: "up" | "down" | "flat";
  headline: string;
  move: string; // e.g. "+18.4% in 1h"
  summary: string;
  writer: "model" | "template";
  causes: Cause[];
  risks: Cause[];
  facts: Fact[];
  candles: [number, number][];
  priceUsd: number;
  ch1h: number;
  ch24h: number;
}

const fid = (k: Pack, label: string): string[] => {
  const f = k.facts.find((x) => x.label === label || x.label.startsWith(label));
  return f ? [f.id] : [];
};

export function direction(ch: number): Note["direction"] {
  return ch >= 2 ? "up" : ch <= -2 ? "down" : "flat";
}

/** Plain reasons the data supports. Nothing here is guessed: each line maps to facts in the pack. */
export function causesFor(k: Pack): { causes: Cause[]; risks: Cause[] } {
  const up = k.ch1h >= 0;
  const causes: Cause[] = [];
  const risks: Cause[] = [];

  if (k.peers && Math.sign(k.peers.medianH1) === Math.sign(k.ch1h) && Math.abs(k.peers.medianH1) >= 1) {
    causes.push({ text: `It moved with its group: ${k.peers.up} of ${k.peers.n} ${k.peers.name} pools are up this hour, with a median of ${fmtPct(k.peers.medianH1)}.`, facts: [...fid(k, `${k.peers.name} pools up`), ...fid(k, `${k.peers.name} median`)] });
  }
  if (k.category && Math.abs(k.category.ch24h) >= 2) {
    const same = Math.sign(k.category.ch24h) === Math.sign(k.ch24h);
    causes.push({ text: same ? `The wider ${k.category.name} sector is ${fmtPct(k.category.ch24h)} over 24 hours, so part of this is sector flow.` : `The ${k.category.name} sector went the other way, ${fmtPct(k.category.ch24h)} over 24 hours, so this move is specific to the token.`, facts: fid(k, `${k.category.name} category`) });
  }
  if (k.volMult >= 2) {
    causes.push({ text: `Trading picked up: last hour's volume in the top pool is ${fmtMult(k.volMult)} the average of the hours before it.`, facts: fid(k, "Volume vs prior hours") });
  }
  const moved = Math.abs(k.ch1h) >= 2;
  const span = k.trades && k.trades.minutes < 55 ? `the last ${k.trades.minutes} minutes of` : "the last hour's";
  if (moved && k.trades?.buyShare != null) {
    const b = k.trades.buyShare;
    if (up && b >= 0.58) causes.push({ text: `Buyers led: ${fmtShare(b)} of ${span} traded volume was buys.`, facts: fid(k, "Buy share") });
    else if (!up && b <= 0.42) causes.push({ text: `Sellers led: only ${fmtShare(b)} of ${span} traded volume was buys.`, facts: fid(k, "Buy share") });
  }
  if (k.trades?.largestShare != null) {
    if (k.trades.largestShare >= 0.25) causes.push({ text: `One trade of ${fmtUsd(k.trades.largestUsd)} made up ${fmtShare(k.trades.largestShare)} of ${span} volume, so a single wallet did much of the work.`, facts: [...fid(k, "Largest trade share"), ...fid(k, "Largest trade")] });
    else if (k.trades.largestShare <= 0.1 && Math.abs(k.ch1h) >= 3) causes.push({ text: `The flow was broad: no single trade was more than ${fmtShare(k.trades.largestShare)} of ${span} volume.`, facts: fid(k, "Largest trade share") });
  }
  if (k.newPool) {
    causes.push({ text: `A new ${k.newPool.dex ?? "DEX"} pool opened ${k.newPool.hours} h ago with ${fmtUsd(k.newPool.liquidity)} of liquidity, which adds a fresh place to trade.`, facts: [...fid(k, "New pool age"), ...fid(k, "New pool liquidity")] });
  }
  if (k.gainers) {
    causes.push({ text: `CoinGecko lists it at #${k.gainers.rank} on the 1h top ${k.gainers.list}.`, facts: fid(k, "Rank on CoinGecko") });
  }
  if (k.insight) causes.push({ text: `CoinGecko Coin Insight: ${k.insight.title}.`, facts: fid(k, "Coin Insight") });
  if (k.news) causes.push({ text: `CoinGecko links a recent story to it: ${k.news.title} (${k.news.source}).`, facts: fid(k, "News") });

  if (k.liquidity < 100_000) risks.push({ text: `Thin pool: ${fmtUsd(k.liquidity)} of liquidity, so small orders move the price.`, facts: fid(k, "Top pool liquidity") });
  if (k.holders?.top10 != null && k.holders.top10 >= 50) risks.push({ text: `Concentrated supply: the top 10 holders have ${k.holders.top10.toFixed(1)}%.`, facts: fid(k, "Top 10 holders") });
  if (k.flags.mintAuthority) risks.push({ text: "Mint authority is still live, so new supply can be created.", facts: fid(k, "Mint authority") });
  if (k.flags.freezeAuthority) risks.push({ text: "Freeze authority is still live, so token accounts can be frozen.", facts: fid(k, "Freeze authority") });
  if (k.flags.gtScore != null && k.flags.gtScore < 40) risks.push({ text: `Low GT score of ${k.flags.gtScore.toFixed(0)}.`, facts: fid(k, "GT score") });

  return { causes: causes.slice(0, 5), risks: risks.slice(0, 3) };
}

export function headlineFor(k: Pack): string {
  const d = direction(k.ch1h);
  return d === "up" ? `Why $${k.symbol} is up` : d === "down" ? `Why $${k.symbol} is down` : `What $${k.symbol} is doing`;
}

export function templateSummary(k: Pack, causes: Cause[]): string {
  const lead = `$${k.symbol} is at ${fmtUsd(k.priceUsd)}, ${fmtPct(k.ch1h)} in the last hour and ${fmtPct(k.ch24h)} over 24 hours.`;
  if (Math.abs(k.ch1h) < 2) return `${lead} That is a quiet hour, and nothing in the data stands out as a driver.${causes[0] ? " For context, " + causes[0].text.charAt(0).toLowerCase() + causes[0].text.slice(1) : ""}`;
  if (!causes.length) return `${lead} The data does not show a clear driver yet: volume, trades and its sector look ordinary.`;
  return `${lead} ${causes[0].text}${causes[1] ? " " + causes[1].text : ""}`;
}

/** Every number in a sentence must appear in the facts or the cause lines. */
export function grounded(text: string, allowed: string): boolean {
  const nums = text.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  const pool = allowed.replace(/,/g, "");
  return nums.every((n) => pool.includes(n.replace(/,/g, "")));
}

export function clean(s: string): string {
  return s
    .replace(/[\u2014\u2013]/g, ", ")
    .replace(/\*\*?|#+\s/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
}

const VOICE =
  "You are Tomo, a calm market analyst for Solana tokens, and your words are read out loud. Write two short sentences, under 260 characters in total, using ONLY the facts and reasons given. " +
  "Open with the token symbol and its 1h move, for example: $ABC is up 14.6% this hour. Then give the strongest reason in plain words. " +
  "A sector or group move, a volume surge, a whale trade, news, a new pool or a gainers rank are drivers. Broad flow or buyer share only describe who traded, so present them as color, never as the cause. " +
  "If no driver is listed, say the data shows no single clear driver. If a risk is listed, end with it in one short clause. " +
  "If the 1h change is between -2% and +2%, say it barely moved this hour. Copy numbers exactly as written, add no number, date or cause that is not listed. " +
  "Never write 'the token' or 'moved due to'. Do not predict prices or give advice. No dashes, no emoji, no lists, no headings.";

export async function writeSummary(env: Env, k: Pack, causes: Cause[], risks: Cause[]): Promise<{ text: string; writer: Note["writer"] }> {
  const fallback = templateSummary(k, causes);
  if (!env.AI) return { text: fallback, writer: "template" };
  const facts = k.facts.map((f) => `${f.label}: ${f.value}`).join("\n");
  const flat = Math.abs(k.ch1h) < 2;
  const reasons = causes.map((c) => "- " + c.text).join("\n") || "- No clear driver in the data.";
  const riskLines = risks.map((c) => "- " + c.text).join("\n") || "- None flagged.";
  try {
    const out: any = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast" as any, {
      messages: [
        { role: "system", content: VOICE },
        { role: "user", content: `Token: $${k.symbol} (${k.name})\nFACTS\n${facts}\n${flat ? "CONTEXT (this was a quiet hour, so none of these caused a move)" : "REASONS"}\n${reasons}\nRISKS\n${riskLines}\n\nWrite the explanation.` },
      ],
      max_tokens: 220,
      temperature: 0.2,
    });
    const text = clean(String(out?.response ?? ""));
    const allowed = facts + "\n" + reasons + "\n" + riskLines + `\n$${k.symbol} 1h 24h 10`;
    if (text.length >= 60 && grounded(text, allowed) && (!flat || /barely|quiet|little|flat/i.test(text)) && (!flat || !/driv|because|due to|caus/i.test(text.replace(/no single clear driver|nothing .{0,40} driver/gi, ""))) && !/\b(will|should buy|guarantee|moon)\b/i.test(text)) return { text, writer: "model" };
  } catch {
    /* fall through to the template */
  }
  return { text: fallback, writer: "template" };
}

export async function composeNote(env: Env, k: Pack, id: string, origin: Note["origin"]): Promise<Note> {
  const { causes, risks } = causesFor(k);
  const s = await writeSummary(env, k, causes, risks);
  return {
    id,
    mint: k.mint,
    symbol: k.symbol,
    name: k.name,
    image: k.image,
    pool: k.pool,
    createdAt: Date.now(),
    origin,
    direction: direction(k.ch1h),
    headline: headlineFor(k),
    move: `${fmtPct(k.ch1h)} in 1h`,
    summary: s.text,
    writer: s.writer,
    causes,
    risks,
    facts: k.facts,
    candles: k.candles,
    priceUsd: k.priceUsd,
    ch1h: k.ch1h,
    ch24h: k.ch24h,
  };
}
