'use no memo'
import React from 'react'
import { FlexWidget, SvgWidget, TextWidget } from 'react-native-android-widget'

import type { PriceRow } from '@/lib/api'
import { pct, usd } from '@/lib/format'
import { C as THEME } from '@/lib/theme'

const C = THEME as Record<keyof typeof THEME, `#${string}`>

const MIC = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#100E0C" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`

export type WidgetRow = Pick<PriceRow, 'mint' | 'symbol' | 'priceUsd' | 'ch1h' | 'ch24h'>

/** Home-screen widget: hold-to-talk shortcut plus the first three watchlist tokens. */
export function WatchWidget({ rows }: { rows: WidgetRow[] }) {
  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: C.bg,
        borderRadius: 22,
        padding: 12,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{ uri: 'heytomo:///' }}
        style={{ width: 84, height: 'match_parent', alignItems: 'center', justifyContent: 'center' }}
      >
        <FlexWidget
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            backgroundColor: C.mustard,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <SvgWidget svg={MIC} style={{ width: 26, height: 26 }} />
        </FlexWidget>
        <TextWidget text="Ask Tomo" style={{ fontSize: 13, color: C.ink, fontFamily: 'dinish-cn-900', marginTop: 8 }} />
      </FlexWidget>
      <FlexWidget style={{ flex: 1, height: 'match_parent', marginLeft: 8, justifyContent: 'space-between' }}>
        {rows.length ? (
          <FlexWidget style={{ flex: 1, width: 'match_parent', justifyContent: 'space-around' }}>
            {rows.slice(0, 3).map((r) => (
              <FlexWidget
                key={r.mint}
                clickAction="OPEN_URI"
                clickActionData={{ uri: `heytomo:///token/${r.mint}` }}
                style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', paddingVertical: 3 }}
              >
                <FlexWidget style={{ flex: 1 }}>
                  <TextWidget
                    text={r.symbol ?? ''}
                    maxLines={1}
                    truncate="END"
                    style={{ fontSize: 16, color: C.ink, fontFamily: 'heros-700' }}
                  />
                </FlexWidget>
                <TextWidget
                  text={usd(r.priceUsd)}
                  style={{ fontSize: 15, color: C.ink, fontFamily: 'heros-400', marginRight: 10 }}
                />
                <TextWidget
                  text={pct(r.ch24h)}
                  style={{ fontSize: 15, color: (r.ch24h ?? 0) >= 0 ? C.up : C.down, fontFamily: 'heros-700' }}
                />
              </FlexWidget>
            ))}
          </FlexWidget>
        ) : (
          <TextWidget
            text="Add tokens to your watchlist in Hey Tomo."
            style={{ fontSize: 13, color: C.mute, fontFamily: 'heros-400' }}
          />
        )}
        <TextWidget
          text="Powered by CoinGecko API · 24h"
          style={{ fontSize: 10, color: C.dim, fontFamily: 'heros-400' }}
        />
      </FlexWidget>
    </FlexWidget>
  )
}
