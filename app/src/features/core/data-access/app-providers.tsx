import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AppIdentity } from '@wallet-ui/react-native-kit'
import { createSolanaMainnet, MobileWalletProvider } from '@wallet-ui/react-native-kit'
import { HeroUINativeProvider } from 'heroui-native/provider'
import { StatusBar } from 'expo-status-bar'
import { View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import type { ReactNode } from 'react'

import { C } from '@/lib/theme'

const identity: AppIdentity = { name: 'Hey Tomo', uri: 'https://heytomo.tomo-ai.fun', icon: 'icon.png' }
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 30_000 } } })
// Hey Tomo trades real tokens, so the wallet always talks to mainnet.
export const MAINNET = createSolanaMainnet({ url: 'https://api.mainnet-beta.solana.com', label: 'Mainnet' })

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <HeroUINativeProvider config={{ devInfo: { stylingPrinciples: false } }}>
        <QueryClientProvider client={queryClient}>
          <MobileWalletProvider cluster={MAINNET} identity={identity}>
            <View style={{ flex: 1, backgroundColor: C.bg }}>
              {children}
              <StatusBar style="light" />
            </View>
          </MobileWalletProvider>
        </QueryClientProvider>
      </HeroUINativeProvider>
    </GestureHandlerRootView>
  )
}
