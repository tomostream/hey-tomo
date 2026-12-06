import Ionicons from '@expo/vector-icons/Ionicons'
import { Tabs } from 'expo-router/js-tabs'

import { C, F } from '@/lib/theme'

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: C.bg },
        tabBarActiveTintColor: C.ink,
        tabBarInactiveTintColor: C.dim,
        tabBarLabelStyle: { fontFamily: F.bold, fontSize: 11 },
        tabBarStyle: { backgroundColor: C.bg, borderTopColor: C.line, height: 68, paddingTop: 6 },
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Talk', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'mic' : 'mic-outline'} size={22} color={color as string} /> }} />
      <Tabs.Screen name="watchlist" options={{ title: 'Watchlist', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'pulse' : 'pulse-outline'} size={22} color={color as string} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'person' : 'person-outline'} size={22} color={color as string} /> }} />
    </Tabs>
  )
}
