/** Rule-based intent parser. Runs on the server and mirrors the on-device parser in the app. */
export type Intent =
  | { kind: "why"; subject: string }
  | { kind: "price"; subject: string }
  | { kind: "buy"; subject: string; amount: number; unit: "sol" | "usdc" }
  | { kind: "watch"; subject: string }
  | { kind: "movers" }
  | { kind: "unknown"; text: string };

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

  const buy = t.match(/\b(?:buy|ape(?: into)?|get me|grab)\s+(\$\s?)?(\d+(?:\.\d+)?|one|two|three|five|ten|twenty|fifty|hundred|half)\s*(sol|solana|usdc|dollars?|bucks|usd)?\s*(?:of|worth of|in|into)?\s+(.+?)\s*$/);
  if (buy) {
    const amount = Number(buy[2]) || WORD_NUM[buy[2]] || 0;
    const unit = buy[1] || /usdc|dollar|buck|usd/.test(buy[3] ?? "") ? "usdc" : "sol";
    return { kind: "buy", subject: cleanSubject(buy[4]), amount, unit };
  }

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
