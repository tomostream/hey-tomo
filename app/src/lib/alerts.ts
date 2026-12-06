import * as BackgroundTask from 'expo-background-task'
import * as Notifications from 'expo-notifications'
import * as TaskManager from 'expo-task-manager'

import { api } from './api'
import { alertMemory, prefs, watchlist } from './store'
import { refreshWidget } from '../widget/task-handler'

export const ALERT_TASK = 'hey-tomo-watch-moves'

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
})

/** Checks the watchlist against live pools and posts a local notification for every token that moved 5% in an hour. */
export async function checkMoves(): Promise<number> {
  if (!prefs.alertsOn()) return 0
  const mints = watchlist.get().map((w) => w.mint)
  if (!mints.length) return 0
  const { items } = await api.alerts(mints, prefs.alertMove())
  let sent = 0
  for (const a of items) {
    if (Date.now() - alertMemory.last(a.mint) < 60 * 60 * 1000) continue
    alertMemory.mark(a.mint)
    await Notifications.scheduleNotificationAsync({
      content: { title: `${a.symbol} ${a.ch1h >= 0 ? 'up' : 'down'} ${Math.abs(a.ch1h).toFixed(1)}%`, body: a.text, data: { mint: a.mint, url: `heytomo://token/${a.mint}` } },
      trigger: { channelId: 'moves' } as any,
    })
    sent++
  }
  return sent
}

TaskManager.defineTask(ALERT_TASK, async () => {
  try {
    await checkMoves()
    await refreshWidget()
    return BackgroundTask.BackgroundTaskResult.Success
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed
  }
})

export async function setupAlerts() {
  await Notifications.setNotificationChannelAsync('moves', {
    name: 'Watchlist moves',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 120, 80, 120],
    lightColor: '#E0A82E',
  })
  const perm = await Notifications.getPermissionsAsync()
  if (!perm.granted && perm.canAskAgain) await Notifications.requestPermissionsAsync()
  const registered = await TaskManager.isTaskRegisteredAsync(ALERT_TASK)
  if (!registered) await BackgroundTask.registerTaskAsync(ALERT_TASK, { minimumInterval: 15 })
}
