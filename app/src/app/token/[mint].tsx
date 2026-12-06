import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api } from '@/lib/api'
import { useWatchlist, watchlist } from '@/lib/store'
import { C } from '@/lib/theme'
import { playLine } from '@/lib/voice'
import { Button, T } from '@/ui/kit'
import { ReviewSheet } from '@/ui/review-sheet'
import { TokenCard } from '@/ui/token-card'

export default function TokenScreen() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
  const insets = useSafeAreaInsets()
  const list = useWatchlist()
  const q = useQuery({ queryKey: ['token', mint], queryFn: () => api.token(mint!), enabled: !!mint })
  const [review, setReview] = useState(false)
  const watching = list.some((w) => w.mint === mint)

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 12, height: insets.top + 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={{ padding: 6 }}>
          <Ionicons name="chevron-back" size={24} color={C.ink} />
        </Pressable>
        {q.data ? (
          <Pressable
            hitSlop={10}
            style={{ padding: 6 }}
            onPress={() => {
              if (watching) {
                watchlist.remove(q.data.mint)
                playLine('watch_removed')
              } else {
                watchlist.add({ mint: q.data.mint, symbol: q.data.symbol, image: q.data.image })
                playLine('watch_added')
              }
            }}
          >
            <Ionicons name={watching ? 'star' : 'star-outline'} size={22} color={watching ? C.mustard : C.ink} />
          </Pressable>
        ) : null}
      </View>
      {q.isLoading ? <ActivityIndicator color={C.mustard} style={{ marginTop: 60 }} /> : null}
      {q.error ? (
        <T color={C.mute} style={{ margin: 20 }}>
          {String((q.error as Error).message)}
        </T>
      ) : null}
      {q.data ? (
        <>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 110 }}>
            <TokenCard card={q.data} />
          </ScrollView>
          <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 12 }}>
            <Button label={`Buy ${q.data.symbol}`} onPress={() => { playLine('review'); setReview(true) }} />
          </View>
          {review ? <ReviewSheet card={q.data} initialAmount={0.05} initialUnit="sol" onClose={() => setReview(false)} /> : null}
        </>
      ) : null}
    </View>
  )
}
