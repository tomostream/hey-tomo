import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Image, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api, type Answer } from '@/lib/api'
import { amount as fmtAmount, usd } from '@/lib/format'
import { useWatchlist, watchlist } from '@/lib/store'
import { C } from '@/lib/theme'
import { balanceOf, tokenAccounts } from '@/lib/tokens'
import { useAsk } from '@/lib/use-ask'
import { onSpeaking, playLine, speakAnswer, stop as stopVoice } from '@/lib/voice'
import { Button, T, s } from '@/ui/kit'
import { Mic } from '@/ui/mic'
import { OrderSheet } from '@/ui/order-sheet'
import { ReviewSheet } from '@/ui/review-sheet'
import { SellSheet } from '@/ui/sell-sheet'
import { TokenCard } from '@/ui/token-card'

type Sheet =
  | { kind: 'buy'; amount: number; unit: 'sol' | 'usdc' }
  | { kind: 'sell'; pct: number | null }
  | { kind: 'order'; side: 'sl' | 'tp'; pct: number | null; price: number | null }
  | null

export default function TokenScreen() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
  const insets = useSafeAreaInsets()
  const list = useWatchlist()
  const wallet = useMobileWallet()
  const owner = wallet.account?.address
  const q = useQuery({ queryKey: ['token', mint], queryFn: () => api.token(mint!), enabled: !!mint })
  const accs = useQuery({ queryKey: ['accounts', owner], queryFn: () => tokenAccounts(owner!), enabled: !!owner, staleTime: 15_000 })
  const held = accs.data && mint ? balanceOf(accs.data, mint) : null
  const [sheet, setSheet] = useState<Sheet>(null)
  const [speaking, setSpeaking] = useState(false)
  const watching = list.some((w) => w.mint === mint)

  useEffect(() => onSpeaking(setSpeaking), [])

  // Voice on a token card acts on this token: "buy 0.1 SOL", "sell half", "set stop loss 20%", "why is it moving".
  const onAnswer = (a: Answer) => {
    const i = a.intent
    if (a.card && a.card.mint !== mint && i.kind !== 'sell' && i.kind !== 'order' && i.kind !== 'buy') {
      router.push({ pathname: '/token/[mint]', params: { mint: a.card.mint } })
      return
    }
    if (i.kind === 'buy' && !a.needsPick) setSheet({ kind: 'buy', amount: i.amount || 0.05, unit: i.unit })
    else if (i.kind === 'sell') setSheet({ kind: 'sell', pct: i.pct })
    else if (i.kind === 'order') setSheet({ kind: 'order', side: i.side, pct: i.pct, price: i.priceUsd })
    else if (i.kind === 'wallet' || i.kind === 'cleanup' || i.kind === 'orders') router.push({ pathname: '/wallet', params: { focus: i.kind } })
  }
  const v = useAsk({ context: mint, onAnswer })
  const why = v.answer && v.answer.intent.kind === 'why' && v.answer.card?.mint === mint ? v.answer : null
  const reply = v.mode === 'answer' && v.answer && !why && v.answer.card?.mint === mint ? v.answer : null
  const card = (v.answer?.card?.mint === mint ? v.answer?.card : null) ?? q.data

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ paddingTop: insets.top, backgroundColor: C.bg, borderBottomWidth: 1, borderBottomColor: C.line, zIndex: 10 }}>
        <View style={{ height: 56, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressable onPress={() => router.back()} hitSlop={10} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={24} color={C.ink} />
          </Pressable>
          <T din size={20} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>
            {card?.symbol ?? ''}
          </T>
          {card ? (
            <Pressable
              hitSlop={10}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
              accessibilityLabel={watching ? 'Remove from watchlist' : 'Add to watchlist'}
              onPress={() => {
                if (watching) {
                  watchlist.remove(card.mint)
                  playLine('watch_removed')
                } else {
                  watchlist.add({ mint: card.mint, symbol: card.symbol, image: card.image })
                  playLine('watch_added')
                }
              }}
            >
              <Ionicons name={watching ? 'star' : 'star-outline'} size={22} color={watching ? C.mustard : C.ink} />
            </Pressable>
          ) : (
            <View style={{ width: 44 }} />
          )}
        </View>
      </View>

      {q.isLoading ? <ActivityIndicator color={C.mustard} style={{ marginTop: 60 }} /> : null}
      {q.error && !card ? (
        <T color={C.mute} style={{ margin: 20 }}>
          {String((q.error as Error).message)}
        </T>
      ) : null}
      {card ? (
        <>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 130 }}>
            {v.mode === 'listening' || v.mode === 'thinking' ? (
              <View style={[s.card, { marginBottom: 12, flexDirection: 'row', gap: 10, alignItems: 'center' }]}>
                <ActivityIndicator color={C.mustard} />
                <T size={14} style={{ flex: 1 }} numberOfLines={2}>
                  {v.mode === 'listening' ? v.stt.partial || 'Listening…' : `“${v.question}”`}
                </T>
              </View>
            ) : null}
            {v.mode === 'error' && v.error ? (
              <View style={{ marginBottom: 12, flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: 'rgba(224,122,95,0.10)', borderWidth: 1, borderColor: 'rgba(224,122,95,0.35)', borderRadius: 14, padding: 12 }}>
                <Ionicons name="alert-circle-outline" size={18} color={C.down} />
                <T size={13} style={{ flex: 1 }}>
                  {v.error}
                </T>
              </View>
            ) : null}
            {reply ? <TomoSays text={reply.text} speaking={speaking} onReplay={() => (speaking ? stopVoice() : speakAnswer(reply))} /> : null}
            <TokenCard card={card} causes={why?.causes} />
            {why ? (
              <TomoSays text={why.text} speaking={speaking} onReplay={() => (speaking ? stopVoice() : speakAnswer(why))} style={{ marginTop: 12 }} />
            ) : (
              <Button
                style={{ marginTop: 12 }}
                kind="ghost"
                icon="sparkles-outline"
                label={v.mode === 'thinking' ? 'Checking the pools' : 'Why is it moving?'}
                disabled={v.mode === 'thinking'}
                onPress={() => v.ask('why is it moving')}
              />
            )}
            {held && held.raw > 0n ? (
              <View style={[s.card, { marginTop: 12 }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <T bold size={14}>
                    You hold {fmtAmount(held.ui)} {card.symbol}
                  </T>
                  <T din size={16}>
                    {card.priceUsd ? usd(held.ui * card.priceUsd) : '-'}
                  </T>
                </View>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <Button style={{ flex: 1 }} kind="ghost" icon="shield-outline" label="Stop loss" onPress={() => setSheet({ kind: 'order', side: 'sl', pct: null, price: null })} />
                  <Button style={{ flex: 1 }} kind="ghost" icon="trending-up-outline" label="Take profit" onPress={() => setSheet({ kind: 'order', side: 'tp', pct: null, price: null })} />
                </View>
              </View>
            ) : null}
          </ScrollView>
          <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 12, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Mic size={56} listening={v.mode === 'listening'} onIn={v.micIn} onOut={v.micOut} />
            <Button style={{ flex: 1 }} kind="ghost" label="Sell" onPress={() => setSheet({ kind: 'sell', pct: null })} />
            <Button
              style={{ flex: 1.4 }}
              label={`Buy ${card.symbol}`}
              onPress={() => {
                playLine('review')
                setSheet({ kind: 'buy', amount: 0.05, unit: 'sol' })
              }}
            />
          </View>
          {sheet?.kind === 'buy' ? <ReviewSheet card={card} initialAmount={sheet.amount} initialUnit={sheet.unit} onClose={() => setSheet(null)} /> : null}
          {sheet?.kind === 'sell' ? <SellSheet card={card} initialPct={sheet.pct} onClose={() => setSheet(null)} /> : null}
          {sheet?.kind === 'order' ? <OrderSheet card={card} initialSide={sheet.side} initialPct={sheet.pct} initialPrice={sheet.price} onClose={() => setSheet(null)} /> : null}
        </>
      ) : null}
    </View>
  )
}

function TomoSays({ text, speaking, onReplay, style }: { text: string; speaking: boolean; onReplay: () => void; style?: object }) {
  return (
    <View style={[s.card, { flexDirection: 'row', gap: 12, alignItems: 'flex-start', marginBottom: 12 }, style]}>
      <Image source={require('../../../assets/img/tomo-avatar.jpg')} style={{ width: 36, height: 36, borderRadius: 18 }} />
      <View style={{ flex: 1 }}>
        <T size={15} style={{ lineHeight: 21 }}>
          {text}
        </T>
        <Pressable onPress={onReplay} hitSlop={8} style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 8, minHeight: 32 }}>
          <Ionicons name={speaking ? 'stop-circle-outline' : 'play-circle-outline'} size={18} color={C.mustard} />
          <T bold size={12.5} color={C.mustard2}>
            {speaking ? 'Stop' : 'Replay'}
          </T>
        </Pressable>
      </View>
    </View>
  )
}
