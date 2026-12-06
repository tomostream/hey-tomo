export interface Env {
  KV: KVNamespace;
  AI?: Ai;
  /** CoinGecko Pro API key. Worker secret only, never shipped in the app. */
  COINGECKO_API_KEY?: string;
  /** Tomo Voice engine base URL (Hugging Face Space). Unset until the Space is live. */
  TOMO_VOICE_URL?: string;
  /** Read token for a private Space. Worker secret only. */
  TOMO_VOICE_KEY?: string;
}

export class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message ?? code);
  }
}
