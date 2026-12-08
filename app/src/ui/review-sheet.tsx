import Ionicons from '@expo/vector-icons/Ionicons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Image, Linking, Modal, Pressable, TextInput, View } from 'react-native'

import { api, type Card, type Quote } from '@/lib/api'
import { amount as fmtAmount, usd } from '@/lib/format'
import { runSwap, type SwapResult } from '@/lib/swap'
import { C, F } from '@/lib/theme'
import { playLine, speak, speakAnswer } from '@/lib/voice'
import { Button, Credit, Row, T, TokenLogo, s } from './kit'

type Stage = 'review' | 'building' | 'signing' | 'confirming' | 'done' | 'error'

export function ReviewSheet({ card, initialAmount, initialUnit, onClose }: { card: Card; initialAmount: number; initialUnit: 'sol' | 'usdc'; onClose: () => void }) {
  const wallet = useMobileWallet()
  const [amt, setAmt] = useState(String(initialAmount || 0.05))
  const [unit, setUnit] = useState<'sol' | 'usdc'>(initialUnit)
  const [quote, setQuote] = useState<Quote | null>(null)
  const [qErr, setQErr] = useState<string | null>(null)
  const [stage, setStage] = useState<Stage>('review')
  const [result, setResult] = useState<(SwapResult & { quote: Quote }) | null>(null)
  const [err, setErr] = useState<string | null>(null)
  // Tokenized stocks often trade as several tokens from different issuers. The pick happens here, on buy only.
  const issuers = card.stock ? [{ mint: card.mint, symbol: card.symbol, issuer: card.stock.issuer, liquidity: card.liquidity }, ...card.stock.alternatives] : []
  const [target, setTarget] = useState({ mint: card.mint, symbol: card.symbol, liquidity: card.liquidity })

  useEffect(() => {
    let live = true
    setQuote(null)
    setQErr(null)
    const n = Number(amt)
    if (!(n > 0)) return
    const t = setTimeout(() => {
      api
        .quote(target.mint, amt, unit)
        .then((q) => live && setQuote(q))
        .catch((e) => live && setQErr(e.message))
    }, 350)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [amt, unit, target.mint])

  const outHuman = quote && quote.outDecimals != null ? Number(quote.outAmount) / 10 ** quote.outDecimals : null
  const minHuman = quote && quote.outDecimals != null ? Number(quote.otherAmountThreshold) / 10 ** quote.outDecimals : null
  const lowLiq = target.liquidity < 50_000

  const sign = async () => {
    setErr(null)
    try {
      if (!wallet.account) {
        playLine('connect')
        await wallet.connect()
        playLine('connected')
        return
      }
      playLine('sign_wallet')
      const r = await runSwap(wallet, { mint: target.mint, amount: amt, unit, onStage: (st) => {
          setStage(st === 'sending' ? 'signing' : st)
          if (st === 'confirming') playLine('sent')
        } })
      setResult(r)
      setStage('done')
      if (r.kind === 'signed-only') playLine('no_funds')
      else if (r.confirmed) speakAnswer({ lead: 'confirmed', tail: 'swap_link' })
      else speak(r.error ?? 'Still waiting for the network.')
    } catch (e: any) {
      const msg = String(e?.message ?? e)
      setStage('error')
      if (/declin|reject|cancel/i.test(msg)) {
        setErr('You cancelled it in the wallet.')
        playLine('rejected')
      } else {
        setErr(msg.length > 160 ? msg.slice(0, 160) + '…' : msg)
        playLine('failed')
      }
    }
  }

  const busy = stage === 'building' || stage === 'signing' || stage === 'confirming'

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' }} onPress={busy ? undefined : onClose} />
      <View style={{ backgroundColor: C.bg2, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 1, borderColor: C.line, padding: 20, paddingBottom: 28 }}>
        <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 14 }} />
        {stage === 'done' && result ? (
          <Done result={result} card={card} onClose={onClose} />
        ) : (
          <>
            <T din size={24}>
              Buy {target.symbol}
            </T>
            {issuers.length > 1 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                {issuers.map((i) => (
                  <Pressable key={i.mint} disabled={busy} onPress={() => setTarget({ mint: i.mint, symbol: i.symbol, liquidity: i.liquidity })} style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 12, justifyContent: 'center', backgroundColor: target.mint === i.mint ? C.bg3 : 'transparent', borderWidth: 1, borderColor: target.mint === i.mint ? C.mustard : C.line }}>
                    <T bold size={13}>
                      {i.symbol}
                      {i.issuer ? ` · ${i.issuer}` : ''}
                    </T>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={[s.card, { backgroundColor: C.bg3, marginTop: 14, padding: 14 }]}>
              <T size={11} color={C.mute}>
                You pay
              </T>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <TextInput
                  value={amt}
                  onChangeText={(v) => setAmt(v.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  editable={!busy}
                  style={{ color: C.ink, fontFamily: F.din, fontSize: 32, padding: 0, flex: 1 }}
                />
                <Pressable onPress={() => setUnit(unit === 'sol' ? 'usdc' : 'sol')} disabled={busy} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.bg2, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: C.line }}>
                  {unit === 'sol' ? <Image source={require('../../assets/img/logo-solana.png')} style={{ width: 18, height: 18, borderRadius: 9 }} /> : <Ionicons name="logo-usd" size={16} color={C.cool} />}
                  <T bold size={13}>
                    {unit.toUpperCase()}
                  </T>
                  <Ionicons name="swap-vertical" size={13} color={C.mute} />
                </Pressable>
              </View>
              <T size={11} color={C.dim}>
                {quote?.swapUsdValue != null ? `≈ ${usd(quote.swapUsdValue)}` : ' '}
              </T>
            </View>
            <View style={[s.card, { backgroundColor: C.bg3, marginTop: 8, padding: 14 }]}>
              <T size={11} color={C.mute}>
                You get at least
              </T>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <T din size={32}>
                  {minHuman != null ? fmtAmount(minHuman) : quote ? '-' : qErr ? '-' : '…'}
                </T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <TokenLogo uri={target.mint === card.mint ? card.image : null} symbol={target.symbol} size={20} />
                  <T bold size={13}>
                    {target.symbol}
                  </T>
                </View>
              </View>
              <T size={11} color={C.dim}>
                {outHuman != null ? `Expected ${fmtAmount(outHuman)}` : ' '}
              </T>
            </View>
            {qErr ? (
              <T size={12.5} color={C.down} style={{ marginTop: 10 }}>
                {qErr}
              </T>
            ) : null}
            <View style={{ marginTop: 10 }}>
              <Row k="Pool liquidity" v={usd(target.liquidity)} vColor={lowLiq ? C.down : undefined} />
              <Row k="Price impact" v={quote ? `${quote.priceImpactPct.toFixed(2)}%` : '-'} vColor={quote && quote.priceImpactPct > 1 ? C.down : undefined} />
              <Row k="Max slippage" v={quote ? `${(quote.slippageBps / 100).toFixed(1)}%` : '-'} />
              <Row k="Route" v={quote ? `Jupiter · ${quote.route.slice(0, 2).join(', ') || 'direct'}` : '-'} />
            </View>
            {err ? (
              <T size={12.5} color={C.down} style={{ marginTop: 8 }}>
                {err}
              </T>
            ) : null}
            <Button
              style={{ marginTop: 14 }}
              label={!wallet.account ? 'Connect wallet' : busy ? (stage === 'building' ? 'Building swap' : stage === 'signing' ? 'Waiting for wallet' : 'Confirming') : 'Sign in wallet'}
              icon={!wallet.account ? 'wallet-outline' : 'finger-print'}
              onPress={sign}
              disabled={busy || (!!wallet.account && !quote)}
            />
            {busy ? <ActivityIndicator color={C.mustard} style={{ marginTop: 10 }} /> : null}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}>
              <T size={10.5} color={C.dim}>
                Swap by Jupiter. Your wallet signs, Hey Tomo never holds keys.
              </T>
            </View>
            <Credit style={{ marginTop: 6, alignSelf: 'flex-end' }} />
          </>
        )}
      </View>
    </Modal>
  )
}

function Done({ result, card, onClose }: { result: SwapResult & { quote: Quote }; card: Card; onClose: () => void }) {
  if (result.kind === 'signed-only') {
    return (
      <View style={{ gap: 10 }}>
        <Ionicons name="create-outline" size={34} color={C.mustard} />
        <T din size={24}>
          Signed, not sent
        </T>
        <T size={14} color={C.mute} style={{ lineHeight: 20 }}>
          Your wallet signed the {card.symbol} swap, but it holds {result.balance}, which is not enough to cover it and the network fee. Nothing was sent.
        </T>
        <Button label="Close" kind="ghost" onPress={onClose} />
      </View>
    )
  }
  const url = `https://solscan.io/tx/${result.signature}`
  return (
    <View style={{ gap: 10 }}>
      <Ionicons name={result.confirmed ? 'checkmark-circle' : 'time-outline'} size={36} color={result.confirmed ? C.up : C.mustard} />
      <T din size={24}>
        {result.confirmed ? 'Swap confirmed' : 'Swap sent'}
      </T>
      {result.error ? (
        <T size={13} color={C.mute}>
          {result.error}
        </T>
      ) : null}
      <Pressable onPress={() => Linking.openURL(url)} style={{ backgroundColor: C.bg3, borderRadius: 12, padding: 12, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <T size={12} color={C.mute} style={{ flex: 1 }} numberOfLines={1}>
          {result.signature}
        </T>
        <T bold size={12} color={C.mustard2}>
          View on Solscan
        </T>
      </Pressable>
      <Button label="Done" onPress={onClose} />
    </View>
  )
}
