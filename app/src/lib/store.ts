import { createMMKV } from 'react-native-mmkv'
import { useSyncExternalStore } from 'react'

export const storage = createMMKV({ id: 'hey-tomo' })

const listeners = new Set<() => void>()
function emit() {
  listeners.forEach((l) => l())
}
function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

function getJson<T>(key: string, fallback: T): T {
  const raw = storage.getString(key)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}
function setJson(key: string, v: unknown) {
  storage.set(key, JSON.stringify(v))
  emit()
}

export type WatchItem = { mint: string; symbol: string; image?: string | null; held?: boolean }
export type HistoryItem = { q: string; mint?: string; symbol?: string; ch24h?: number; at: number }

let watchCache: WatchItem[] | null = null
let historyCache: HistoryItem[] | null = null

export const watchlist = {
  get(): WatchItem[] {
    return (watchCache ??= getJson<WatchItem[]>('watch', []))
  },
  has(mint: string) {
    return watchlist.get().some((w) => w.mint === mint)
  },
  add(w: WatchItem) {
    if (watchlist.has(w.mint)) return
    watchCache = [...watchlist.get(), w].slice(-30)
    setJson('watch', watchCache)
  },
  remove(mint: string) {
    watchCache = watchlist.get().filter((w) => w.mint !== mint)
    setJson('watch', watchCache)
  },
  seeded: () => storage.getBoolean('watch-seeded') ?? false,
  markSeeded: () => storage.set('watch-seeded', true),
}

export const history = {
  get(): HistoryItem[] {
    return (historyCache ??= getJson<HistoryItem[]>('history', []))
  },
  push(h: HistoryItem) {
    historyCache = [h, ...history.get().filter((x) => x.q.toLowerCase() !== h.q.toLowerCase())].slice(0, 6)
    setJson('history', historyCache)
  },
}

export function useWatchlist() {
  return useSyncExternalStore(subscribe, watchlist.get)
}
export function useHistory() {
  return useSyncExternalStore(subscribe, history.get)
}

export const prefs = {
  /** Seeker Genesis Token holders get move alerts from 3% instead of 5%. Set when the profile sees the token. */
  genesis: () => storage.getBoolean('genesis') ?? false,
  setGenesis: (v: boolean) => {
    storage.set('genesis', v)
    emit()
  },
  alertMove: () => ((storage.getBoolean('genesis') ?? false) ? 3 : 5),
  alertsOn: () => storage.getBoolean('alerts-on') ?? true,
  setAlertsOn: (v: boolean) => {
    storage.set('alerts-on', v)
    emit()
  },
  tomoVoice: () => storage.getBoolean('tomo-voice') ?? true,
  setTomoVoice: (v: boolean) => {
    storage.set('tomo-voice', v)
    emit()
  },
}
export function usePref(get: () => boolean) {
  return useSyncExternalStore(subscribe, get)
}

/** Last time we alerted on a mint, so the background task does not repeat itself within the hour. */
export const alertMemory = {
  last: (mint: string) => storage.getNumber(`alert:${mint}`) ?? 0,
  mark: (mint: string) => storage.set(`alert:${mint}`, Date.now()),
}

/** Held tokens are watched once, automatically. A token the user removes stays removed. */
export const autoWatch = {
  seen: (mint: string) => storage.getBoolean(`auto:${mint}`) ?? false,
  add(items: WatchItem[]) {
    for (const w of items) {
      if (autoWatch.seen(w.mint)) continue
      storage.set(`auto:${w.mint}`, true)
      watchlist.add({ ...w, held: true })
    }
  },
}

/** Mints the user has already heard about or holds, sent with a question so a shared ticker resolves to them. */
export function knownMints(): string[] {
  return [...new Set([...watchlist.get().map((w) => w.mint), ...history.get().map((h) => h.mint).filter((m): m is string => !!m)])].slice(0, 60)
}
