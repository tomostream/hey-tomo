import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Image, Linking, Modal, Pressable, View } from 'react-native'

import { api, type Card, type SellQuote } from '@/lib/api'
import { amount as fmtAmount, usd } from '@/lib/format'
import { runSell } from '@/lib/swap'
import { C } from '@/lib/theme'
import { balanceOf, portion, tokenAccounts } from '@/lib/tokens'
import { playLine, speak, speakAnswer } from '@/lib/voice'
import { Button, Credit, Row, T, TokenLogo, s } from './kit'

type Stage = 'review' | 'building' | 'signing' | 'confirming' | 'done' | 'error'
const PCTS = [25, 50, 100]

/** Sell part of a holding back to SOL through Jupiter, signed in the wallet over Mobile Wallet Adapter. */
export function SellSheet({ card, initialPct, onClose }: { card: Card; initialPct?: number | null; onClose: () => void }) {
  const wallet = useMobileWallet()
  const owner = wallet.account?.address
  const [pct, setPct] = useState(Math.min(100, Math.max(1, initialPct ?? 100)))
  const [quote, setQuote] = useState<SellQuote | null>(null)
  const [qErr, setQErr] = useState<string | null>(null)
  const [stage, setStage] = useState<Stage>('review')
  const [err, setErr] = useState<string | null>(null)
  const [result, setResult] = useState<Awaited<ReturnType<typeof runSell>> | null>(null)

  const accs = useQuery({ queryKey: ['accounts', owner], queryFn: () => tokenAccounts(owner!), enabled: !!owner, staleTime: 15_000 })
  const bal = accs.data ? balanceOf(accs.data, card.mint) : null
  const raw = bal ? portion(bal.raw, pct) : 0n

  useEffect(() => {
    let live = true
    setQuote(null)
    setQErr(null)
    if (raw <= 0n) return
    const t = setTimeout(() => {
      api
        .sellQuote(card.mint, raw.toString())
        .then((q) => live && setQuote(q))
        .catch((e) => live && setQErr(e.message))
    }, 300)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [raw.toString(), card.mint])

  const solOut = quote ? Number(quote.outAmount) / 1e9 : null
  const solMin = quote ? Number(quote.otherAmountThreshold) / 1e9 : null
  const uiSell = bal ? Number(raw) / 10 ** bal.decimals : 0
  const busy = stage === 'building' || stage === 'signing' || stage === 'confirming'

  const sign = async () => {
    setErr(null)
    try {
      if (!wallet.account) {
        await wallet.connect()
        playLine('connected')
        return
      }
      playLine('sign_wallet')
      const r = await runSell(wallet, { mint: card.mint, raw, onStage: (st) => {
          setStage(st === 'sending' ? 'signing' : st)
          if (st === 'confirming') playLine('sent')
        } })
      setResult(r)
      setStage('done')
      accs.refetch()
      if (r.kind === 'signed-only') speak(`Your wallet signed the sell, but it needs a little SOL for the network fee. Nothing was sent.`)
      else if (r.confirmed) speakAnswer({ spoken: `Sold. The ${card.symbol} sell is confirmed.`, tail: 'swap_link' })
      else speak(r.error ?? 'Still waiting for the network.')
    } catch (e: any) {
      const msg = String(e?.message ?? e)
      setStage('error')
      if (/declin|reject|cancel/i.test(msg)) {
        setErr('You cancelled it in the wallet.')
        playLine('rejected')
      } else {
        setErr(msg.length > 160 ? msg.slice(0, 160) + '…' : msg)
        speak("That sell didn't go through. Nothing left your wallet.")
      }
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' }} onPress={busy ? undefined : onClose} />
      <View style={{ backgroundColor: C.bg2, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 1, borderColor: C.line, padding: 20, paddingBottom: 28 }}>
        <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 14 }} />
        {stage === 'done' && result ? (
          result.kind === 'signed-only' ? (
            <View style={{ gap: 10 }}>
              <Ionicons name="create-outline" size={34} color={C.mustard} />
              <T din size={24}>Signed, not sent</T>
              <T size={14} color={C.mute} style={{ lineHeight: 20 }}>
                Your wallet signed the {card.symbol} sell, but it holds {result.balance}, which does not cover the network fee. Nothing was sent.
              </T>
              <Button label="Close" kind="ghost" onPress={onClose} />
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              <Ionicons name={result.confirmed ? 'checkmark-circle' : 'time-outline'} size={36} color={result.confirmed ? C.up : C.mustard} />
              <T din size={24}>{result.confirmed ? 'Sell confirmed' : 'Sell sent'}</T>
              {result.error ? <T size={13} color={C.mute}>{result.error}</T> : null}
              <Pressable onPress={() => Linking.openURL(`https://solscan.io/tx/${result.signature}`)} style={{ backgroundColor: C.bg3, borderRadius: 12, padding: 12, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <T size={12} color={C.mute} style={{ flex: 1 }} numberOfLines={1}>{result.signature}</T>
                <T bold size={12} color={C.mustard2}>View on Solscan</T>
              </Pressable>
              <Button label="Done" onPress={onClose} />
            </View>
          )
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <TokenLogo uri={card.image} symbol={card.symbol} size={32} />
              <T din size={24} style={{ flex: 1 }}>Sell {card.symbol}</T>
            </View>
            {!owner ? (
              <T size={13.5} color={C.mute} style={{ marginTop: 12, lineHeight: 19 }}>Connect your wallet to see how much {card.symbol} you hold.</T>
            ) : accs.isLoading ? (
              <ActivityIndicator color={C.mustard} style={{ marginTop: 18 }} />
            ) : bal && bal.raw === 0n ? (
              <T size={13.5} color={C.mute} style={{ marginTop: 12 }}>This wallet holds no {card.symbol}.</T>
            ) : bal ? (
              <>
                <T size={12} color={C.mute} style={{ marginTop: 6 }}>
                  You hold {fmtAmount(bal.ui)} {card.symbol}
                  {card.priceUsd ? ` · ${usd(bal.ui * card.priceUsd)}` : ''}
                </T>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                  {PCTS.map((p) => (
                    <Pressable key={p} onPress={() => setPct(p)} disabled={busy} style={{ flex: 1, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: pct === p ? C.mustard : C.bg3, borderWidth: 1, borderColor: pct === p ? C.mustard : C.line }}>
                      <T bold size={15} color={pct === p ? C.bg : C.ink}>{p === 100 ? 'All' : `${p}%`}</T>
                    </Pressable>
                  ))}
                </View>
                <View style={[s.card, { backgroundColor: C.bg3, marginTop: 12, padding: 14 }]}>
                  <T size={11} color={C.mute}>You sell</T>
                  <T din size={28}>{fmtAmount(uiSell)} {card.symbol}</T>
                  <T size={11} color={C.mute} style={{ marginTop: 10 }}>You get at least</T>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <T din size={28}>{solMin != null ? fmtAmount(solMin, 5) : qErr ? '-' : '…'}</T>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Image source={require('../../assets/img/logo-solana.png')} style={{ width: 18, height: 18, borderRadius: 9 }} />
                      <T bold size={13}>SOL</T>
                    </View>
                  </View>
                  <T size={11} color={C.dim}>{solOut != null ? `Expected ${fmtAmount(solOut, 5)} SOL${quote?.swapUsdValue != null ? ` · ${usd(quote.swapUsdValue)}` : ''}` : ' '}</T>
                </View>
                {qErr ? <T size={12.5} color={C.down} style={{ marginTop: 10 }}>{qErr}</T> : null}
                <View style={{ marginTop: 8 }}>
                  <Row k="Price impact" v={quote ? `${quote.priceImpactPct.toFixed(2)}%` : '-'} vColor={quote && quote.priceImpactPct > 1 ? C.down : undefined} />
                  <Row k="Max slippage" v={quote ? `${(quote.slippageBps / 100).toFixed(1)}%` : '-'} />
                  <Row k="Route" v={quote ? `Jupiter · ${quote.route.slice(0, 2).join(', ') || 'direct'}` : '-'} />
                </View>
              </>
            ) : null}
            {err ? <T size={12.5} color={C.down} style={{ marginTop: 8 }}>{err}</T> : null}
            <Button
              style={{ marginTop: 14 }}
              label={!owner ? 'Connect wallet' : busy ? (stage === 'building' ? 'Building sell' : stage === 'signing' ? 'Waiting for wallet' : 'Confirming') : 'Sign in wallet'}
              icon={!owner ? 'wallet-outline' : 'finger-print'}
              onPress={sign}
              disabled={busy || (!!owner && (!quote || raw <= 0n))}
            />
            {busy ? <ActivityIndicator color={C.mustard} style={{ marginTop: 10 }} /> : null}
            <T size={10.5} color={C.dim} style={{ marginTop: 12 }}>Swap by Jupiter. Your wallet signs, Hey Tomo never holds keys.</T>
            <Credit style={{ marginTop: 6, alignSelf: 'flex-end' }} />
          </>
        )}
      </View>
    </Modal>
  )
}
