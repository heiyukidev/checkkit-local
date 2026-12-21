// Android recreates a task's activity with the intent that started the task. When a
// home screen widget started it, a later launcher tap after process death would
// replay that widget link through Linking.getInitialURL and open the shortcut again.
const { withMainActivity } = require('expo/config-plugins')

const marker = 'checkkit-widget-relaunch'

const restoredWidgetGuard = `    // ${marker}: a restored activity is not a new widget tap.
    val restored = savedInstanceState != null ||
      (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0
    val link = intent.data
    if (restored && intent.action == Intent.ACTION_VIEW && link != null &&
        link.scheme == packageName && link.host == "widget") {
      setIntent(
        Intent(Intent.ACTION_MAIN)
          .addCategory(Intent.CATEGORY_LAUNCHER)
          .setClass(this, MainActivity::class.java)
          .setFlags(intent.flags)
      )
    }
`

const latestIntent = `
  // ${marker}: React Native drops links that arrive before the app is ready, so keep
  // the latest one where Linking.getInitialURL reads it.
  override fun onNewIntent(intent: Intent) {
    setIntent(intent)
    super.onNewIntent(intent)
  }
`

function replaceOnce(source, anchor, replacement) {
  const at = source.indexOf(anchor)
  if (at < 0 || source.indexOf(anchor, at + 1) >= 0) {
    throw new Error('Unexpected MainActivity.kt: expected one ' + JSON.stringify(anchor))
  }
  return source.slice(0, at) + replacement + source.slice(at + anchor.length)
}

function guardWidgetRelaunch(source) {
  if (source.includes(marker)) return source
  if (/\bfun onNewIntent\b/.test(source)) throw new Error('MainActivity.kt already handles new intents')
  let next = replaceOnce(
    source,
    '\nimport android.os.Bundle\n',
    '\nimport android.content.Intent\nimport android.os.Bundle\n',
  )
  next = replaceOnce(
    next,
    '  override fun onCreate(savedInstanceState: Bundle?) {\n',
    '  override fun onCreate(savedInstanceState: Bundle?) {\n' + restoredWidgetGuard,
  )
  return replaceOnce(
    next,
    '    super.onCreate(null)\n  }\n',
    '    super.onCreate(null)\n  }\n' + latestIntent,
  )
}

const withWidgetRelaunch = (config) =>
  withMainActivity(config, (activity) => {
    if (activity.modResults.language !== 'kt') throw new Error('Expected a Kotlin MainActivity')
    activity.modResults.contents = guardWidgetRelaunch(activity.modResults.contents)
    return activity
  })

module.exports = withWidgetRelaunch
module.exports.guardWidgetRelaunch = guardWidgetRelaunch
