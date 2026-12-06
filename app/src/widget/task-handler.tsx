import React from 'react'
import type { WidgetTaskHandlerProps } from 'react-native-android-widget'
import { requestWidgetUpdate } from 'react-native-android-widget'

import { api } from '@/lib/api'
import { seedWatchlist } from '@/lib/seed'
import { storage, watchlist } from '@/lib/store'

import { WatchWidget, type WidgetRow } from './watch-widget'

const CACHE = 'widget-rows'

function cached(): WidgetRow[] {
  try {
    return JSON.parse(storage.getString(CACHE) ?? '[]')
  } catch {
    return []
  }
}

/** Fetch live prices for the first three watchlist tokens and keep the last good set for offline renders. */
export async function freshRows(): Promise<WidgetRow[]> {
  await seedWatchlist()
  const list = watchlist.get().slice(0, 3)
  if (!list.length) return []
  try {
    const { items } = await api.prices(list.map((w) => w.mint))
    const rows = items.filter((i: any) => !i.error).map((i) => ({ mint: i.mint, symbol: i.symbol ?? '', priceUsd: i.priceUsd, ch1h: i.ch1h, ch24h: i.ch24h }))
    if (rows.length) storage.set(CACHE, JSON.stringify(rows))
    return rows.length ? rows : cached()
  } catch {
    return cached()
  }
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      props.renderWidget(<WatchWidget rows={cached()} />)
      props.renderWidget(<WatchWidget rows={await freshRows()} />)
      break
    default:
      break
  }
}

/** Called from the app and the background move check so the widget follows the watchlist. */
export async function refreshWidget() {
  const rows = await freshRows()
  await requestWidgetUpdate({ widgetName: 'Watch', renderWidget: () => <WatchWidget rows={rows} /> }).catch(() => undefined)
}
