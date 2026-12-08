import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Animated, Easing, Image, ImageBackground, KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from 'react-native'

import { api, type Answer, type Candidate, type Lookalike, type Tab } from '@/lib/api'
import { short, usd } from '@/lib/format'
import { useHistory } from '@/lib/store'
import { C, F } from '@/lib/theme'
import { useAsk } from '@/lib/use-ask'
import { onSpeaking, playLine, speakAnswer, stop as stopVoice } from '@/lib/voice'
import { CoinRow } from '@/ui/coin-row'
import { Header } from '@/ui/header'
import { Button, Change, Credit, T, s } from '@/ui/kit'
import { Mic } from '@/ui/mic'
import { OrderSheet } from '@/ui/order-sheet'
import { ReviewSheet } from '@/ui/review-sheet'
import { SellSheet } from '@/ui/sell-sheet'
import { TokenCard } from '@/ui/token-card'

const TABS: { id: Tab; label: string }[] = [
  { id: 'trending', label: 'Trending' },
  { id: 'gainers', label: 'Top gainers' },
  { id: 'losers', label: 'Top losers' },
  { id: 'new', label: 'New' },
  { id: 'stocks', label: 'Stocks' },
  { id: 'meme', label: 'Meme' },
  { id: 'ai', label: 'AI' },
  { id: 'defi', label: 'DeFi' },
]
const SUGGESTIONS = [{ q: 'Why did BONK move?' }, { q: "How's Tesla stock?" }, { q: "What's moving?" }]

type Sheet = { kind: 'buy' } | { kind: 'sell'; pct: number | null } | { kind: 'order'; side: 'sl' | 'tp'; pct: number | null; price: number | null } | null

export default function Home() {
  const [typing, setTyping] = useState(false)
  const [typed, setTyped] = useState('')
  const [speaking, setSpeaking] = useState(false)
  const [sheet, setSheet] = useState<Sheet>(null)
  const [tab, setTab] = useState<Tab>('trending')
  const recent = useHistory()

  const onAnswer = (a: Answer) => {
    const i = a.intent
    if (i.kind === 'sell' && a.card) setSheet({ kind: 'sell', pct: i.pct })
    else if (i.kind === 'order' && a.card) setSheet({ kind: 'order', side: i.side, pct: i.pct, price: i.priceUsd })
    else if (i.kind === 'wallet' || i.kind === 'cleanup' || i.kind === 'orders') router.push({ pathname: '/wallet', params: { focus: i.kind } })
  }
  const v = useAsk({ onAnswer })
  const { mode, answer, question, error, stt } = v

  useEffect(() => onSpeaking(setSpeaking), [])

  const list = useQuery({ queryKey: ['discover', tab], queryFn: () => api.discover(tab), staleTime: 60_000, refetchInterval: 120_000 })

  const submitTyped = () => {
    const t = typed.trim()
    if (!t) return
    setTyped('')
    setTyping(false)
    v.ask(t)
  }

  const card = mode === 'answer' ? answer?.card : null
  const buyAmount = answer?.intent.kind === 'buy' ? answer.intent.amount : 0.05
  const buyUnit = answer?.intent.kind === 'buy' ? answer.intent.unit : 'sol'

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="height">
      <Header onHome={v.reset} />

      {mode === 'answer' && answer ? (
        <ScrollView contentContainerStyle={{ paddingTop: 12, paddingHorizontal: 16, paddingBottom: 150 }}>
          <Pressable onPress={v.reset} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginBottom: 10, minHeight: 32 }}>
            <Ionicons name="chevron-back" size={16} color={C.mute} />
            <T bold size={12.5} color={C.mute}>
              Markets
            </T>
          </Pressable>
          <T size={13} color={C.mute} style={{ marginBottom: 10 }}>
            “{question}”
          </T>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
            <Image source={require('../../../assets/img/tomo-avatar.jpg')} style={{ width: 36, height: 36, borderRadius: 18 }} />
            <View style={{ flex: 1 }}>
              <T din size={21} style={{ lineHeight: 25 }}>
                {answer.text}
              </T>
              <Pressable onPress={() => (speaking ? stopVoice() : speakAnswer(answer))} hitSlop={8} style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 8, minHeight: 32 }}>
                <Ionicons name={speaking ? 'stop-circle-outline' : 'play-circle-outline'} size={18} color={C.mustard} />
                <T bold size={12.5} color={C.mustard2}>
                  {speaking ? 'Stop' : 'Replay'}
                </T>
              </Pressable>
            </View>
          </View>
          {answer.needsPick && answer.resolved?.candidates.length ? <Picker list={answer.resolved.candidates} onPick={(m) => v.ask(question, { pick: m })} /> : null}
          {answer.movers?.length ? (
            <View style={[s.card, { marginTop: 14 }]}>
              {answer.movers.map((m) => (
                <Pressable key={m.mint} onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: m.mint } })} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12 }}>
                  <T bold>{m.symbol}</T>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <T size={13}>{usd(m.priceUsd)}</T>
                    <Change v={m.ch1h} />
                  </View>
                </Pressable>
              ))}
              <Credit style={{ marginTop: 8, alignSelf: 'center' }} />
            </View>
          ) : null}
          {card ? (
            <View style={{ marginTop: 16 }}>
              <TokenCard card={card} causes={answer.causes} />
            </View>
          ) : null}
          {card && answer.resolved?.others?.length ? <Others symbol={card.symbol} list={answer.resolved.others} onPick={(m) => v.ask(question, { pick: m })} /> : null}
        </ScrollView>
      ) : mode === 'thinking' ? (
        <ImageBackground source={require('../../../assets/img/tomo-talk-1080.jpg')} style={{ flex: 1 }} imageStyle={{ opacity: 0.55 }} resizeMode="cover">
          <LinearGradient colors={['rgba(16,14,12,0.4)', 'rgba(16,14,12,0.2)', C.bg]} style={{ flex: 1, justifyContent: 'flex-end', padding: 24, paddingBottom: 170 }}>
            <T size={13} color={C.mute}>
              “{question}”
            </T>
            <T din size={34} style={{ marginTop: 8 }}>
              Checking the pools
            </T>
            <Dots />
          </LinearGradient>
        </ImageBackground>
      ) : mode === 'listening' ? (
        <ImageBackground source={require('../../../assets/img/tomo-listen.jpg')} style={{ flex: 1 }} resizeMode="cover">
          <LinearGradient colors={['rgba(16,14,12,0.35)', 'rgba(16,14,12,0)', C.bg]} locations={[0, 0.3, 0.85]} style={{ flex: 1, justifyContent: 'flex-end', padding: 24, paddingBottom: 170 }}>
            <T size={12} color={C.mute}>
              You
            </T>
            <T din size={30} style={{ marginTop: 6, lineHeight: 34 }}>
              {stt.partial || 'Listening…'}
            </T>
            <Wave />
          </LinearGradient>
        </ImageBackground>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 160 }} stickyHeaderIndices={[2]}>
          <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
            <ImageBackground source={require('../../../assets/img/tomo-talk-1080.jpg')} style={{ height: 196, borderRadius: 22, overflow: 'hidden' }} imageStyle={{ borderRadius: 22 }} resizeMode="cover">
              <LinearGradient colors={['rgba(16,14,12,0)', 'rgba(16,14,12,0.15)', 'rgba(16,14,12,0.92)']} locations={[0, 0.45, 1]} style={{ flex: 1, justifyContent: 'flex-end', padding: 16 }}>
                <T din size={30} style={{ lineHeight: 31 }}>
                  What moved while you were out?
                </T>
              </LinearGradient>
            </ImageBackground>
          </View>
          <View style={{ paddingHorizontal: 16, marginTop: 12, gap: 8 }}>
            {mode === 'error' && error ? <Notice text={error} onRetry={() => v.ask(question)} /> : null}
            {stt.error && mode !== 'error' ? <Notice text={stt.error} /> : null}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {[...recent.slice(0, 3), ...SUGGESTIONS.filter((x) => !recent.some((r) => r.q.toLowerCase() === x.q.toLowerCase()))].slice(0, 4).map((h) => (
                <Pressable key={h.q} onPress={() => v.ask(h.q)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 12, height: 40 }}>
                  <Ionicons name="chatbubble-ellipses-outline" size={14} color={C.mustard} />
                  <T size={13} numberOfLines={1}>
                    {h.q}
                  </T>
                </Pressable>
              ))}
            </ScrollView>
          </View>
          <View style={{ backgroundColor: C.bg, paddingTop: 14, paddingBottom: 6 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
              {TABS.map((t) => (
                <Pressable key={t.id} onPress={() => setTab(t.id)} style={{ height: 40, paddingHorizontal: 14, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === t.id ? C.ink : C.bg2, borderWidth: 1, borderColor: tab === t.id ? C.ink : C.line }}>
                  <T bold size={13.5} color={tab === t.id ? C.bg : C.ink}>
                    {t.label}
                  </T>
                </Pressable>
              ))}
            </ScrollView>
          </View>
          <View style={{ paddingHorizontal: 16 }}>
            {list.isLoading ? <ActivityIndicator color={C.mustard} style={{ marginTop: 30 }} /> : null}
            {list.error ? <Notice text="The market lists are not loading right now." onRetry={() => list.refetch()} /> : null}
            {list.data?.items.map((r, i) => <CoinRow key={r.mint} row={r} rank={i + 1} onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: r.mint } })} />)}
            {list.data && !list.data.items.length ? (
              <T size={13} color={C.mute} style={{ marginTop: 16 }}>
                Nothing here right now.
              </T>
            ) : null}
            <Credit style={{ marginTop: 18, alignSelf: 'center' }} />
          </View>
        </ScrollView>
      )}

      <LinearGradient pointerEvents="none" colors={['rgba(16,14,12,0)', C.bg]} locations={[0, 0.55]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 150 }} />
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 12, alignItems: 'center' }}>
        {typing ? (
          <View style={{ flexDirection: 'row', gap: 8, marginHorizontal: 16, alignSelf: 'stretch' }}>
            <TextInput
              autoFocus
              value={typed}
              onChangeText={setTyped}
              onSubmitEditing={submitTyped}
              onBlur={() => !typed && setTyping(false)}
              placeholder="Why did BONK pump?"
              placeholderTextColor={C.dim}
              returnKeyType="send"
              style={{ flex: 1, height: 52, borderRadius: 16, backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line, color: C.ink, paddingHorizontal: 14, fontFamily: F.body, fontSize: 15 }}
            />
            <Pressable onPress={submitTyped} style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: C.mustard, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="arrow-up" size={22} color={C.bg} />
            </Pressable>
          </View>
        ) : card ? (
          <View style={{ flexDirection: 'row', gap: 8, marginHorizontal: 16, alignSelf: 'stretch', alignItems: 'center' }}>
            <Mic size={56} listening={mode === 'listening'} onIn={v.micIn} onOut={v.micOut} />
            <Button style={{ flex: 1 }} kind="ghost" label="Sell" onPress={() => setSheet({ kind: 'sell', pct: null })} />
            <Button
              style={{ flex: 1.4 }}
              label={answer?.needsPick ? 'Pick one above' : `Buy ${card.symbol}`}
              disabled={!!answer?.needsPick}
              onPress={() => {
                playLine('review')
                setSheet({ kind: 'buy' })
              }}
            />
          </View>
        ) : (
          <View style={{ alignItems: 'center', gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 28 }}>
              <Round icon="keypad-outline" label="Type a question" onPress={() => setTyping(true)} />
              <Mic listening={mode === 'listening'} onIn={v.micIn} onOut={v.micOut} />
              <Round icon="volume-medium-outline" label="Hear Tomo" onPress={() => playLine('greet')} />
            </View>
            <T bold size={12} color={C.mute}>
              {mode === 'listening' ? 'Release to ask' : 'Hold to talk'}
            </T>
          </View>
        )}
      </View>

      {sheet?.kind === 'buy' && card ? <ReviewSheet card={card} initialAmount={buyAmount} initialUnit={buyUnit} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === 'sell' && card ? <SellSheet card={card} initialPct={sheet.pct} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === 'order' && card ? <OrderSheet card={card} initialSide={sheet.side} initialPct={sheet.pct} initialPrice={sheet.price} onClose={() => setSheet(null)} /> : null}
    </KeyboardAvoidingView>
  )
}

function Round({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityLabel={label} style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg2 }}>
      <Ionicons name={icon} size={19} color={C.mute} />
    </Pressable>
  )
}

function Notice({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(224,122,95,0.10)', borderWidth: 1, borderColor: 'rgba(224,122,95,0.35)', borderRadius: 14, padding: 12 }}>
      <Ionicons name="alert-circle-outline" size={18} color={C.down} />
      <T size={13} style={{ flex: 1, lineHeight: 18 }}>
        {text}
      </T>
      {onRetry ? (
        <Pressable onPress={onRetry} hitSlop={8} style={{ minHeight: 32, justifyContent: 'center' }}>
          <T bold size={12.5} color={C.mustard2}>
            Retry
          </T>
        </Pressable>
      ) : null}
    </View>
  )
}

function Picker({ list, onPick }: { list: Candidate[]; onPick: (mint: string) => void }) {
  return (
    <View style={{ marginTop: 14, gap: 8 }}>
      {list.slice(0, 4).map((c) => (
        <Pressable key={c.mint} onPress={() => onPick(c.mint)} style={[s.card, { padding: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
          <View style={{ flex: 1 }}>
            <T bold>
              {c.symbol}
              {c.issuer ? ` · ${c.issuer}` : ''}
            </T>
            <T size={11.5} color={C.mute}>
              {c.dex} · liquidity {usd(c.liquidity)} · 24h vol {usd(c.vol24h)}
            </T>
          </View>
          <Ionicons name="chevron-forward" size={18} color={C.mute} />
        </Pressable>
      ))}
    </View>
  )
}

/** Other live tokens with the same ticker. The answer above is one exact mint; these are the rest. */
function Others({ symbol, list, onPick }: { symbol: string; list: Lookalike[]; onPick: (mint: string) => void }) {
  return (
    <View style={[s.card, { marginTop: 12 }]}>
      <T bold size={14}>
        Other tokens named {symbol}
      </T>
      {list.map((o) => (
        <Pressable key={o.mint} onPress={() => onPick(o.mint)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, minHeight: 48, borderTopWidth: 1, borderTopColor: C.line, marginTop: 6 }}>
          <View style={{ flex: 1 }}>
            <T size={12.5} style={{ fontVariant: ['tabular-nums'] }}>
              {short(o.mint, 6)}
            </T>
            <T size={11.5} color={C.mute}>
              {o.name} · 24h vol {usd(o.vol24h)}
              {o.listed ? ' · on CoinGecko' : ''}
            </T>
          </View>
          <Ionicons name="chevron-forward" size={16} color={C.mute} />
        </Pressable>
      ))}
    </View>
  )
}

function Dots() {
  const a = useRef(new Animated.Value(0)).current
  useEffect(() => {
    const l = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1200, easing: Easing.linear, useNativeDriver: true }))
    l.start()
    return () => l.stop()
  }, [a])
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
      {[0, 1, 2].map((i) => (
        <Animated.View key={i} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.mustard, opacity: a.interpolate({ inputRange: [0, (i + 0.5) / 3, 1], outputRange: [0.25, 1, 0.25] }) }} />
      ))}
    </View>
  )
}

function Wave() {
  const a = useRef(new Animated.Value(0)).current
  useEffect(() => {
    const l = Animated.loop(Animated.timing(a, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }))
    l.start()
    return () => l.stop()
  }, [a])
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 48, marginTop: 18 }}>
      {Array.from({ length: 28 }).map((_, i) => (
        <Animated.View
          key={i}
          style={{
            width: 4,
            height: 40,
            borderRadius: 2,
            backgroundColor: i % 5 === 0 ? C.mustard2 : C.mustard,
            transform: [{ scaleY: a.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.2 + ((i * 7) % 5) / 10, 0.5 + ((i * 3) % 6) / 12, 0.2 + ((i * 7) % 5) / 10] }) }],
          }}
        />
      ))}
    </View>
  )
}
