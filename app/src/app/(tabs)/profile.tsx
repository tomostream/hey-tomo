import Ionicons from '@expo/vector-icons/Ionicons'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import { useEffect } from 'react'
import { Image, Linking, Pressable, ScrollView, Switch, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { useHasSeekerGenesisToken } from '@/features/wallet/data-access/use-has-seeker-genesis-token'
import { createSignInSession } from '@/features/wallet/util/create-sign-in-session'
import { executeWalletSignIn } from '@/features/wallet/util/execute-wallet-sign-in'
import { MAINNET } from '@/features/core/data-access/app-providers'
import { walletBalances } from '@/lib/swap'
import { prefs, usePref } from '@/lib/store'
import { C } from '@/lib/theme'
import { playLine } from '@/lib/voice'
import { Button, Credit, Row, T, s } from '@/ui/kit'

export default function Profile() {
  const insets = useSafeAreaInsets()
  const wallet = useMobileWallet()
  const addr = wallet.account?.address
  const voice = usePref(prefs.tomoVoice)
  const alertsOn = usePref(prefs.alertsOn)

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 16, paddingBottom: 40 }}>
      <T din size={30}>Profile</T>
      <View style={[s.card, { marginTop: 14, flexDirection: 'row', gap: 14, alignItems: 'center' }]}>
        <Image source={require('../../../assets/img/tomo-avatar.jpg')} style={{ width: 56, height: 56, borderRadius: 28 }} />
        <View style={{ flex: 1 }}>
          <T din size={20}>Tomo</T>
          <T size={12.5} color={C.mute} style={{ lineHeight: 17 }}>
            Voice market analyst for Solana tokens and tokenized stocks.
          </T>
        </View>
      </View>

      {addr ? <Connected address={addr} /> : (
        <View style={[s.card, { marginTop: 12, gap: 10 }]}>
          <T bold size={15}>Wallet</T>
          <T size={13} color={C.mute}>Connect a Solana wallet to buy by voice. Hey Tomo never holds your keys.</T>
          <Button label="Connect wallet" icon="wallet-outline" onPress={() => wallet.connect().then(() => playLine('connected')).catch(() => undefined)} />
        </View>
      )}

      <View style={[s.card, { marginTop: 12 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 8 }}>
          <View style={{ flex: 1 }}>
            <T bold>Tomo's voice</T>
            <T size={12} color={C.mute}>Off uses the phone's own voice.</T>
          </View>
          <Switch value={voice} onValueChange={prefs.setTomoVoice} thumbColor={voice ? C.mustard : C.mute} trackColor={{ true: 'rgba(224,168,46,0.35)', false: C.bg3 }} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, borderTopWidth: 1, borderTopColor: C.line }}>
          <View style={{ flex: 1 }}>
            <T bold>Move alerts</T>
            <T size={12} color={C.mute}>Checks your watchlist in the background.</T>
          </View>
          <Switch value={alertsOn} onValueChange={prefs.setAlertsOn} thumbColor={alertsOn ? C.mustard : C.mute} trackColor={{ true: 'rgba(224,168,46,0.35)', false: C.bg3 }} />
        </View>
      </View>

      <View style={[s.card, { marginTop: 12 }]}>
        <Pressable onPress={() => Linking.openURL('https://heytomo.tomo-ai.fun')} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
          <T bold>heytomo.tomo-ai.fun</T>
          <Ionicons name="open-outline" size={16} color={C.mute} />
        </Pressable>
        <Pressable onPress={() => Linking.openURL('https://github.com/tomostream/hey-tomo')} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
          <T bold>Source code</T>
          <Ionicons name="logo-github" size={16} color={C.mute} />
        </Pressable>
        <T size={11.5} color={C.dim} style={{ marginTop: 8, lineHeight: 16 }}>
          Market data is for information only and is not financial advice. Swaps are routed by Jupiter and signed in your wallet.
        </T>
      </View>
      <Credit style={{ marginTop: 16, alignSelf: 'center' }} />
    </ScrollView>
  )
}

function Connected({ address }: { address: string }) {
  const wallet = useMobileWallet()
  const domain = useGetPrimarySkrDomain(address as any)
  const genesis = useHasSeekerGenesisToken(address as any)
  useEffect(() => {
    if (genesis.data !== undefined) prefs.setGenesis(!!genesis.data)
  }, [genesis.data])
  const bal = useQuery({ queryKey: ['bal', address], queryFn: () => walletBalances(address), staleTime: 30_000 })
  const siws = useMutation({
    mutationFn: () => executeWalletSignIn({ account: wallet.account!, cluster: MAINNET.id, session: createSignInSession(), signIn: wallet.signIn, statement: 'Sign in to Hey Tomo' }),
  })
  return (
    <View style={[s.card, { marginTop: 12 }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T din size={20}>{domain.data ? (String(domain.data).endsWith('.skr') ? String(domain.data) : `${domain.data}.skr`) : 'Wallet'}</T>
        {genesis.data ? (
          <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center', backgroundColor: 'rgba(224,168,46,0.15)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
            <Ionicons name="shield-checkmark" size={12} color={C.mustard} />
            <T bold size={11} color={C.mustard2}>Seeker Genesis</T>
          </View>
        ) : null}
      </View>
      <Pressable onPress={() => Clipboard.setStringAsync(address)}>
        <T size={11.5} color={C.mute} style={{ marginTop: 6 }}>{address}</T>
      </Pressable>
      <Row k="SOL" v={bal.data ? (Number(bal.data.lamports) / 1e9).toFixed(4) : '…'} />
      <Row k="USDC" v={bal.data ? (Number(bal.data.usdcBase) / 1e6).toFixed(2) : '…'} />
      <Row k="Alerts from" v={genesis.data ? '3% move (Genesis perk)' : '5% move'} vColor={genesis.data ? C.mustard2 : undefined} />
      <Row k=".skr name" v={domain.isLoading ? '…' : domain.data ? 'Linked' : 'None'} />
      <Row k="Sign in with Solana" v={siws.isSuccess ? 'Signed' : siws.isError ? 'Not signed' : '-'} vColor={siws.isSuccess ? C.up : undefined} />
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        <Button style={{ flex: 1 }} kind="ghost" label={siws.isPending ? 'Waiting' : 'Sign in'} icon="finger-print" onPress={() => siws.mutate()} disabled={siws.isPending} />
        <Button style={{ flex: 1 }} kind="ghost" label="Disconnect" icon="log-out-outline" onPress={() => wallet.disconnect()} />
      </View>
    </View>
  )
}
