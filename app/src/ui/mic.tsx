import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import { Pressable } from 'react-native'

import { C } from '@/lib/theme'

/** Hold-to-talk button. Big on Home, compact next to the trade buttons. */
export function Mic({ size = 76, listening, onIn, onOut }: { size?: number; listening: boolean; onIn: () => void; onOut: () => void }) {
  const ring = Math.max(4, Math.round(size / 10))
  return (
    <Pressable
      onPressIn={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined)
        onIn()
      }}
      onPressOut={onOut}
      accessibilityLabel="Hold to talk"
      hitSlop={8}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: listening ? C.mustard2 : C.mustard,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: ring,
        borderColor: 'rgba(224,168,46,0.18)',
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <Ionicons name={listening ? 'radio' : 'mic'} size={Math.round(size * 0.4)} color={C.bg} />
    </Pressable>
  )
}
