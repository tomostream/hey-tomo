import { useEffect, useRef, useState } from 'react'

import { api, type Answer } from './api'
import { history, knownMints, watchlist } from './store'
import { useStt } from './stt'
import { playLine, speakAnswer, stop as stopVoice } from './voice'

export type Mode = 'idle' | 'listening' | 'thinking' | 'answer' | 'error'

const BYE = /^\s*(bye|goodbye|good night|thanks|thank you|that's all|that is all)\b/i

/**
 * One voice or typed question to Tomo. `context` is the token card on screen, so "buy 0.1 SOL",
 * "sell half" or "why is it moving" act on that token.
 */
export function useAsk(opts: { context?: string | null; onAnswer?: (a: Answer, text: string) => void } = {}) {
  const [mode, setMode] = useState<Mode>('idle')
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [error, setError] = useState<string | null>(null)
  const onAnswer = useRef(opts.onAnswer)
  onAnswer.current = opts.onAnswer
  const context = useRef(opts.context)
  context.current = opts.context

  const ask = async (text: string, extra?: { pick?: string }) => {
    stopVoice()
    if (BYE.test(text)) {
      playLine('bye')
      return
    }
    setQuestion(text)
    setError(null)
    setMode('thinking')
    const checking = setTimeout(() => playLine('checking'), 900)
    try {
      const a = await api.ask(text, {
        ...(extra?.pick ? { pick: extra.pick, intent: answer?.intent } : {}),
        ...(context.current ? { context: { mint: context.current } } : {}),
        known: knownMints(),
      })
      clearTimeout(checking)
      setAnswer(a)
      setMode('answer')
      if (a.card) {
        history.push({ q: text, mint: a.card.mint, symbol: a.card.symbol, ch24h: a.card.ch24h, at: Date.now() })
        if (a.intent.kind === 'watch') watchlist.add({ mint: a.card.mint, symbol: a.card.symbol, image: a.card.image })
      }
      speakAnswer(a)
      onAnswer.current?.(a, text)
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
    else if (stt.state === 'error') setMode((m) => (m === 'listening' ? 'idle' : m))
  }, [stt.state])

  const micIn = () => {
    stopVoice()
    stt.clearError()
    stt.start()
  }
  const micOut = () => {
    if (stt.state === 'listening') stt.stop()
  }
  const reset = () => {
    stopVoice()
    setMode('idle')
    setAnswer(null)
    setError(null)
  }

  return { mode, setMode, question, answer, setAnswer, error, ask, stt, micIn, micOut, reset }
}
