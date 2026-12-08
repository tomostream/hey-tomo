import { Pressable, View } from 'react-native'

import type { Row } from '@/lib/api'
import { usd } from '@/lib/format'
import { C } from '@/lib/theme'
import { T, TokenLogo } from './kit'

/** A coin in a browse list: logo, ticker, one line of context, price and 24h change. */
export function CoinRow({ row, rank, onPress }: { row: Row; rank?: number; onPress: () => void }) {
  const ch = row.ch24h
  const sub = row.issuer ? `${row.name} · ${row.issuer}` : row.mcap ? `${row.name} · MC ${usd(row.mcap)}` : row.name
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 64, opacity: pressed ? 0.7 : 1, borderBottomWidth: 1, borderBottomColor: C.line })}>
      {rank != null ? (
        <T din size={13} color={C.dim} style={{ width: 18, textAlign: 'right' }}>
          {rank}
        </T>
      ) : null}
      <TokenLogo uri={row.image} symbol={row.symbol} size={40} />
      <View style={{ flex: 1 }}>
        <T bold size={15.5} numberOfLines={1}>
          {row.symbol}
        </T>
        <T size={12} color={C.mute} numberOfLines={1}>
          {sub}
        </T>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <T din size={17}>{usd(row.priceUsd)}</T>
        <View style={{ minWidth: 64, alignItems: 'center', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: ch == null ? C.bg3 : ch >= 0 ? 'rgba(127,192,138,0.16)' : 'rgba(224,122,95,0.16)' }}>
          <T bold size={12} color={ch == null ? C.dim : ch >= 0 ? C.up : C.down}>
            {ch == null ? '-' : `${ch >= 0 ? '+' : ''}${ch.toFixed(Math.abs(ch) < 10 ? 2 : 1)}%`}
          </T>
        </View>
      </View>
    </Pressable>
  )
}
