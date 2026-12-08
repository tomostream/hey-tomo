import Ionicons from '@expo/vector-icons/Ionicons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, Switch, View, type ScrollViewInstance } from 'react-native'

import { MAINNET } from '@/features/core/data-access/app-providers'
import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { useHasSeekerGenesisToken } from '@/features/wallet/data-access/use-has-seeker-genesis-token'
import { createSignInSession } from '@/features/wallet/util/create-sign-in-session'
import { executeWalletSignIn } from '@/features/wallet/util/execute-wallet-sign-in'
import { api, type Holding } from '@/lib/api'
import { closeEmpty, reclaimable } from '@/lib/cleanup'
import { amount as fmtAmount, short, usd } from '@/lib/format'
import { autoWatch, prefs, usePref } from '@/lib/store'
import { walletBalances } from '@/lib/swap'
import { C } from '@/lib/theme'
import { tokenAccounts, type TokenAccount } from '@/lib/tokens'
import { cancelOrder, hasSession, openOrders, session, type Order } from '@/lib/trigger'
import { playLine, speak } from '@/lib/voice'
import { Header } from '@/ui/header'
import { Button, Change, Credit, Row, T, TokenLogo, s } from '@/ui/kit'

type Held = { acc: { raw: bigint; decimals: number; ui: number }; meta: Holding | null; mint: string; valueUsd: number | null }

export default function WalletTab() {
  const wallet = useMobileWallet()
  const addr = wallet.account?.address
  const voice = usePref(prefs.tomoVoice)
  const alertsOn = usePref(prefs.alertsOn)
  const { focus } = useLocalSearchParams<{ focus?: string }>()
  const scroll = useRef<ScrollViewInstance>(null)
  const ys = useRef<Record<string, number>>({})

  useEffect(() => {
    if (!focus) return
    const t = setTimeout(() => {
      const y = ys.current[focus]
      if (y != null) scroll.current?.scrollTo({ y: Math.max(0, y - 12), animated: true })
    }, 600)
    return () => clearTimeout(t)
  }, [focus, addr])

  const mark = (k: string) => (e: { nativeEvent: { layout: { y: number } } }) => {
    ys.current[k] = e.nativeEvent.layout.y
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header onHome={() => router.navigate('/')} />
      <ScrollView ref={scroll} contentContainerStyle={{ paddingTop: 16, paddingHorizontal: 16, paddingBottom: 40 }}>
        <T din size={30}>
          Wallet
        </T>
        {addr ? (
          <Connected address={addr} focus={focus} mark={mark} />
        ) : (
          <View style={[s.card, { marginTop: 14, gap: 10 }]}>
            <T bold size={15}>
              Connect a Solana wallet
            </T>
            <T size={13} color={C.mute} style={{ lineHeight: 18 }}>
              See what you hold, get alerts when it drops, set stop loss and take profit, and reclaim SOL from empty token accounts. Hey Tomo never holds your keys.
            </T>
            <Button label="Connect wallet" icon="wallet-outline" onPress={() => wallet.connect().then(() => playLine('connected')).catch(() => undefined)} />
          </View>
        )}

        <View style={[s.card, { marginTop: 12 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 10 }}>
            <View style={{ flex: 1 }}>
              <T bold>Tomo's voice</T>
              <T size={12} color={C.mute}>
                Off uses the phone's own voice.
              </T>
            </View>
            <Switch value={voice} onValueChange={prefs.setTomoVoice} thumbColor={voice ? C.mustard : C.mute} trackColor={{ true: 'rgba(224,168,46,0.35)', false: C.bg3 }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, borderTopWidth: 1, borderTopColor: C.line }}>
            <View style={{ flex: 1 }}>
              <T bold>Move alerts</T>
              <T size={12} color={C.mute}>
                Checks your watchlist and holdings in the background.
              </T>
            </View>
            <Switch value={alertsOn} onValueChange={prefs.setAlertsOn} thumbColor={alertsOn ? C.mustard : C.mute} trackColor={{ true: 'rgba(224,168,46,0.35)', false: C.bg3 }} />
          </View>
        </View>

        <View style={[s.card, { marginTop: 12 }]}>
          <Pressable onPress={() => Linking.openURL('https://heytomo.tomo-ai.fun')} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 }}>
            <T bold>heytomo.tomo-ai.fun</T>
            <Ionicons name="open-outline" size={16} color={C.mute} />
          </Pressable>
          <Pressable onPress={() => Linking.openURL('https://github.com/tomostream/hey-tomo')} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 }}>
            <T bold>Source code</T>
            <Ionicons name="logo-github" size={16} color={C.mute} />
          </Pressable>
          <T size={11.5} color={C.dim} style={{ marginTop: 8, lineHeight: 16 }}>
            Market data is for information only and is not financial advice. Swaps and orders are routed by Jupiter and signed in your wallet.
          </T>
        </View>
        <Credit style={{ marginTop: 16, alignSelf: 'center' }} />
      </ScrollView>
    </View>
  )
}

function Connected({ address, focus, mark }: { address: string; focus?: string; mark: (k: string) => (e: any) => void }) {
  const wallet = useMobileWallet()
  const domain = useGetPrimarySkrDomain(address as any)
  const genesis = useHasSeekerGenesisToken(address as any)
  useEffect(() => {
    if (genesis.data !== undefined) prefs.setGenesis(!!genesis.data)
  }, [genesis.data])
  const bal = useQuery({ queryKey: ['bal', address], queryFn: () => walletBalances(address), staleTime: 30_000 })
  const accs = useQuery({ queryKey: ['accounts', address], queryFn: () => tokenAccounts(address), staleTime: 15_000 })
  const heldMints = [...new Set((accs.data ?? []).filter((a) => a.raw > 0n).map((a) => a.mint))]
  const meta = useQuery({ queryKey: ['holdings', heldMints.join(',')], queryFn: () => api.holdings(heldMints), enabled: heldMints.length > 0, staleTime: 60_000 })
  const siws = useMutation({
    mutationFn: () => executeWalletSignIn({ account: wallet.account!, cluster: MAINNET.id, session: createSignInSession(), signIn: wallet.signIn, statement: 'Sign in to Hey Tomo' }),
  })

  const held: Held[] = heldMints.map((mint) => {
    const mine = (accs.data ?? []).filter((a) => a.mint === mint)
    const raw = mine.reduce((sum, a) => sum + a.raw, 0n)
    const decimals = mine[0]?.decimals ?? 0
    const ui = Number(raw) / 10 ** decimals
    const m = meta.data?.items.find((i) => i.mint === mint) ?? null
    return { mint, acc: { raw, decimals, ui }, meta: m, valueUsd: m?.priceUsd != null ? ui * m.priceUsd : null }
  })
  const clean = held.filter((h) => !h.meta?.spam).sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1))
  const spam = held.filter((h) => h.meta?.spam)
  const empty = (accs.data ?? []).filter((a) => a.closable)
  const solUsd = useQuery({ queryKey: ['solusd'], queryFn: () => api.holdings(['So11111111111111111111111111111111111111112']).then((r) => r.items[0]?.priceUsd ?? null), staleTime: 120_000 })
  const solUi = bal.data ? Number(bal.data.lamports) / 1e9 : null
  const total = clean.reduce((sum, h) => sum + (h.valueUsd ?? 0), 0) + (solUi != null && solUsd.data ? solUi * solUsd.data : 0)

  // Held tokens join the watchlist once, so background alerts cover them.
  useEffect(() => {
    if (!meta.data) return
    autoWatch.add(clean.filter((h) => (h.valueUsd ?? 0) >= 1).map((h) => ({ mint: h.mint, symbol: h.meta?.symbol ?? short(h.mint), image: h.meta?.image ?? null })))
  }, [meta.data])

  // Asked by voice to clean up: say what is there before anything is signed.
  const said = useRef(false)
  useEffect(() => {
    if (focus !== 'cleanup' || said.current || !accs.data) return
    said.current = true
    const sol = Number(reclaimable(empty)) / 1e9
    speak(empty.length ? `You have ${empty.length} empty token account${empty.length > 1 ? 's' : ''}. Closing ${empty.length > 1 ? 'them' : 'it'} gives you back ${sol.toFixed(4)} SOL.${spam.length ? ` I also flagged ${spam.length} likely spam token${spam.length > 1 ? 's' : ''}.` : ''}` : 'Your wallet is clean. There are no empty token accounts to close.')
  }, [focus, accs.data])

  const refresh = () => {
    accs.refetch()
    bal.refetch()
    meta.refetch()
  }

  return (
    <>
      <View style={[s.card, { marginTop: 14 }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T din size={20}>
            {domain.data ? (String(domain.data).endsWith('.skr') ? String(domain.data) : `${domain.data}.skr`) : short(address, 5)}
          </T>
          {genesis.data ? (
            <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center', backgroundColor: 'rgba(224,168,46,0.15)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
              <Ionicons name="shield-checkmark" size={12} color={C.mustard} />
              <T bold size={11} color={C.mustard2}>
                Seeker Genesis
              </T>
            </View>
          ) : null}
        </View>
        <Pressable onPress={() => Clipboard.setStringAsync(address)}>
          <T size={11.5} color={C.mute} style={{ marginTop: 6 }}>
            {address}
          </T>
        </Pressable>
        <T din size={38} style={{ marginTop: 12 }}>
          {accs.isLoading || meta.isLoading ? '…' : usd(total)}
        </T>
        <T size={11.5} color={C.dim}>
          SOL and priced tokens
        </T>
        <Row k="SOL" v={solUi != null ? solUi.toFixed(4) : '…'} />
        <Row k="Alerts from" v={genesis.data ? '3% move (Genesis perk)' : '5% move'} vColor={genesis.data ? C.mustard2 : undefined} />
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <Button style={{ flex: 1 }} kind="ghost" label={siws.isPending ? 'Waiting' : siws.isSuccess ? 'Signed in' : 'Sign in'} icon="finger-print" onPress={() => siws.mutate()} disabled={siws.isPending} />
          <Button style={{ flex: 1 }} kind="ghost" label="Disconnect" icon="log-out-outline" onPress={() => wallet.disconnect()} />
        </View>
      </View>

      <View onLayout={mark('wallet')} style={{ marginTop: 18, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T din size={20}>Holdings</T>
        <Pressable onPress={refresh} hitSlop={10} style={{ minHeight: 32, justifyContent: 'center' }}>
          <Ionicons name="refresh" size={18} color={C.mute} />
        </Pressable>
      </View>
      {accs.isLoading ? <ActivityIndicator color={C.mustard} style={{ marginTop: 16 }} /> : null}
      {accs.error ? (
        <T size={13} color={C.mute} style={{ marginTop: 8 }}>
          Could not read this wallet from the network. Try again in a minute.
        </T>
      ) : null}
      {accs.data && !clean.length ? (
        <T size={13} color={C.mute} style={{ marginTop: 8 }}>
          No tokens besides SOL yet.
        </T>
      ) : null}
      {clean.map((h) => (
        <Pressable key={h.mint} onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: h.mint } })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 64, borderBottomWidth: 1, borderBottomColor: C.line }}>
          <TokenLogo uri={h.meta?.image} symbol={h.meta?.symbol ?? '?'} size={40} />
          <View style={{ flex: 1 }}>
            <T bold size={15} numberOfLines={1}>
              {h.meta?.symbol ?? short(h.mint)}
            </T>
            <T size={12} color={C.mute} numberOfLines={1}>
              {fmtAmount(h.acc.ui)} · {short(h.mint)}
            </T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T din size={17}>
              {h.valueUsd != null ? usd(h.valueUsd) : '-'}
            </T>
            <Change v={h.meta?.ch24h} size={12} />
          </View>
        </Pressable>
      ))}
      {clean.length ? (
        <T size={11.5} color={C.dim} style={{ marginTop: 8 }}>
          Held tokens are on your watchlist, so Tomo alerts you on big drops with the reason.
        </T>
      ) : null}
      {spam.length ? <Spam list={spam} /> : null}

      <View onLayout={mark('orders')}>
        <Orders held={held} />
      </View>
      <View onLayout={mark('cleanup')}>
        <Cleanup empty={empty} onDone={refresh} />
      </View>
    </>
  )
}

function Spam({ list }: { list: Held[] }) {
  const [open, setOpen] = useState(false)
  return (
    <View style={[s.card, { marginTop: 14 }]}>
      <Pressable onPress={() => setOpen(!open)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 }}>
        <Ionicons name="warning-outline" size={18} color={C.down} />
        <View style={{ flex: 1 }}>
          <T bold size={14}>
            {list.length} likely spam token{list.length > 1 ? 's' : ''}
          </T>
          <T size={12} color={C.mute}>
            Airdropped tokens with no real market. Never open links in their names.
          </T>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.mute} />
      </Pressable>
      {open
        ? list.map((h) => (
            <View key={h.mint} style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line, marginTop: 6 }}>
              <T bold size={13} numberOfLines={1}>
                {h.meta?.symbol ?? 'Unknown'} · {short(h.mint, 5)}
              </T>
              <T size={12} color={C.mute}>
                {h.meta?.spamReason ?? 'No market data.'}
              </T>
            </View>
          ))
        : null}
    </View>
  )
}

function Orders({ held }: { held: Held[] }) {
  const wallet = useMobileWallet()
  const qc = useQueryClient()
  const owner = wallet.account?.address ?? ''
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [authed, setAuthed] = useState(hasSession(owner))
  const orders = useQuery({ queryKey: ['orders', owner, authed], queryFn: () => openOrders(wallet), enabled: !!owner && authed, staleTime: 20_000 })
  const meta = (mint: string) => held.find((h) => h.mint === mint)

  const login = async () => {
    setErr(null)
    try {
      setBusy('login')
      await session(wallet)
      setAuthed(true)
    } catch (e: any) {
      setErr(/declin|reject|cancel/i.test(String(e?.message)) ? 'You cancelled it in the wallet.' : String(e?.message ?? e))
    } finally {
      setBusy(null)
    }
  }
  const cancel = async (o: Order) => {
    setErr(null)
    try {
      setBusy(o.id)
      await cancelOrder(wallet, o.id)
      speak('Order cancelled. The tokens are on their way back to your wallet.')
      qc.invalidateQueries({ queryKey: ['orders'] })
      qc.invalidateQueries({ queryKey: ['accounts'] })
    } catch (e: any) {
      setErr(/declin|reject|cancel/i.test(String(e?.message)) ? 'You kept the order.' : String(e?.message ?? e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <View style={[s.card, { marginTop: 18 }]}>
      <T din size={20}>
        Stop loss and take profit
      </T>
      <T size={12.5} color={C.mute} style={{ marginTop: 4, lineHeight: 17 }}>
        Open any token you hold and tap Stop loss or Take profit, or say “set stop loss WIF 20%”.
      </T>
      {!authed ? (
        <Button style={{ marginTop: 12 }} kind="ghost" icon="list-outline" label={busy === 'login' ? 'Waiting for wallet' : 'Show my open orders'} onPress={login} disabled={!!busy} />
      ) : orders.isLoading ? (
        <ActivityIndicator color={C.mustard} style={{ marginTop: 12 }} />
      ) : orders.data && orders.data.length ? (
        orders.data.map((o) => {
          const m = meta(o.inputMint)
          const dec = m?.acc.decimals ?? m?.meta?.decimals ?? 0
          const amt = Number(o.remainingInputAmount ?? o.initialInputAmount) / 10 ** dec
          const below = o.triggerCondition === 'below'
          const price = o.triggerPriceUsd ?? (below ? o.slPriceUsd : o.tpPriceUsd)
          return (
            <View key={o.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line, marginTop: 8 }}>
              <View style={{ flex: 1 }}>
                <T bold size={14}>
                  {below ? 'Stop loss' : 'Take profit'} · {m?.meta?.symbol ?? short(o.inputMint)}
                </T>
                <T size={12} color={C.mute}>
                  Sell {dec ? fmtAmount(amt) : ''} at {price != null ? usd(price) : '-'} · {o.orderState.replace(/_/g, ' ')}
                </T>
              </View>
              <Button kind="ghost" label={busy === o.id ? 'Signing' : 'Cancel'} onPress={() => cancel(o)} disabled={!!busy} style={{ height: 44, paddingHorizontal: 14 }} />
            </View>
          )
        })
      ) : (
        <T size={13} color={C.mute} style={{ marginTop: 10 }}>
          No open orders.
        </T>
      )}
      {err ? (
        <T size={12.5} color={C.down} style={{ marginTop: 8 }}>
          {err}
        </T>
      ) : null}
    </View>
  )
}

function Cleanup({ empty, onDone }: { empty: TokenAccount[]; onDone: () => void }) {
  const wallet = useMobileWallet()
  const [confirm, setConfirm] = useState(false)
  const [stage, setStage] = useState<'idle' | 'signing' | 'done' | 'error'>('idle')
  const [progress, setProgress] = useState('')
  const [result, setResult] = useState<{ signatures: string[]; confirmed: number; error?: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const lamports = reclaimable(empty)
  const sol = Number(lamports) / 1e9

  const run = async () => {
    setErr(null)
    setStage('signing')
    playLine('sign_wallet')
    try {
      const r = await closeEmpty(wallet, empty, (d, t) => setProgress(t > 1 ? `Batch ${Math.min(d + 1, t)} of ${t}` : ''))
      setResult(r)
      setStage(r.error ? 'error' : 'done')
      if (r.error) setErr(r.error)
      else speak(`Done. ${r.confirmed} account${r.confirmed > 1 ? 's' : ''} closed and the rent is back in your wallet.`)
      onDone()
    } catch (e: any) {
      setStage('error')
      if (/declin|reject|cancel/i.test(String(e?.message))) {
        setErr('You cancelled it in the wallet.')
        playLine('rejected')
      } else setErr(String(e?.message ?? e))
    }
  }

  return (
    <View style={[s.card, { marginTop: 12 }]}>
      <T din size={20}>
        Clean up
      </T>
      {empty.length ? (
        <>
          <T size={13} color={C.mute} style={{ marginTop: 4, lineHeight: 18 }}>
            {empty.length} empty token account{empty.length > 1 ? 's' : ''} still hold rent. Closing {empty.length > 1 ? 'them' : 'it'} sends that SOL back to you.
          </T>
          <Row k="You get back" v={`${sol.toFixed(6)} SOL`} vColor={C.up} />
          <Button style={{ marginTop: 10 }} icon="sparkles-outline" label={`Close ${empty.length} account${empty.length > 1 ? 's' : ''}`} onPress={() => { setStage('idle'); setResult(null); setConfirm(true) }} />
        </>
      ) : (
        <T size={13} color={C.mute} style={{ marginTop: 4 }}>
          No empty token accounts. Nothing to reclaim.
        </T>
      )}
      {confirm ? (
        <Modal visible transparent animationType="slide" onRequestClose={() => { if (stage !== 'signing') setConfirm(false) }} statusBarTranslucent>
          <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' }} onPress={() => stage !== 'signing' && setConfirm(false)} />
          <View style={{ backgroundColor: C.bg2, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 1, borderColor: C.line, padding: 20, paddingBottom: 28, gap: 8 }}>
            <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 8 }} />
            {stage === 'done' && result ? (
              <>
                <Ionicons name="checkmark-circle" size={36} color={C.up} />
                <T din size={24}>
                  {result.confirmed} account{result.confirmed > 1 ? 's' : ''} closed
                </T>
                {result.signatures.map((sig) => (
                  <Pressable key={sig} onPress={() => Linking.openURL(`https://solscan.io/tx/${sig}`)} style={{ backgroundColor: C.bg3, borderRadius: 12, padding: 12, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <T size={12} color={C.mute} style={{ flex: 1 }} numberOfLines={1}>
                      {sig}
                    </T>
                    <T bold size={12} color={C.mustard2}>
                      Solscan
                    </T>
                  </Pressable>
                ))}
                <Button label="Done" onPress={() => setConfirm(false)} />
              </>
            ) : (
              <>
                <T din size={24}>
                  Close empty accounts
                </T>
                <View style={[s.card, { backgroundColor: C.bg3, padding: 14 }]}>
                  <T size={11} color={C.mute}>
                    You get back
                  </T>
                  <T din size={34} color={C.up}>
                    {sol.toFixed(6)} SOL
                  </T>
                  <T size={12} color={C.mute}>
                    From {empty.length} token account{empty.length > 1 ? 's' : ''} with a zero balance, minus a small network fee.
                  </T>
                </View>
                <T size={12} color={C.dim} style={{ lineHeight: 17 }}>
                  Only accounts with nothing in them are closed. You can receive the same tokens again later.
                </T>
                {err ? (
                  <T size={12.5} color={C.down}>
                    {err}
                  </T>
                ) : null}
                <Button label={stage === 'signing' ? progress || 'Waiting for wallet' : 'Sign in wallet'} icon="finger-print" onPress={run} disabled={stage === 'signing'} />
                {stage === 'signing' ? <ActivityIndicator color={C.mustard} /> : null}
              </>
            )}
          </View>
        </Modal>
      ) : null}
    </View>
  )
}
