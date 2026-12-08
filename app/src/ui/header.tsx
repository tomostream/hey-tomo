import { Image, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { C } from '@/lib/theme'
import { T } from './kit'
import { WalletChip } from './wallet-chip'

/** App bar with a solid background, so scrolling content never shows through it. */
export function Header({ onHome }: { onHome?: () => void }) {
  const insets = useSafeAreaInsets()
  return (
    <View style={{ paddingTop: insets.top, backgroundColor: C.bg, borderBottomWidth: 1, borderBottomColor: C.line, zIndex: 10 }}>
      <View style={{ height: 56, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable onPress={onHome} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityLabel="Hey Tomo home">
          <Image source={require('../../assets/img/tomo-avatar.jpg')} style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: C.line }} />
          <T din size={22}>
            Hey Tomo
          </T>
        </Pressable>
        <WalletChip />
      </View>
    </View>
  )
}
