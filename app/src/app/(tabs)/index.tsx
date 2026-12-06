import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, Image, ImageBackground, KeyboardAvoidingView, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api, type Answer, type Candidate } from '@/lib/api'
import { usd } from '@/lib/format'
import { history, useHistory, watchlist } from '@/lib/store'
import { useStt } from '@/lib/stt'
import { C, F } from '@/lib/theme'
import { onSpeaking, playLine, speakAnswer, stop as stopVoice } from '@/lib/voice'
import { Button, Change, Credit, T, TokenLogo, s } from '@/ui/kit'
import { ReviewSheet } from '@/ui/review-sheet'
import { TokenCard } from '@/ui/token-card'
import { WalletChip } from '@/ui/wallet-chip'

type Mode = 'idle' | 'listening' | 'thinking' | 'answer' | 'error'

export default function Talk() {
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const [mode, setMode] = useState<Mode>('idle')
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [typing, setTyping] = useState(false)
  const [typed, setTyped] = useState('')
  const [speaking, setSpeaking] = useState(false)
  const [review, setReview] = useState(false)
  const recent = useHistory()
  const greeted = useRef(false)

  useEffect(() => onSpeaking(setSpeaking), [])

  const ask = async (text: string, extra?: { pick?: string }) => {
    stopVoice()
    if (/^\s*(bye|goodbye|good night|thanks|thank you|that's all|that is all)\b/i.test(text)) {
      playLine('bye')
      return
    }
    setQuestion(text)
    setError(null)
    setMode('thinking')
    const checking = setTimeout(() => playLine('checking'), 900)
    try {
      const a = await api.ask(text, extra?.pick ? { pick: extra.pick, intent: answer?.intent } : undefined)
      clearTimeout(checking)
      setAnswer(a)
      setMode('answer')
      if (a.card) {
        history.push({ q: text, mint: a.card.mint, symbol: a.card.symbol, ch24h: a.card.ch24h, at: Date.now() })
        if (a.intent.kind === 'watch') watchlist.add({ mint: a.card.mint, symbol: a.card.symbol, image: a.card.image })
      }
      speakAnswer(a)
    } catch (e: any) {
      clearTimeout(checking)
      const msg = String(e?.message ?? '')
      setMode('error')
      if (/couldn't find|not_found/i.test(msg)) {
        setError(msg)
        playLine('not_found')
      } else if (/name a token/i.test(msg)) {
        setError(msg)
        playLine('no_catch')
      } else {
        setError("I can't reach the market data right now. Try again in a minute.")
        playLine('offline')
      }
    }
  }

  const stt = useStt((t) => ask(t))

  useEffect(() => {
    if (stt.state === 'listening') setMode('listening')
    else if (stt.state === 'error' && mode === 'listening') setMode('idle')
  }, [stt.state])

  const onMicIn = () => {
    stopVoice()
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined)
    if (!greeted.current && mode === 'idle' && !recent.length) {
      greeted.current = true
    }
    stt.start()
  }
  const onMicOut = () => {
    if (stt.state === 'listening') stt.stop()
  }

  const submitTyped = () => {
    const t = typed.trim()
    if (!t) return
    setTyped('')
    setTyping(false)
    ask(t)
  }

  const reset = () => {
    stopVoice()
    setMode('idle')
    setAnswer(null)
    setError(null)
  }

  const heroH = Math.round(height * 0.62)
  const card = answer?.card
  const buyAmount = answer?.intent.kind === 'buy' ? answer.intent.amount : 0.05
  const buyUnit = answer?.intent.kind === 'buy' ? answer.intent.unit : 'sol'

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="height">
      {mode === 'answer' && answer ? (
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 64, paddingHorizontal: 16, paddingBottom: 140 }}>
          <T size={13} color={C.mute} style={{ marginBottom: 10 }}>
            “{question}”
          </T>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
            <Image source={require('../../../assets/img/tomo-avatar.jpg')} style={{ width: 36, height: 36, borderRadius: 18 }} />
            <View style={{ flex: 1 }}>
              <T din size={21} style={{ lineHeight: 25 }}>
                {answer.text}
              </T>
              <Pressable onPress={() => (speaking ? stopVoice() : speakAnswer(answer))} style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 8 }}>
                <Ionicons name={speaking ? 'stop-circle-outline' : 'play-circle-outline'} size={18} color={C.mustard} />
                <T bold size={12.5} color={C.mustard2}>
                  {speaking ? 'Stop' : 'Replay'}
                </T>
              </Pressable>
            </View>
          </View>
          {answer.needsPick && answer.resolved?.candidates.length ? <Picker list={answer.resolved.candidates} onPick={(m) => ask(question, { pick: m })} /> : null}
          {answer.movers?.length ? (
            <View style={[s.card, { marginTop: 14 }]}>
              {answer.movers.map((m) => (
                <Pressable key={m.mint} onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: m.mint } })} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10 }}>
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
        <View style={{ flex: 1 }}>
          <ImageBackground source={require('../../../assets/img/tomo-talk-1080.jpg')} style={{ height: heroH }} resizeMode="cover" imageStyle={{ top: 0 }}>
            <LinearGradient colors={['rgba(16,14,12,0.55)', 'rgba(16,14,12,0)', 'rgba(16,14,12,0)', C.bg]} locations={[0, 0.22, 0.45, 1]} style={{ flex: 1, justifyContent: 'flex-end', paddingHorizontal: 20 }}>
              <T din size={40} style={{ lineHeight: 40 }}>
                {mode === 'error' ? 'Try that again' : 'What moved while you were out?'}
              </T>
            </LinearGradient>
          </ImageBackground>
          <View style={{ paddingHorizontal: 16, marginTop: 14, gap: 8 }}>
            {mode === 'error' && error ? (
              <T size={14} color={C.mute} style={{ paddingHorizontal: 4 }}>
                {error}
              </T>
            ) : null}
            {stt.error && mode !== 'error' ? (
              <T size={13} color={C.mute} style={{ paddingHorizontal: 4 }}>
                {stt.error}
              </T>
            ) : null}
            {[...recent.slice(0, 3), ...SUGGESTIONS.filter((x) => !recent.some((r) => r.q.toLowerCase() === x.q.toLowerCase()))].slice(0, 3).map((h) => (
              <Pressable key={h.q} onPress={() => ask(h.q)} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11 }}>
                <T size={13.5} numberOfLines={1} style={{ flex: 1 }}>
                  {h.q}
                </T>
                {(h as any).ch24h != null ? <Change v={(h as any).ch24h} size={12} /> : <Ionicons name="arrow-forward" size={14} color={C.dim} />}
              </Pressable>
            ))}
          </View>
        </View>
      )}

      <View style={{ position: 'absolute', top: insets.top + 6, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable onPress={reset} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.mustard }} />
          <T din size={22}>
            Hey Tomo
          </T>
        </Pressable>
        <WalletChip />
      </View>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 12, alignItems: 'center' }}>
        {typing ? (
          <View style={{ flexDirection: 'row', gap: 8, marginHorizontal: 16, alignSelf: 'stretch' }}>
            <TextInput
              autoFocus
              value={typed}
              onChangeText={setTyped}
              onSubmitEditing={submitTyped}
              placeholder="Why did BONK pump?"
              placeholderTextColor={C.dim}
              returnKeyType="send"
              style={{ flex: 1, height: 52, borderRadius: 16, backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line, color: C.ink, paddingHorizontal: 14, fontFamily: F.body, fontSize: 15 }}
            />
            <Pressable onPress={submitTyped} style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: C.mustard, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="arrow-up" size={22} color={C.bg} />
            </Pressable>
          </View>
        ) : mode === 'answer' && card ? (
          <View style={{ flexDirection: 'row', gap: 8, marginHorizontal: 16, alignSelf: 'stretch' }}>
            <Pressable onPressIn={onMicIn} onPressOut={onMicOut} style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="mic" size={22} color={C.mustard} />
            </Pressable>
            <Button
              style={{ flex: 1 }}
              label={answer?.needsPick ? 'Pick one above' : `Buy ${card.symbol}`}
              disabled={!!answer?.needsPick}
              onPress={() => {
                playLine('review')
                setReview(true)
              }}
            />
          </View>
        ) : (
          <View style={{ alignItems: 'center', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 28 }}>
              <Pressable onPress={() => setTyping(true)} hitSlop={10} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg2 }}>
                <Ionicons name="keypad-outline" size={18} color={C.mute} />
              </Pressable>
              <Pressable onPressIn={onMicIn} onPressOut={onMicOut} accessibilityLabel="Hold to talk" style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: C.mustard, alignItems: 'center', justifyContent: 'center', borderWidth: 8, borderColor: 'rgba(224,168,46,0.18)' }}>
                <Ionicons name={mode === 'listening' ? 'radio' : 'mic'} size={30} color={C.bg} />
              </Pressable>
              <Pressable onPress={() => playLine('greet')} hitSlop={10} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg2 }}>
                <Ionicons name="volume-medium-outline" size={18} color={C.mute} />
              </Pressable>
            </View>
            <T bold size={12} color={C.mute}>
              {mode === 'listening' ? 'Release to ask' : 'Hold to talk'}
            </T>
          </View>
        )}
      </View>

      {review && card ? <ReviewSheet card={card} initialAmount={buyAmount} initialUnit={buyUnit} onClose={() => setReview(false)} /> : null}
    </KeyboardAvoidingView>
  )
}

const SUGGESTIONS = [{ q: 'Why did BONK move?' }, { q: "How's Tesla stock?" }, { q: "What's moving?" }]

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

function Dots() {
  const v = useRef(new Animated.Value(0)).current
  useEffect(() => {
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1200, easing: Easing.linear, useNativeDriver: true }))
    a.start()
    return () => a.stop()
  }, [v])
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
      {[0, 1, 2].map((i) => (
        <Animated.View key={i} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.mustard, opacity: v.interpolate({ inputRange: [0, (i + 0.5) / 3, 1], outputRange: [0.25, 1, 0.25] }) }} />
      ))}
    </View>
  )
}

function Wave() {
  const v = useRef(new Animated.Value(0)).current
  useEffect(() => {
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }))
    a.start()
    return () => a.stop()
  }, [v])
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
            transform: [{ scaleY: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.2 + ((i * 7) % 5) / 10, 0.5 + ((i * 3) % 6) / 12, 0.2 + ((i * 7) % 5) / 10] }) }],
          }}
        />
      ))}
    </View>
  )
}
