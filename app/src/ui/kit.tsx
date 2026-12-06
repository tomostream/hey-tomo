import Ionicons from '@expo/vector-icons/Ionicons'
import { useState, type ReactNode } from 'react'
import { Image, Linking, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg'

import { C, F } from '@/lib/theme'

export function T({ children, style, din, bold, color, size, numberOfLines }: { children: ReactNode; style?: StyleProp<TextStyle>; din?: boolean; bold?: boolean; color?: string; size?: number; numberOfLines?: number }) {
  return (
    <Text numberOfLines={numberOfLines} style={[{ color: color ?? C.ink, fontFamily: din ? F.din : bold ? F.bold : F.body, fontSize: size ?? 14 }, style]}>
      {children}
    </Text>
  )
}

export function TokenLogo({ uri, symbol, size = 36 }: { uri?: string | null; symbol?: string; size?: number }) {
  const [bad, setBad] = useState(false)
  if (!uri || bad || /\.svg(\?|$)/i.test(uri) || uri.includes('missing')) {
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.bg3, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
        <T din size={size * 0.42} color={C.mustard}>
          {(symbol ?? '?').replace(/^\$/, '').slice(0, 1).toUpperCase()}
        </T>
      </View>
    )
  }
  return <Image source={{ uri }} onError={() => setBad(true)} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.bg3 }} />
}

export function Credit({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable onPress={() => Linking.openURL('https://www.coingecko.com/en/api?utm_source=hey-tomo&utm_medium=referral')} style={[{ flexDirection: 'row', alignItems: 'center', gap: 6 }, style]} accessibilityLabel="Powered by CoinGecko API">
      <T size={10.5} color={C.dim}>
        Powered by
      </T>
      <Image source={require('../../assets/img/coingecko-api.png')} style={{ width: 88, height: 16 }} resizeMode="contain" />
    </Pressable>
  )
}

export function Change({ v, size = 13 }: { v: number | null | undefined; size?: number }) {
  if (v == null) return null
  return (
    <T bold size={size} color={v >= 0 ? C.up : C.down}>
      {`${v >= 0 ? '+' : ''}${v.toFixed(Math.abs(v) < 1 ? 2 : 1)}%`}
    </T>
  )
}

export function Spark({ points, width, height, color, fill = false }: { points: number[]; width: number; height: number; color?: string; fill?: boolean }) {
  if (points.length < 2) return <View style={{ width, height }} />
  const min = Math.min(...points)
  const max = Math.max(...points)
  const span = max - min || 1
  const step = width / (points.length - 1)
  const pts = points.map((p, i) => [i * step, height - 4 - ((p - min) / span) * (height - 8)])
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')
  const col = color ?? (points[points.length - 1] >= points[0] ? C.up : C.down)
  return (
    <Svg width={width} height={height}>
      {fill ? (
        <>
          <Defs>
            <LinearGradient id="g" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={col} stopOpacity={0.25} />
              <Stop offset="1" stopColor={col} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d={`${d} L${width} ${height} L0 ${height} Z`} fill="url(#g)" />
        </>
      ) : null}
      <Path d={d} stroke={col} strokeWidth={fill ? 2 : 1.6} fill="none" strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  )
}

export function Button({ label, onPress, kind = 'primary', icon, disabled, style }: { label: string; onPress: () => void; kind?: 'primary' | 'ghost'; icon?: keyof typeof Ionicons.glyphMap; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const primary = kind === 'primary'
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.btn,
        primary ? { backgroundColor: C.mustard } : { backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line },
        { opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={18} color={primary ? C.bg : C.ink} /> : null}
      <T bold size={15} color={primary ? C.bg : C.ink}>
        {label}
      </T>
    </Pressable>
  )
}

export function Row({ k, v, vColor }: { k: string; v: ReactNode; vColor?: string }) {
  return (
    <View style={s.row}>
      <T size={13} color={C.mute}>
        {k}
      </T>
      {typeof v === 'string' ? (
        <T bold size={13} color={vColor}>
          {v}
        </T>
      ) : (
        v
      )}
    </View>
  )
}

export function Stat({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ width: '50%', paddingVertical: 8, paddingRight: 8 }}>
      <T size={11} color={C.mute}>
        {k}
      </T>
      <T din size={18} style={{ marginTop: 2 }}>
        {v}
      </T>
    </View>
  )
}

export const s = StyleSheet.create({
  btn: { height: 52, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 18 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.line },
  card: { backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line, borderRadius: 20, padding: 16 },
})
