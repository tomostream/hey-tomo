# Hey Tomo

A voice trading app for Solana Mobile. Hold the button, ask about any Solana token or tokenized stock, hear why it moved, then buy, sell or set a stop loss with your own wallet.

- Website and APK: https://heytomo.tomo-ai.fun
- Latest release: https://github.com/tomostream/hey-tomo/releases/latest
- Built for the CoinGecko Long Tail hackathon, Solana Mobile track

<p>
<img src="docs/screens-v1.2/home.png" width="200" alt="Home with trending Solana tokens">
<img src="docs/screens-v1.2/token.png" width="200" alt="Token card with why it moved">
<img src="docs/screens-v1.2/stoploss.png" width="200" alt="Stop loss sheet">
<img src="docs/screens-v1.2/wallet.png" width="200" alt="Wallet tab with holdings and cleanup">
</p>

The v1.2 images in `docs/screens-v1.2` are rendered with headless Chrome from the app's theme, fonts and icons, filled with live data from the worker. The v1.1 images in `docs/screens` are captures from a phone.

## What it does

- **Browse the market.** Home lists Trending, Top gainers, Top losers, New listings, Tokenized stocks, Meme, AI and DeFi, all on Solana. Tap any coin to open its card. The mic stays at the bottom of every screen.
- **Ask by voice or text.** "Why did BONK move?", "How's Tesla stock?", "Buy 0.1 SOL of JUP", "Watch WIF", "What's moving?"
- **Hear the answer.** Tomo reads live pools, trades and holders for the token, then answers in two sentences, out loud. Each answer opens with one of 28 short lines recorded in Tomo's own voice and bundled in the APK (for example "It's up today." or "Here's the tokenized stock."). The live part with names and numbers is read by the phone's text to speech, and the card shows the exact figures. No voice server is involved.
- **Token card.** Logo, full contract address with copy and Solscan link, price, 1h / 24h / 7d / 30d chart, market cap or FDV, liquidity, 24h volume, top pool and DEX, pool age, holders, mint and freeze authority, socials.
- **Tokenized stocks.** Tesla, Nvidia, Apple, gold and more map to their Solana tokens (xStocks and other issuers). The card shows pool liquidity before the trade, the tokenized reference price and premium only when CoinGecko returns one, and a picker when more than one issuer trades the name. Tokenized stocks trade onchain around the clock, so you can buy any time.
- **Talk to the card.** On a token card, "buy 0.1 SOL", "sell half" or "set a stop loss 20% below" all mean that token. "Why is it moving?" answers out loud.
- **Buy with your wallet.** A review sheet with a live Jupiter quote: amount in SOL or USDC, price impact, slippage, route and pool liquidity. The swap is signed in your wallet through Mobile Wallet Adapter and sent to mainnet, with a Solscan link when it lands.
- **Sell.** Sell 25%, 50% or all of a token back to SOL with a live Jupiter quote, signed in your wallet.
- **Stop loss and take profit.** By tap or voice. Orders are Jupiter Trigger orders: the wallet signs a one-time Jupiter login and a deposit, and the open orders list in the Wallet tab can cancel them. Minimum $10, 30 day expiry.
- **Wallet tab.** Reads every SPL and Token-2022 token you hold, prices them, and auto-adds them to the watchlist so move alerts cover what you own, with the reason ("56 buys and 59 sells on PumpSwap"). Likely spam airdrops are flagged and folded away.
- **Cleanup.** Finds empty token accounts, shows the SOL rent you get back before you sign, and closes them in batches.
- **Same-name tokens.** Names resolve mint first: a token you already follow wins, then CoinGecko-listed tokens, then volume. Other tokens with the same name are listed with their mint.
- **Watchlist and alerts.** Live prices for your list. A background task checks it every 15 minutes and sends a local notification when a token moves 5% or more in an hour. No Firebase, no account.
- **Home-screen widget.** A 4x2 widget with an Ask Tomo button and the first three watchlist tokens with price and 24h change. Tap a token to open its card.
- **Account.** Your `.skr` name, Seeker Genesis Token badge and alert perk, SOL balance, total value, and Sign in with Solana, in the Wallet tab.

## How CoinGecko API is used

All market data comes from the CoinGecko API (Analyst plan) through our own Cloudflare Worker, so the key never ships in the APK.

| App feature | CoinGecko endpoints |
|---|---|
| Name or ticker to token | `/onchain/search/pools`, `/coins/{id}` (Solana platform address for stocks) |
| Token card | `/onchain/networks/solana/tokens/{address}`, `/tokens/{address}/info`, `/tokens/{address}/pools` |
| Chart | `/onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` |
| Why it moved | `/onchain/networks/solana/pools/{pool}/trades`, `/pools/{pool}/ohlcv/minute`, `/tokens/{address}/top_holders`, `/coins/top_gainers_losers`, `/coins/categories`, `/onchain/categories/{id}/pools` |
| Watchlist, alerts, what's moving | `/onchain/networks/solana/tokens/{address}/pools`, using the top pool's price and 1h and 24h change |
| Tokenized stocks | `/rwas/list`, `/rwas/{id}?tokenized_market_data=true`, `/onchain/categories/tokenized-stocks/pools` |
| Trending and New lists | `/onchain/networks/solana/trending_pools`, `/onchain/pools/megafilter` (Solana, created in the last 72 hours) |
| Top gainers / losers, Meme, AI, DeFi | `/coins/markets?category=...` with `/coins/list?include_platform=true` to keep native Solana tokens only |
| Wallet holdings and spam flags | `/onchain/networks/solana/tokens/multi/{addresses}?include=top_pools` |

Pool choice matters for long tail tokens, so the worker scores every pool on liquidity, volume and age and uses the strongest one for price and chart. Data is credited with the CoinGecko logo and "Powered by CoinGecko API" on every screen that shows it.

## How Solana Mobile is used

- **Mobile Wallet Adapter** through `@wallet-ui/react-native-kit`: connect, Sign in with Solana, and `signAndSendTransaction` for Jupiter swaps. If the wallet does not hold enough SOL, the app asks the wallet to sign only and says so, so judges can test the full flow with the Fake Wallet.
- **`.skr` names** via `@solana-mobile/skr-domain`.
- **Seeker Genesis Token** check via `@solana-mobile/skr-genesis-token`. Holders get a badge and earlier move alerts (from a 3% move instead of 5%).
- **SKR** is in the default watchlist and can be bought by voice.
- Built on the official `expo-kit-wallet` template from `npx solana-mobile@latest create`.

## Architecture

```
app/      Expo SDK 58 + React Native, native screens (no WebView)
          speech recognition, audio, notifications, background task, MMKV,
          home-screen widget (react-native-android-widget)
dapp-store/ Solana dApp Store listing text, icon, banner and screenshots
worker/   Cloudflare Worker (Hono): CoinGecko proxy, intent parser,
          token resolver, pool picker, answer writer, market lists, holdings and spam
          flags, Jupiter quote and swap build (buy and sell)
site/     Static landing page for heytomo.tomo-ai.fun
```

The worker endpoints are `POST /v1/ask`, `/v1/token/:mint`, `/v1/chart/:pool`, `/v1/resolve`, `/v1/prices`, `/v1/quote`, `POST /v1/swap` (buy and sell), `/v1/alerts`, `/v1/discover?tab=`, and `/v1/holdings?mints=`. `/v1/ask` returns the answer text plus the keys of the Tomo lines to play before and after it.

## What was built from 1 December 2026

Everything in this repo was written for the hackathon, starting 6 December 2026: the app screens, voice flow, stock support, swap flow, alerts, home-screen widget, worker API and site. The market engine in `worker/src/regeck` (CoinGecko client, pool scoring, move evidence) is shared code adapted from our separate project Regeck, which is entered in a different track.

## Setup

Requirements: Node 22, JDK 17, Android SDK 36+, a CoinGecko API key and a Cloudflare account.

### Worker

```bash
cd worker
npm install
cp .env.example .dev.vars           # add COINGECKO_API_KEY
npx wrangler dev                    # local
npx wrangler secret put COINGECKO_API_KEY
npx wrangler deploy                 # production
npm test
```

Create a KV namespace and put its id in `wrangler.jsonc`. Workers AI writes the short answers; without it the worker falls back to a template sentence.

### App

```bash
cd app
npm install
npx expo prebuild -p android
```

Point `src/lib/api.ts` at your worker. For a signed release build, add these to `~/.gradle/gradle.properties` (never to the repo):

```
HEYTOMO_STORE_FILE=/path/to/release.jks
HEYTOMO_STORE_PASSWORD=...
HEYTOMO_KEY_ALIAS=heytomo
HEYTOMO_KEY_PASSWORD=...
```

Then:

```bash
cd android
./gradlew assembleRelease
```

On low memory machines add `--max-workers=2 -Pkotlin.compiler.execution.strategy=in-process`. Without the signing properties the build is debug-signed.

### Try it with the Fake Wallet

Install the [Mock MWA Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/tree/main/android/fakewallet) on the emulator, open Hey Tomo, tap Connect, then ask "Buy 0.05 SOL of BONK". An unfunded wallet gets the review, the quote and a signed transaction that is not sent.

## License

Apache 2.0
