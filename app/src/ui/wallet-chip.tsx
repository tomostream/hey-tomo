import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { router } from 'expo-router'
import { Pressable, View } from 'react-native'

import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { short } from '@/lib/format'
import { C } from '@/lib/theme'
import { T } from './kit'

function Named({ address }: { address: string }) {
  const domain = useGetPrimarySkrDomain(address as any)
  const name = (domain.data as any)?.domain ?? (typeof domain.data === 'string' ? domain.data : null)
  return (
    <T bold size={12.5} numberOfLines={1}>
      {name ? (String(name).endsWith('.skr') ? name : `${name}.skr`) : short(address)}
    </T>
  )
}

export function WalletChip() {
  const wallet = useMobileWallet()
  const addr = wallet.account?.address
  return (
    <Pressable
      onPress={() => (addr ? router.push('/profile') : wallet.connect().catch(() => undefined))}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: 'rgba(16,14,12,0.72)', borderWidth: 1, borderColor: C.line, borderRadius: 20, paddingVertical: 5, paddingLeft: 5, paddingRight: 11, maxWidth: 170 }}
    >
      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: addr ? C.mustard : C.bg3, borderWidth: addr ? 0 : 1, borderColor: C.line }} />
      {addr ? (
        <Named address={addr} />
      ) : (
        <T bold size={12.5}>
          Connect
        </T>
      )}
    </Pressable>
  )
}
