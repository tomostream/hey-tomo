import '../global.css'
import '@/lib/alerts'

import { useFonts } from 'expo-font'
import * as Notifications from 'expo-notifications'
import { router, Stack } from 'expo-router'

import { speakAnswer } from '@/lib/voice'
import { refreshWidget } from '@/widget/task-handler'
import * as SplashScreen from 'expo-splash-screen'
import { useEffect } from 'react'

import { AppProviders } from '@/features/core/data-access/app-providers'
import { setupAlerts } from '@/lib/alerts'
import { C, fonts } from '@/lib/theme'

SplashScreen.preventAutoHideAsync().catch(() => undefined)

export default function Layout() {
  const [loaded] = useFonts(fonts)

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync().catch(() => undefined)
  }, [loaded])

  useEffect(() => {
    setupAlerts().catch(() => undefined)
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const mint = r.notification.request.content.data?.mint
      if (typeof mint === 'string') router.push({ pathname: '/token/[mint]', params: { mint } })
      const body = r.notification.request.content.body
      speakAnswer({ lead: 'heads_up', spoken: body })
    })
    refreshWidget().catch(() => undefined)
    return () => sub.remove()
  }, [])

  if (!loaded) return null
  return (
    <AppProviders>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: 'slide_from_right' }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="token/[mint]" />
      </Stack>
    </AppProviders>
  )
}
