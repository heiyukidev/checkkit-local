import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const withWidgetRelaunch = require('./withWidgetRelaunch.js')
const { guardWidgetRelaunch } = withWidgetRelaunch as {
  guardWidgetRelaunch: (source: string) => string
}

// The MainActivity that Expo prebuild starts from, so a template change fails here first.
const template = execFileSync('tar', [
  '-xzOf',
  'node_modules/expo/template.tgz',
  'package/android/app/src/main/java/com/helloworld/MainActivity.kt',
]).toString()

const count = (source: string, text: string) => source.split(text).length - 1

it('clears only a restored widget link before React Native reads the launch intent', () => {
  const activity = guardWidgetRelaunch(template)
  expect(count(activity, 'import android.content.Intent\n')).toBe(1)
  const onCreate = activity.slice(
    activity.indexOf('override fun onCreate'),
    activity.indexOf('super.onCreate(null)'),
  )
  expect(onCreate).toContain('savedInstanceState != null')
  expect(onCreate).toContain('Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY')
  expect(onCreate).toContain('intent.action == Intent.ACTION_VIEW')
  expect(onCreate).toContain('link.scheme == packageName && link.host == "widget"')
  expect(onCreate.indexOf('setIntent(')).toBeLessThan(onCreate.indexOf('setTheme('))
  expect(activity).toContain('super.onCreate(null)\n  }\n')
})

it('keeps each new widget tap for Linking.getInitialURL, even before the app is ready', () => {
  const activity = guardWidgetRelaunch(template)
  expect(
    count(
      activity,
      'override fun onNewIntent(intent: Intent) {\n    setIntent(intent)\n    super.onNewIntent(intent)\n  }',
    ),
  ).toBe(1)
  // The method sits between members, leaving the template's doc comments attached.
  expect(activity).toContain('  }\n\n  /**\n   * Returns the name of the main component')
})

it('applies once and refuses an unfamiliar MainActivity', () => {
  const activity = guardWidgetRelaunch(template)
  expect(guardWidgetRelaunch(activity)).toBe(activity)
  expect(() =>
    guardWidgetRelaunch(template.replace('super.onCreate(null)', 'super.onCreate(savedInstanceState)')),
  ).toThrow(/super\.onCreate\(null\)/)
  expect(() =>
    guardWidgetRelaunch(
      template.replace(
        '  override fun getMainComponentName',
        '  override fun onNewIntent(intent: Intent) {}\n  override fun getMainComponentName',
      ),
    ),
  ).toThrow(/already handles new intents/)
})

it('runs during prebuild of a runtime that includes it', async () => {
  const { expo } = JSON.parse(readFileSync('app.json', 'utf8'))
  expect(expo.plugins).toContain('./plugins/withWidgetRelaunch')
  expect(expo.version).toBe('1.1.1')

  const { compileModsAsync } = require('expo/config-plugins')
  const project = mkdtempSync(join(tmpdir(), 'checkkit-prebuild-'))
  try {
    const sources = join(project, 'android/app/src/main/java/com/helloworld')
    mkdirSync(sources, { recursive: true })
    writeFileSync(join(sources, 'MainActivity.kt'), template)
    await compileModsAsync(withWidgetRelaunch({ name: 'Checkkit', slug: 'checkkit' }), {
      projectRoot: project,
      platforms: ['android'],
    })
    expect(readFileSync(join(sources, 'MainActivity.kt'), 'utf8')).toBe(guardWidgetRelaunch(template))
  } finally {
    rmSync(project, { recursive: true, force: true })
  }
})
