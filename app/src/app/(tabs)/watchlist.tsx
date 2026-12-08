import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useEffect } from 'react'
import { Alert as RNAlert, Image, Pressable, RefreshControl, ScrollView, Switch, View } from 'react-native'

import { api } from '@/lib/api'
import { checkMoves } from '@/lib/alerts'
import { usd } from '@/lib/format'
import { prefs, usePref, useWatchlist, watchlist } from '@/lib/store'
import { refreshWidget } from '@/widget/task-handler'
import { seedWatchlist } from '@/lib/seed'
import { C } from '@/lib/theme'
import { playLine, speakAnswer } from '@/lib/voice'
import { Header } from '@/ui/header'
import { Change, Credit, T, TokenLogo, s } from '@/ui/kit'

export default function Watchlist() {
  const list = useWatchlist()
  const order = list.slice(0, 3).map((w) => w.mint).join(',')
  useEffect(() => {
    refreshWidget().catch(() => undefined)
  }, [order])
  const alertsOn = usePref(prefs.alertsOn)
  const mints = list.map((w) => w.mint)

  useEffect(() => {
    seedWatchlist()
  }, [])

  const prices = useQuery({ queryKey: ['prices', mints.join(',')], queryFn: () => api.prices(mints), enabled: mints.length > 0, refetchInterval: 60_000 })
  const alerts = useQuery({ queryKey: ['alerts', mints.join(',')], queryFn: () => api.alerts(mints, prefs.alertMove()), enabled: mints.length > 0, refetchInterval: 120_000 })
  const top = alerts.data?.items?.[0]

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
    <Header onHome={() => router.navigate('/')} />
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingTop: 16, paddingHorizontal: 16, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={prices.isFetching} onRefresh={() => { prices.refetch(); alerts.refetch() }} tintColor={C.mustard} />}>
      <T din size={30}>
        Watchlist
      </T>

      {top ? (
        <View style={[s.card, { marginTop: 14 }]}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Image source={require('../../../assets/img/tomo-avatar.jpg')} style={{ width: 40, height: 40, borderRadius: 20 }} />
            <View style={{ flex: 1 }}>
              <T size={11} color={C.mute}>
                Tomo · moving now
              </T>
              <T bold size={14} style={{ lineHeight: 19 }}>
                {top.text}
              </T>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Pressable onPress={() => speakAnswer({ lead: 'heads_up', spoken: top.text })} style={pill}>
              <Ionicons name="play" size={13} color={C.mustard} />
              <T bold size={12}>Listen</T>
            </Pressable>
            <Pressable onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: top.mint } })} style={pill}>
              <T bold size={12}>Why?</T>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 }}>
        <View style={{ flex: 1 }}>
          <T bold size={14}>Move alerts</T>
          <T size={12} color={C.mute}>
            Tomo pings you when a token here moves 5% in an hour, with the reason.
          </T>
        </View>
        <Switch value={alertsOn} onValueChange={(v) => { prefs.setAlertsOn(v); if (v) checkMoves().catch(() => undefined) }} thumbColor={alertsOn ? C.mustard : C.mute} trackColor={{ true: 'rgba(224,168,46,0.35)', false: C.bg3 }} />
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 18, paddingHorizontal: 4 }}>
        <T size={11} color={C.dim}>Token</T>
        <T size={11} color={C.dim}>Price · 1h · 24h</T>
      </View>
      {list.length === 0 ? (
        <T size={13} color={C.mute} style={{ marginTop: 14 }}>
          Say “watch BONK” or tap the star on any token.
        </T>
      ) : null}
      {list.map((w) => {
        const p = prices.data?.items.find((i) => i.mint === w.mint)
        return (
          <Pressable
            key={w.mint}
            onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: w.mint } })}
            onLongPress={() =>
              RNAlert.alert(`Remove ${w.symbol}?`, undefined, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Remove', style: 'destructive', onPress: () => { watchlist.remove(w.mint); playLine('watch_removed') } },
              ])
            }
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line }}
          >
            <TokenLogo uri={p?.image ?? w.image} symbol={w.symbol} size={38} />
            <View style={{ flex: 1 }}>
              <T bold size={15} numberOfLines={1}>{p?.name ?? w.symbol}</T>
              <T size={11.5} color={C.mute}>{w.symbol}{w.held ? ' · Held' : ''}{p?.dex ? ` · ${p.dex}` : ''}</T>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <T din size={17}>{p?.priceUsd != null ? usd(p.priceUsd) : p?.error ? 'No pool' : '…'}</T>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {p?.ch1h == null ? <T size={11.5} color={C.dim}>1h -</T> : <Change v={p.ch1h} size={11.5} />}
                {p?.ch24h == null ? <T size={11.5} color={C.dim}>24h -</T> : <Change v={p.ch24h} size={11.5} />}
              </View>
            </View>
          </Pressable>
        )
      })}
      <Credit style={{ marginTop: 18, alignSelf: 'center' }} />
    </ScrollView>
    </View>
  )
}

const pill = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7 }
