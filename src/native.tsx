import React, { useEffect, useMemo, useState } from 'react'
import { AppState, Appearance, BackHandler, Dimensions, Text, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import { openDatabaseSync } from 'expo-sqlite'
import { Effect, Exit, Fiber } from 'effect'
import { Renderer } from 'effect/ui'
import { makeNativeHost } from './nativeHost'
import { Checkkit, back, type Output } from './app'
import { change, day, type Patch, type Model, type Msg } from './model'
import { initial, fresh } from './initial'
import { SoundPlayer, soundLayer } from './soundPlayer'
import { focusSound } from './noise'
import { Speech, speechLayer } from './speech'
import { WidgetLinks, widgetLayer } from './widgetLinks'
import { AppUpdates, updateLayer } from './updates'
import { Storage, storageLayer } from './store'
import { Notifier, notificationLayer } from './device'
import { Attachments, attachmentsLayer } from './files'
import { sameAlarms } from './reminders'

export function App() {
  const { host, Surface, container } = useMemo(() => makeNativeHost(), [])
  const [dark, setDark] = useState(true)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const program = Effect.gen(function* () {
      const storage = yield* Storage
      const updater = yield* AppUpdates
      const version = updater.version
      const updates = version
        ? { version, enabled: yield* storage.updatesEnabled().pipe(Effect.orElseSucceed(() => false)) }
        : undefined
      const now = Date.now()
      const files = yield* Attachments
      const notifier = yield* Notifier
      const play = yield* SoundPlayer
      const speech = yield* Speech
      const widgets = yield* WidgetLinks
      const loaded = yield* Effect.exit(storage.load(now))
      let recovering = Exit.isFailure(loaded)
      let saved = Exit.isSuccess(loaded) ? loaded.value : fresh(now)
      const report = (message: string) => (cause: unknown) => {
        if (__DEV__)
          console.warn(message, cause instanceof Error ? cause.name : 'Device operation failed')
        send({ error: message, busy: undefined })
      }
      yield* Effect.ignore(files.cleanupExports)
      const display = () => ({
        dark: Appearance.getColorScheme() === 'dark',
        width: Dimensions.get('window').width,
        height: Dimensions.get('window').height,
      })
      const theme = () =>
        setDark(saved.prefs.theme === 'system' ? display().dark : saved.prefs.theme === 'dark')
      theme()
      let send: (patch: Patch) => void = () => {}
      let read: () => Model | undefined = () => undefined
      function updateSound(active = AppState.currentState === 'active') {
        const sound = active && !recovering ? focusSound(saved, Date.now()) : 'Off'
        if (Exit.isFailure(Effect.runSyncExit(play(sound))))
          send({ error: 'Could not play focus sound.' })
      }
      const sync = notifier.notificationQueue((error) => send({ error }))
      function refreshAccess() {
        Effect.runPromise(notifier.reminderAccess)
          .then((reminderAccess) => send({ reminderAccess }))
          .catch(() => send({ error: 'Could not check reminder permissions.' }))
      }
      function resumeReminders() {
        refreshAccess()
        if (!recovering) sync(saved, { reconcile: true })
      }
      function clean(draft?: (typeof saved.tasks)[number] | null) {
        if (Exit.isFailure(Effect.runSyncExit(files.pruneFiles(saved, draft))))
          send({ error: 'Could not clear unused attachments.' })
      }
      if (!recovering) clean()
      function persist(data: Model['data'], action?: Patch['action'], draft?: Model['editor']) {
        const erase = action === 'erase'
        const result = Effect.runSyncExit(erase ? storage.erase() : storage.save(data))
        if (Exit.isFailure(result)) {
          if (__DEV__) console.warn('Local storage write failed')
          send({
            error: 'Changes could not be saved to this device.',
            data: saved,
            recovery: recovering,
            busy: undefined,
          })
          return false
        }
        if (erase) Effect.runFork(Effect.ignore(files.cleanupExports))
        const time = Date.now()
        const before = notifier.pendingAlarms(saved, time)
        const after = notifier.pendingAlarms(data, time)
        const known = new Set(before.map((a) => a.id))
        const request =
          action === 'notify' ||
          (action !== 'import' && after.some((a) => a.when > time && !known.has(a.id)))
        const oldFiles = saved.tasks.flatMap((t) => t.attachments ?? [])
        const kept = new Set(data.tasks.flatMap((t) => t.attachments ?? []))
        saved = data
        recovering = false
        updateSound()
        if (erase || action === 'import' || oldFiles.some((name) => !kept.has(name))) clean(draft)
        theme()
        if (erase || request || action === 'import' || !sameAlarms(before, after)) {
          const updated = sync(saved, { request, erase, reconcile: action === 'notify' })
          if (request) void updated.then(refreshAccess)
        }
        return true
      }
      let pending: Output | undefined
      let writing: ReturnType<typeof setTimeout> | undefined
      function flush() {
        clearTimeout(writing)
        const job = pending
        pending = undefined
        if (job) persist(job.data, job.action, job.draft)
      }
      let speechSession = 0
      function cancelSpeech() {
        speechSession++
        Effect.runSyncExit(speech.cancel)
      }
      function listen() {
        const session = ++speechSession
        Effect.runFork(
          speech.listen.pipe(
            Effect.match({
              onSuccess: (transcript) => {
                if (session === speechSession) send({ speechResult: { transcript } })
              },
              onFailure: ({ code }) => {
                if (session === speechSession) send({ speechResult: { code } })
              },
            }),
          ),
        )
      }
      const root = yield* Renderer.mount<
        'Checkkit',
        { initial: Model; clock?: () => number },
        Model,
        Msg,
        Output,
        never,
        never
      >(
        Checkkit,
        {
          initial: { ...initial(saved, now), ...display(), updates, recovery: recovering },
          clock: Date.now,
        },
        container,
        {
          onEmit: ({ data, action, file, draft, speech }) => {
            if (speech === 'listen') listen()
            if (speech === 'cancel') cancelSpeech()
            if (speech && !action && !draft && data === saved) return
            if (action === 'notificationSettings') {
              Effect.runPromise(notifier.notificationSettings).catch(
                report('Could not open system settings.'),
              )
              return
            }
            if (action === 'exactAlarms') {
              Effect.runPromise(notifier.requestExactAlarms)
                .then(refreshAccess)
                .catch(report('Could not open Alarms & reminders in system settings.'))
              return
            }
            if (action === 'testReminder') {
              Effect.runPromise(notifier.testReminder(data.prefs.sound !== false)).catch(
                report('Could not send a test reminder. Check notification settings.'),
              )
              return
            }
            if (action === 'toggleUpdates') {
              const current = read()?.updates
              if (!current) return
              const enabled = !current.enabled
              if (Exit.isSuccess(Effect.runSyncExit(storage.setUpdatesEnabled(enabled))))
                send({ updates: { ...current, enabled } })
              else send({ error: 'Could not save your update preference.' })
              return
            }
            if (action === 'flush') {
              flush()
              return
            }
            if (action === 'raw') {
              Effect.runPromise(
                storage
                  .original()
                  .pipe(
                    Effect.flatMap((raw) =>
                      raw ? notifier.originalData(raw) : Effect.fail(new Error('Missing local copy')),
                    ),
                  ),
              ).catch(report('Could not export the original copy.'))
              return
            }
            if (action === 'import') {
              flush()
              Effect.runPromise(files.importBackup)
                .then((data) => {
                  if (!data) {
                    send({ busy: undefined, panel: '' })
                    return
                  }
                  if (!persist(data, 'import')) {
                    if (!recovering) clean()
                    send({ panel: '' })
                    return
                  }
                  send({
                    ...initial(data, Date.now()),
                    ...display(),
                    busy: undefined,
                    recovery: false,
                    undo: undefined,
                  })
                })
                .catch((cause) => {
                  send({ panel: '' })
                  report('Could not restore this backup. Your current data is unchanged.')(cause)
                })
              return
            }
            if (action === 'export') {
              flush()
              Effect.runPromise(files.exportBackup(data)).catch(report('Could not export data.'))
              return
            }
            if (action === 'prune') {
              clean(draft)
              return
            }
            if (action === 'attach' && draft) {
              Effect.runPromise(files.pickAttachment)
                .then((name) => {
                  if (!name) return
                  const state = read()
                  const active = state?.editor
                  if (!state || active?.id !== draft.id) {
                    clean(active)
                    return
                  }
                  const editor = { ...active, attachments: [...(active.attachments ?? []), name] }
                  send({
                    editor,
                    save: state.quick
                      ? undefined
                      : { tasks: state.data.tasks.map((t) => (t.id === editor.id ? editor : t)) },
                  })
                })
                .catch(report('Could not copy this file.'))
              return
            }
            if (action === 'preview' && file) {
              Effect.runPromise(files.preview(file)).catch(
                report('No preview is available for this file.'),
              )
              return
            }
            clearTimeout(writing)
            pending = undefined
            if (
              !action &&
              draft &&
              data.tasks !== saved.tasks &&
              draft.attachments === saved.tasks.find((t) => t.id === draft.id)?.attachments
            ) {
              pending = { data, draft }
              writing = setTimeout(flush, 250)
            } else persist(data, action, draft)
          },
        },
      )
      read = root.model
      send = (patch) => root.send(change(patch))
      function tick(force = false) {
        const t = Date.now()
        const model = root.model()
        if (!model || model.recovery || model.busy) return
        if (
          force ||
          !!model.undo ||
          model.tab === 'focus' ||
          model.data.timer.started !== null ||
          day(t) !== day(model.now) ||
          t - model.now > 3000
        )
          send({ action: 'tick', now: t })
      }
      tick(true)
      updateSound()
      resumeReminders()
      // A newer reader may recover the notebook. Only the device switch gates downloads.
      if (updates?.enabled) yield* Effect.forkScoped(Effect.ignore(updater.download))
      yield* widgets
        .listen((shortcut) => send({ shortcut }))
        .pipe(
          Effect.tapError(({ operation }) =>
            Effect.sync(() =>
              send({
                error:
                  operation === 'listen'
                    ? 'Widget shortcuts are unavailable.'
                    : 'Could not open this shortcut.',
              }),
            ),
          ),
          Effect.ignore,
          Effect.forkScoped,
        )
      const timer = setInterval(() => tick(), 1000)
      const listeners = [
        notifier.listen((id, when, action) => {
          send({ reminder: { id, when, action, received: Date.now() } })
        }),
        Appearance.addChangeListener(() => {
          theme()
          send(display())
        }),
        Dimensions.addEventListener('change', () => send(display())),
        BackHandler.addEventListener('hardwareBackPress', () => {
          const model = root.model()
          if (!model || !back(model)) return false
          send({ action: 'back' })
          return true
        }),
        AppState.addEventListener('change', (state) => {
          flush()
          updateSound(state === 'active')
          if (state === 'active' && !recovering && !read()?.busy) {
            tick(true)
            resumeReminders()
          }
        }),
      ]
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          flush()
          cancelSpeech()
          clearInterval(timer)
          for (const l of listeners) l.remove()
        }),
      )
      yield* Effect.never
    }).pipe(
      Effect.scoped,
      Effect.provide(Renderer.layer(host)),
      Effect.provide(updateLayer),
      Effect.provide(speechLayer),
      Effect.provide(widgetLayer),
      Effect.provide(notificationLayer),
      Effect.provide(soundLayer),
      Effect.provide(attachmentsLayer),
      Effect.provide(storageLayer(() => openDatabaseSync('checkkit.db'))),
      Effect.catchCause((cause) =>
        Effect.sync(() => {
          if (__DEV__)
            console.warn(
              'Could not start Checkkit',
              cause.reasons.map((r) => r._tag),
            )
          setFailed(true)
        }),
      ),
    )
    const fiber = Effect.runFork(program)
    return () => {
      Effect.runFork(Fiber.interrupt(fiber))
    }
  }, [container, host])
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: dark ? '#010101' : '#f5f5f5' }}>
        <StatusBar style={dark ? 'light' : 'dark'} />
        {failed ? (
          <View className="flex-1 items-center justify-center p-8">
            <Text style={{ color: dark ? 'white' : 'black' }}>
              Could not open Checkkit. Your saved data has been preserved.
            </Text>
          </View>
        ) : (
          <Surface />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  )
}
