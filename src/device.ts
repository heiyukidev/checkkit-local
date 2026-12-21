import { isRunningInExpoGo } from 'expo'
import * as Notifications from 'expo-notifications'
import { File, Paths } from 'expo-file-system'
import { shareAsync } from 'expo-sharing'
import { Linking, Platform } from 'react-native'
import type { Data } from './model'

import { alarms, planNotifications } from './reminders'
import { Data as Tagged, Effect, Context, Layer } from 'effect'

class DeviceError extends Tagged.TaggedError('DeviceError')<{ cause: unknown }> {}
const device = <T>(fn: () => Promise<T>) =>
  Effect.tryPromise({ try: fn, catch: (cause) => new DeviceError({ cause }) })
const rawCopy = () => new File(Paths.cache, 'checkkit-recovery.json')
const discardCopy = () => {
  const file = rawCopy()
  if (file.exists) file.delete()
}
const originalData = (body: string) =>
  device(async () => {
    discardCopy()
    const file = rawCopy()
    await file.write(body)
    await shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json' })
  })
const ownsAndroidChannels = () => Platform.OS === 'android' && !isRunningInExpoGo()
const reminderAccess = device(async () => {
  const { granted, canAskAgain } = await Notifications.getPermissionsAsync()
  const exact = ownsAndroidChannels()
    ? (await Notifications.getExactAlarmPermissionsAsync()).granted
    : undefined
  return { notifications: granted, canAskAgain, exact }
})
const notificationSettings = device(() => Linking.openSettings())
const requestExactAlarms = device(() => Notifications.requestExactAlarmPermissionsAsync())

async function reminderChannel(silent: boolean) {
  // Expo Go owns its own channel. Standalone installations own both of these.
  if (!ownsAndroidChannels()) return
  const channelId = silent ? 'silent' : 'reminders'
  await Notifications.setNotificationChannelAsync(channelId, {
    name: silent ? 'Silent reminders' : 'Reminders',
    importance: silent ? Notifications.AndroidImportance.LOW : Notifications.AndroidImportance.HIGH,
  })
  return channelId
}

const testReminder = (sound: boolean) =>
  device(async () => {
    const channelId = await reminderChannel(!sound)
    await Notifications.scheduleNotificationAsync({
      identifier: 'checkkit-test',
      content: { title: 'Checkkit test reminder', sound: sound ? 'default' : false },
      trigger: channelId ? { channelId } : null,
    })
  })

function install() {
  discardCopy()
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: notification.request.content.sound !== null,
      shouldSetBadge: false,
    }),
  })
  return {
    originalData,
    notificationQueue,
    listen,
    reminderAccess,
    notificationSettings,
    requestExactAlarms,
    testReminder,
    pendingAlarms,
  }
}
function listen(handle: (id: string, when: number, action: string) => void) {
  const accept = (event: Notifications.NotificationResponse | null) => {
    const data = event?.notification.request.content.data
    if (!event || typeof data?.checkkitTask !== 'string' || typeof data?.when !== 'number') return
    handle(data.checkkitTask, data.when, event.actionIdentifier)
    Notifications.clearLastNotificationResponse()
  }
  const subscription = Notifications.addNotificationResponseReceivedListener(accept)
  accept(Notifications.getLastNotificationResponse())
  return subscription
}
export class Notifier extends Context.Service<Notifier, ReturnType<typeof install>>()(
  'checkkit/Notifier',
) {}
export const notificationLayer = Layer.effect(
  Notifier,
  Effect.acquireRelease(Effect.sync(install), () =>
    Effect.sync(() => Notifications.setNotificationHandler(null)),
  ),
)
// Keep delayed Android requests cancellable for an hour. Only future alarms are registered.
function pendingAlarms(data: Data, now: number) {
  return alarms(data, now, Platform.OS === 'android' ? now - 60 * 60000 : now)
}
type SyncOptions = { request?: boolean; erase?: boolean; reconcile?: boolean }

function notificationQueue(onError: (reason: string) => void) {
  let pending = Promise.resolve()
  return (data: Data, { request, erase, reconcile }: SyncOptions = {}) => {
    pending = pending
      .then(() =>
        Effect.runPromise(
          device(async () => {
            if (erase) {
              discardCopy()
              await Notifications.cancelAllScheduledNotificationsAsync()
              await Notifications.dismissAllNotificationsAsync()
              return
            }
            const now = Date.now()
            const planned = pendingAlarms(data, now)
            const next = planNotifications(
              planned.filter((a) => a.when > now),
              Platform.OS === 'ios' ? 64 : 450,
            )
            const keep = new Map(next.map((a) => [a.id, a.title]))
            for (const alarm of planned) if (alarm.when <= now) keep.set(alarm.id, alarm.title)
            const scheduled = await Notifications.getAllScheduledNotificationsAsync()
            const ids = new Map(scheduled.map((s) => [s.identifier, s.content.title]))
            for (const old of scheduled)
              if (keep.get(old.identifier) !== old.content.title)
                await Notifications.cancelScheduledNotificationAsync(old.identifier)
            // Expo keeps saved requests when Android drops exact alarms on revocation.
            // Reusing the identifier replaces the OS alarm and applies the current access.
            const replace = reconcile && Platform.OS === 'android'
            if (!next.length && !request) return
            const silent = data.prefs.sound === false
            const channelId = await reminderChannel(silent)
            let permission = await Notifications.getPermissionsAsync()
            if (!permission.granted && request && permission.canAskAgain)
              permission = await Notifications.requestPermissionsAsync()
            if (!permission.granted) {
              if (request) onError('Enable notifications in system settings to receive reminders.')
              return
            }
            if (next.some((n) => n.taskId))
              await Notifications.setNotificationCategoryAsync('checkkitTask', [
                {
                  identifier: 'complete',
                  buttonTitle: 'Complete',
                  options: { opensAppToForeground: true },
                },
                {
                  identifier: 'snooze',
                  buttonTitle: 'Snooze 10 min',
                  options: { opensAppToForeground: true },
                },
              ])
            for (const alarm of next)
              if (replace || ids.get(alarm.id) !== alarm.title)
                await Notifications.scheduleNotificationAsync({
                  identifier: alarm.id,
                  content: {
                    title: alarm.title,
                    sound: silent ? false : 'default',
                    ...(alarm.taskId
                      ? {
                          categoryIdentifier: 'checkkitTask',
                          data: { checkkitTask: alarm.taskId, when: alarm.when },
                        }
                      : {}),
                  },
                  trigger: {
                    type: Notifications.SchedulableTriggerInputTypes.DATE,
                    date: new Date(alarm.when),
                    ...(channelId ? { channelId } : {}),
                  },
                })
          }),
        ),
      )
      .catch((cause) => {
        if (__DEV__) console.warn('Notifications unavailable', cause?.cause?.code ?? cause?._tag)
        onError('Could not update local reminders.')
      })
    return pending
  }
}
