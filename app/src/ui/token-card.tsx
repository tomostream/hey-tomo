import Ionicons from '@expo/vector-icons/Ionicons'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Linking, Pressable, View, useWindowDimensions } from 'react-native'

import { api, type Card } from '@/lib/api'
import { age, pct, usd } from '@/lib/format'
import { C } from '@/lib/theme'
import { Change, Credit, Row, Spark, Stat, T, TokenLogo, s } from './kit'

const TFS = ['1h', '24h', '7d', '30d'] as const

export function TokenCard({ card, causes }: { card: Card; causes?: { text: string }[] }) {
  const { width } = useWindowDimensions()
  const [tf, setTf] = useState<(typeof TFS)[number]>('24h')
  const [copied, setCopied] = useState(false)
  const chart = useQuery({
    queryKey: ['chart', card.pool, tf],
    queryFn: () => api.chart(card.pool, tf).then((r) => r.candles),
    enabled: tf !== '24h',
    staleTime: 60_000,
  })
  const candles = tf === '24h' ? card.candles : (chart.data ?? [])
  const pts = candles.map((c) => c[1])
  const tfChange = pts.length > 1 ? ((pts[pts.length - 1] - pts[0]) / pts[0]) * 100 : null
  const st = card.stock
  const chartW = width - 32 - 32

  const copy = async () => {
    await Clipboard.setStringAsync(card.mint)
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <View style={s.card}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <TokenLogo uri={card.image} symbol={card.symbol} size={44} />
        <View style={{ flex: 1 }}>
          <T din size={22} numberOfLines={1}>
            {card.name}
          </T>
          <T size={12} color={C.mute} numberOfLines={1}>
            {card.symbol} · {card.dex}
            {st?.issuer ? ` · ${st.issuer}` : ''}
          </T>
        </View>
        {st ? (
          <View style={{ borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
            <T bold size={11} color={C.mute}>
              {st.assetType === 'stock' ? 'Tokenized stock' : st.assetType === 'etf' ? 'Tokenized ETF' : 'Tokenized asset'}
            </T>
          </View>
        ) : null}
      </View>

      <Pressable onPress={copy} style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.bg3, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 }}>
        <T size={11.5} color={C.mute} style={{ flex: 1, fontVariant: ['tabular-nums'] }} numberOfLines={1}>
          {card.mint}
        </T>
        <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={16} color={copied ? C.up : C.mute} />
        <Pressable hitSlop={8} onPress={() => Linking.openURL(card.solscan)}>
          <T bold size={11.5} color={C.mustard2}>
            Solscan
          </T>
        </Pressable>
      </Pressable>

      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 14 }}>
        <T din size={40} style={{ letterSpacing: 0.3 }}>
          {usd(card.priceUsd)}
        </T>
        <View style={{ alignItems: 'flex-end', paddingBottom: 6 }}>
          <Change v={tf === '24h' ? card.ch24h : tfChange} size={15} />
          <T size={10.5} color={C.dim}>
            {tf.toUpperCase()}
          </T>
        </View>
      </View>

      <View style={{ marginTop: 8, height: 110, justifyContent: 'center' }}>
        {pts.length > 1 ? <Spark points={pts} width={chartW} height={110} fill /> : <T size={12} color={C.dim}>{chart.isFetching ? 'Loading chart' : 'No trades in this window'}</T>}
      </View>
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
        {TFS.map((t) => (
          <Pressable key={t} onPress={() => setTf(t)} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, backgroundColor: tf === t ? C.bg3 : 'transparent' }}>
            <T bold size={12} color={tf === t ? C.ink : C.dim}>
              {t.toUpperCase()}
            </T>
          </Pressable>
        ))}
      </View>

      {st ? <StockBlock card={card} /> : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 }}>
        <Stat k={card.mcap ? 'Market cap' : 'FDV'} v={usd(card.mcap ?? card.fdv)} />
        <Stat k="Pool liquidity" v={usd(card.liquidity)} />
        <Stat k="24h volume" v={usd(card.vol24h)} />
        <Stat k="1h change" v={pct(card.ch1h)} />
        {card.holders?.count ? <Stat k="Holders" v={card.holders.count.toLocaleString('en-US')} /> : null}
        {card.holders?.top10 != null ? <Stat k="Top 10 hold" v={`${card.holders.top10.toFixed(1)}%`} /> : null}
        <Stat k="Token age" v={age(card.tokenCreatedAt ?? card.poolCreatedAt)} />
        <Stat k="Pool age" v={age(card.poolCreatedAt)} />
      </View>

      <Row
        k="Main pool"
        v={
          <Pressable onPress={() => Linking.openURL(card.poolUrl)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <T bold size={13}>
              {card.dex} · {card.pool.slice(0, 4)}…{card.pool.slice(-4)}
            </T>
            <Ionicons name="open-outline" size={13} color={C.mute} />
          </Pressable>
        }
      />
      {card.flags ? (
        <Row k="Mint and freeze" v={`${card.flags.mintAuthority ? 'Mint on' : 'Mint off'} · ${card.flags.freezeAuthority ? 'Freeze on' : 'Freeze off'}`} vColor={card.flags.mintAuthority || card.flags.freezeAuthority ? C.down : undefined} />
      ) : null}

      {card.links.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          {card.links.map((l) => (
            <Pressable key={l.url} onPress={() => Linking.openURL(l.url)} style={{ borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', gap: 5, alignItems: 'center' }}>
              <Ionicons name={l.label === 'X' ? 'logo-twitter' : l.label === 'Telegram' ? 'paper-plane-outline' : l.label === 'Discord' ? 'logo-discord' : 'globe-outline'} size={13} color={C.mute} />
              <T bold size={12}>
                {l.label}
              </T>
            </Pressable>
          ))}
        </View>
      ) : null}

      {causes?.length ? (
        <View style={{ marginTop: 14 }}>
          <T din size={16}>
            Why it moved
          </T>
          {causes.map((c, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
              <T din size={13} color={C.mustard}>
                {i + 1}
              </T>
              <T size={13} color={C.ink} style={{ flex: 1, lineHeight: 18 }}>
                {c.text}
              </T>
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
        <T size={10.5} color={C.dim}>
          {card.holders?.excludedPools ? 'Holders exclude pools and burn' : ' '}
        </T>
        <Credit />
      </View>
    </View>
  )
}

function StockBlock({ card }: { card: Card }) {
  const st = card.stock!
  return (
    <View style={{ marginTop: 12, backgroundColor: C.bg3, borderRadius: 14, padding: 12, gap: 6 }}>
      {st.tokenizedAvgUsd != null ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T size={12.5} color={C.mute}>
            All tokenized {st.symbol}, average
          </T>
          <T bold size={12.5}>
            {usd(st.tokenizedAvgUsd)}
            {st.spreadVsTokenizedPct != null ? `  ${st.spreadVsTokenizedPct >= 0 ? '+' : ''}${st.spreadVsTokenizedPct.toFixed(2)}%` : ''}
          </T>
        </View>
      ) : null}
      {st.spotUsd != null ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T size={12.5} color={C.mute}>
            Spot {st.symbol}
          </T>
          <T bold size={12.5}>
            {usd(st.spotUsd)}
            {st.premiumVsSpotPct != null ? `  ${st.premiumVsSpotPct >= 0 ? '+' : ''}${st.premiumVsSpotPct.toFixed(2)}%` : ''}
          </T>
        </View>
      ) : null}
      {st.usMarketOpen === false ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 2 }}>
          <Ionicons name="moon-outline" size={14} color={C.mustard} style={{ marginTop: 2 }} />
          <T size={12.5} color={C.ink} style={{ flex: 1, lineHeight: 17 }}>
            US market is closed. {card.symbol} trades around the clock, so it can drift from {st.symbol} until the open.
          </T>
        </View>
      ) : st.usMarketOpen === true ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Ionicons name="sunny-outline" size={14} color={C.up} />
          <T size={12.5}>US market is open.</T>
        </View>
      ) : null}
      {st.alternatives.length ? (
        <T size={11.5} color={C.mute}>
          Also on Solana: {st.alternatives.map((a) => `${a.symbol}${a.issuer ? ` (${a.issuer})` : ''}`).join(', ')}
        </T>
      ) : null}
      {st.eligibility ? (
        <T size={11.5} color={C.dim}>
          {st.eligibility}
        </T>
      ) : null}
    </View>
  )
}
