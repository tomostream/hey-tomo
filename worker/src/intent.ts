/** Rule-based intent parser. Runs on the server and mirrors the on-device parser in the app. */
export type Intent =
  | { kind: "why"; subject: string }
  | { kind: "price"; subject: string }
  | { kind: "buy"; subject: string; amount: number; unit: "sol" | "usdc" }
  | { kind: "watch"; subject: string }
  | { kind: "sell"; subject: string; pct: number | null; amount: number | null }
  | { kind: "order"; side: "sl" | "tp"; subject: string; pct: number | null; priceUsd: number | null }
  | { kind: "orders" }
  | { kind: "cleanup" }
  | { kind: "wallet" }
  | { kind: "movers" }
  | { kind: "unknown"; text: string };

/** Words that point at the token card already on screen. */
export const CONTEXT_WORDS = /^(it|this|that|this one|that one|this token|this coin|here)?$/i;

const FILLER = /\b(hey|hi|ok|okay|yo|tomo|please|can you|could you|tell me|show me|right now|today|now|currently|for me)\b/gi;

export function cleanSubject(s: string): string {
  return s
    .replace(FILLER, " ")
    .replace(/[?!.,"]/g, " ")
    .replace(/\$/g, "")
    .replace(/\b(the|a|an|token|coin|price|of|doing|trading|at)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, five: 5, ten: 10, twenty: 20, fifty: 50, hundred: 100, half: 0.5 };

export function parseIntent(input: string): Intent {
  const t = " " + input.toLowerCase().replace(/[’']/g, "'").replace(FILLER, " ").replace(/\s+/g, " ").trim() + " ";

  if (/\b(what'?s|what is|who'?s)\s+(moving|pumping|up)\b|\btop movers\b|\bmovers\b/.test(t)) return { kind: "movers" };

  if (/\b(clean ?up|close (?:my )?empty|empty (?:token )?accounts|reclaim|rent back|get (?:my )?rent)\b/.test(t)) return { kind: "cleanup" };
  if (/\b(?:my|open|show)\s+(?:open\s+)?(?:orders|stop ?loss(?:es)?|take ?profits?)\b/.test(t) && !/\d/.test(t)) return { kind: "orders" };
  if (/\b(my wallet|my portfolio|my bags|my holdings|my tokens|what do i (?:hold|have|own))\b/.test(t)) return { kind: "wallet" };

  const side = t.match(/\b(stop[\s-]?loss|take[\s-]?profit|tp|sl)\b/);
  if (side) {
    const pctM = t.match(/(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)/);
    const priceM = pctM ? null : t.match(/\$\s?(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:dollars?|bucks|usd)\b/);
    const subject = cleanSubject(
      t
        .replace(side[0], " ")
        .replace(/(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)/, " ")
        .replace(/\$\s?\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:dollars?|bucks|usd)\b/, " ")
        .replace(/\b(set|put|place|add|make|create|order|on|for|at|my|if it|when it|drops?|falls?|rises?|gains?|goes|down|up|below|above|under|over|by|from here|of)\b/g, " "),
    );
    return { kind: "order", side: /stop|sl/.test(side[1]) ? "sl" : "tp", subject, pct: pctM ? Number(pctM[1]) : null, priceUsd: priceM ? Number(priceM[1] ?? priceM[2]) : null };
  }

  const sell = t.match(/\b(?:sell|dump|exit|cash out(?: of)?)\s+(?:my\s+)?(all|everything|half|a quarter|quarter|(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)|\d+(?:\.\d+)?)?\s*(?:of\s+)?(?:my\s+)?(.*?)\s*$/);
  if (sell) {
    const q = sell[1] ?? "";
    const pct = /all|everything/.test(q) ? 100 : /half/.test(q) ? 50 : /quarter/.test(q) ? 25 : sell[2] ? Number(sell[2]) : null;
    const amount = !pct && /^\d/.test(q) ? Number(q) : null;
    return { kind: "sell", subject: cleanSubject(sell[3] ?? ""), pct: pct == null && amount == null ? null : pct, amount };
  }

  // "buy 0.1 SOL" with no token name: the app fills in the token card that is open.
  const ctxBuy = t.match(/\b(?:buy|ape(?: into)?|get me|grab)\s+(\$\s?)?(\d+(?:\.\d+)?|one|two|three|five|ten|twenty|fifty|hundred|half)\s*(sol|solana|usdc|dollars?|bucks|usd)?(?:\s+(?:worth|more|of it|of this|of this one))?\s*$/);
  if (ctxBuy) {
    const amount = Number(ctxBuy[2]) || WORD_NUM[ctxBuy[2]] || 0;
    const unit = ctxBuy[1] || /usdc|dollar|buck|usd/.test(ctxBuy[3] ?? "") ? "usdc" : "sol";
    return { kind: "buy", subject: "", amount, unit };
  }
  if (/^\s*(?:buy|ape(?: into)?|grab)\s+(?:it|this|this one|that)?\s*$/.test(t)) return { kind: "buy", subject: "", amount: 0, unit: "sol" };

  const buy = t.match(/\b(?:buy|ape(?: into)?|get me|grab)\s+(\$\s?)?(\d+(?:\.\d+)?|one|two|three|five|ten|twenty|fifty|hundred|half)\s*(sol|solana|usdc|dollars?|bucks|usd)?\s*(?:of|worth of|in|into)?\s+(.+?)\s*$/);
  if (buy) {
    const amount = Number(buy[2]) || WORD_NUM[buy[2]] || 0;
    const unit = buy[1] || /usdc|dollar|buck|usd/.test(buy[3] ?? "") ? "usdc" : "sol";
    return { kind: "buy", subject: cleanSubject(buy[4]), amount, unit };
  }

  // "buy tesla" with no amount opens the buy sheet with a default amount.
  const plainBuy = t.match(/\b(?:buy|ape(?: into)?|grab|get me)\s+(?:some\s+)?(?:more\s+)?(.+?)\s*$/);
  if (plainBuy) return { kind: "buy", subject: cleanSubject(plainBuy[1]), amount: 0, unit: "sol" };

  const watch = t.match(/\b(?:watch|track|follow|alert me (?:on|about|if|when)|add)\s+(.+?)(?:\s+to (?:my )?watchlist)?(?:\s+(?:moves|drops|pumps).*)?\s*$/);
  if (watch) return { kind: "watch", subject: cleanSubject(watch[1]) };

  const why = t.match(/\bwhy\s+(?:did|is|has|was|does)?\s*(.+?)\s+(?:pump|pumping|pumped|dump|dumping|dumped|move|moving|moved|drop|dropping|dropped|up|down|rip|ripping|crash|crashing|tank|tanking|rally|rallying)\b/)
    ?? t.match(/\bwhat happened (?:to|with)\s+(.+?)\s*$/)
    ?? t.match(/\bwhy\s+(.+?)\s*$/);
  if (why) return { kind: "why", subject: cleanSubject(why[1]) };

  const price = t.match(/\b(?:what'?s|what is|how'?s|how is|how are|price of|check|look up|lookup)\s+(.+?)\s*(?:at|doing|trading|price|looking)?\s*$/);
  if (price) return { kind: "price", subject: cleanSubject(price[1]) };

  const bare = cleanSubject(t);
  if (bare && bare.split(" ").length <= 3) return { kind: "price", subject: bare };
  return { kind: "unknown", text: input };
}
