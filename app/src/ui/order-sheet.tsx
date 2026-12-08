import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useState } from 'react'
import { ActivityIndicator, Linking, Modal, Pressable, TextInput, View } from 'react-native'

import type { Card } from '@/lib/api'
import { amount as fmtAmount, usd } from '@/lib/format'
import { C, F } from '@/lib/theme'
import { balanceOf, portion, tokenAccounts } from '@/lib/tokens'
import { MIN_ORDER_USD, placeOrder } from '@/lib/trigger'
import { playLine, speak } from '@/lib/voice'
import { Button, Row, T, TokenLogo, s } from './kit'

type Side = 'sl' | 'tp'
type Stage = 'review' | 'login' | 'deposit' | 'signing' | 'placing' | 'done' | 'error'
const SIZES = [25, 50, 100]
const STEPS: Record<Side, number[]> = { sl: [10, 20, 30], tp: [25, 50, 100] }

/**
 * Stop loss or take profit on a held token, as a Jupiter trigger order paid out in SOL.
 * The trigger is a USD price; the order lives 30 days unless it fills or is cancelled.
 */
export function OrderSheet({ card, initialSide, initialPct, initialPrice, onClose }: { card: Card; initialSide: Side; initialPct?: number | null; initialPrice?: number | null; onClose: () => void }) {
  const wallet = useMobileWallet()
  const qc = useQueryClient()
  const owner = wallet.account?.address
  const [side, setSide] = useState<Side>(initialSide)
  const [pct, setPct] = useState<number | null>(initialPrice ? null : (initialPct ?? STEPS[initialSide][1]))
  const [custom, setCustom] = useState(initialPrice ? String(initialPrice) : '')
  const [size, setSize] = useState(100)
  const [stage, setStage] = useState<Stage>('review')
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<{ id: string; txSignature: string; depositConfirmed: boolean } | null>(null)

  const accs = useQuery({ queryKey: ['accounts', owner], queryFn: () => tokenAccounts(owner!), enabled: !!owner, staleTime: 15_000 })
  const bal = accs.data ? balanceOf(accs.data, card.mint) : null
  const raw = bal ? portion(bal.raw, size) : 0n
  const ui = bal ? Number(raw) / 10 ** bal.decimals : 0
  const px = card.priceUsd ?? 0
  const trigger = pct != null ? (side === 'sl' ? px * (1 - pct / 100) : px * (1 + pct / 100)) : Number(custom) || 0
  const valueUsd = ui * px
  const wrongSide = trigger > 0 && px > 0 && (side === 'sl' ? trigger >= px : trigger <= px)
  const tooSmall = valueUsd > 0 && valueUsd < MIN_ORDER_USD
  const busy = stage === 'login' || stage === 'deposit' || stage === 'signing' || stage === 'placing'
  const ready = !!owner && raw > 0n && trigger > 0 && !wrongSide && !tooSmall

  const place = async () => {
    setErr(null)
    try {
      if (!wallet.account) {
        await wallet.connect()
        playLine('connected')
        return
      }
      playLine('sign_wallet')
      const r = await placeOrder(wallet, { mint: card.mint, raw, side, triggerPriceUsd: trigger, onStage: setStage })
      setDone(r)
      setStage('done')
      qc.invalidateQueries({ queryKey: ['orders'] })
      accs.refetch()
      speak(`${side === 'sl' ? 'Stop loss' : 'Take profit'} is set for ${card.symbol} at ${usd(trigger)}.`)
    } catch (e: any) {
      const msg = String(e?.message ?? e)
      setStage('error')
      if (/declin|reject|cancel/i.test(msg)) {
        setErr('You cancelled it in the wallet.')
        playLine('rejected')
      } else {
        setErr(msg.length > 180 ? msg.slice(0, 180) + '…' : msg)
        speak("The order didn't go through. Nothing left your wallet.")
      }
    }
  }

  const label = side === 'sl' ? 'Stop loss' : 'Take profit'
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' }} onPress={busy ? undefined : onClose} />
      <View style={{ backgroundColor: C.bg2, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 1, borderColor: C.line, padding: 20, paddingBottom: 28 }}>
        <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 14 }} />
        {stage === 'done' && done ? (
          <View style={{ gap: 10 }}>
            <Ionicons name={done.depositConfirmed ? 'checkmark-circle' : 'time-outline'} size={36} color={done.depositConfirmed ? C.up : C.mustard} />
            <T din size={24}>{done.depositConfirmed ? `${label} is live` : `${label} placed`}</T>
            <T size={13.5} color={C.mute} style={{ lineHeight: 19 }}>
              Sells {fmtAmount(ui)} {card.symbol} to SOL if the price {side === 'sl' ? 'falls' : 'rises'} to {usd(trigger)}. Cancel any time from the Wallet tab.
            </T>
            <Pressable onPress={() => Linking.openURL(`https://solscan.io/tx/${done.txSignature}`)} style={{ backgroundColor: C.bg3, borderRadius: 12, padding: 12, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <T size={12} color={C.mute} style={{ flex: 1 }} numberOfLines={1}>{done.txSignature}</T>
              <T bold size={12} color={C.mustard2}>Deposit on Solscan</T>
            </Pressable>
            <Button label="Done" onPress={onClose} />
          </View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <TokenLogo uri={card.image} symbol={card.symbol} size={32} />
              <T din size={24} style={{ flex: 1 }}>{label}</T>
              <T size={12} color={C.mute}>{card.symbol} {usd(px)}</T>
            </View>
            <View style={{ flexDirection: 'row', backgroundColor: C.bg3, borderRadius: 14, padding: 4, marginTop: 14 }}>
              {(['sl', 'tp'] as Side[]).map((sd) => (
                <Pressable key={sd} disabled={busy} onPress={() => { setSide(sd); setPct(STEPS[sd][1]); setCustom('') }} style={{ flex: 1, height: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: side === sd ? C.bg2 : 'transparent' }}>
                  <T bold size={14} color={side === sd ? (sd === 'sl' ? C.down : C.up) : C.mute}>{sd === 'sl' ? 'Stop loss' : 'Take profit'}</T>
                </Pressable>
              ))}
            </View>

            <T size={12} color={C.mute} style={{ marginTop: 14 }}>Sell when the price {side === 'sl' ? 'falls' : 'rises'} by</T>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              {STEPS[side].map((p) => (
                <Pressable key={p} disabled={busy} onPress={() => { setPct(p); setCustom('') }} style={{ flex: 1, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: pct === p ? C.mustard : C.bg3, borderWidth: 1, borderColor: pct === p ? C.mustard : C.line }}>
                  <T bold size={15} color={pct === p ? C.bg : C.ink}>{side === 'sl' ? '-' : '+'}{p}%</T>
                </Pressable>
              ))}
              <TextInput
                value={custom}
                editable={!busy}
                onChangeText={(v) => { setCustom(v.replace(/[^0-9.]/g, '')); setPct(null) }}
                placeholder="$ price"
                placeholderTextColor={C.dim}
                keyboardType="decimal-pad"
                style={{ flex: 1.2, height: 48, borderRadius: 14, backgroundColor: C.bg3, borderWidth: 1, borderColor: pct == null ? C.mustard : C.line, color: C.ink, paddingHorizontal: 10, fontFamily: F.bold, fontSize: 14 }}
              />
            </View>

            {!owner ? (
              <T size={13.5} color={C.mute} style={{ marginTop: 14 }}>Connect your wallet to set an order on what you hold.</T>
            ) : accs.isLoading ? (
              <ActivityIndicator color={C.mustard} style={{ marginTop: 16 }} />
            ) : bal && bal.raw === 0n ? (
              <T size={13.5} color={C.mute} style={{ marginTop: 14 }}>This wallet holds no {card.symbol}.</T>
            ) : (
              <>
                <T size={12} color={C.mute} style={{ marginTop: 14 }}>Amount</T>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                  {SIZES.map((p) => (
                    <Pressable key={p} disabled={busy} onPress={() => setSize(p)} style={{ flex: 1, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: size === p ? C.bg3 : 'transparent', borderWidth: 1, borderColor: size === p ? C.mustard : C.line }}>
                      <T bold size={14}>{p === 100 ? 'All' : `${p}%`}</T>
                    </Pressable>
                  ))}
                </View>
                <View style={[s.card, { backgroundColor: C.bg3, marginTop: 12, padding: 14 }]}>
                  <T size={11} color={C.mute}>Trigger price</T>
                  <T din size={30} color={side === 'sl' ? C.down : C.up}>{trigger > 0 ? usd(trigger) : '-'}</T>
                  <T size={12} color={C.mute} style={{ marginTop: 4 }}>
                    Sells {fmtAmount(ui)} {card.symbol}{valueUsd ? ` (${usd(valueUsd)} now)` : ''} to SOL
                  </T>
                </View>
                {wrongSide ? <T size={12.5} color={C.down} style={{ marginTop: 8 }}>{side === 'sl' ? 'A stop loss has to sit below the current price.' : 'A take profit has to sit above the current price.'}</T> : null}
                {tooSmall ? <T size={12.5} color={C.down} style={{ marginTop: 8 }}>Jupiter needs at least ${MIN_ORDER_USD} per order. This is {usd(valueUsd)}.</T> : null}
                <View style={{ marginTop: 6 }}>
                  <Row k="Expires" v="30 days" />
                  <Row k="Max slippage" v={side === 'sl' ? '20%' : 'Auto'} />
                </View>
              </>
            )}
            {err ? <T size={12.5} color={C.down} style={{ marginTop: 8 }}>{err}</T> : null}
            <Button
              style={{ marginTop: 14 }}
              label={!owner ? 'Connect wallet' : stage === 'login' ? 'Sign in to Jupiter' : stage === 'deposit' ? 'Preparing deposit' : stage === 'signing' ? 'Waiting for wallet' : stage === 'placing' ? 'Placing order' : 'Sign in wallet'}
              icon={!owner ? 'wallet-outline' : 'finger-print'}
              onPress={place}
              disabled={busy || (!!owner && !ready)}
            />
            {busy ? <ActivityIndicator color={C.mustard} style={{ marginTop: 10 }} /> : null}
            <T size={10.5} color={C.dim} style={{ marginTop: 12, lineHeight: 15 }}>
              Jupiter Trigger order. Your wallet signs a one-time Jupiter login and a deposit; the tokens wait in your Jupiter order vault until the order fills, expires or you cancel it.
            </T>
          </>
        )}
      </View>
    </Modal>
  )
}
