import { api } from './api'
import { watchlist } from './store'

let running: Promise<void> | null = null

/** First run: fill the watchlist with the default tokens (BONK, WIF, JUP, SKR, TOMO) once. */
export function seedWatchlist(): Promise<void> {
  if (watchlist.seeded()) return Promise.resolve()
  running ??= api
    .defaults()
    .then(async (d) => {
      const { items } = await api.prices(d.watchlist)
      items.filter((i) => !i.error && i.symbol).forEach((i) => watchlist.add({ mint: i.mint, symbol: i.symbol!, image: i.image }))
      watchlist.markSeeded()
    })
    .catch(() => undefined)
    .finally(() => {
      running = null
    })
  return running
}
