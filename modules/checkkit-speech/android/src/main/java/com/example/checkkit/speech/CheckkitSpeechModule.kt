package com.example.checkkit.speech

import android.Manifest
import android.annotation.TargetApi
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import expo.modules.interfaces.permissions.PermissionsResponseListener
import expo.modules.interfaces.permissions.PermissionsStatus
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Locale

// One dictation at a time, recognised only by the system's on-device service.
// API 33 is the floor because it is the first level that reports which
// on-device languages are already installed, so nothing can trigger a download.
class CheckkitSpeechModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private var session: Session? = null

  override fun definition() = ModuleDefinition {
    Name("CheckkitSpeech")

    AsyncFunction("start") { promise: Promise ->
      start(promise)
    }.runOnQueue(Queues.MAIN)

    Function("cancel") {
      onMain { session?.let { finish(it, Outcome.Failed(CANCELLED)) } }
    }

    // onHostPause also fires while the permission dialog is up, so only an
    // active recognition is cancelled here.
    OnActivityEntersBackground {
      onMain { session?.takeIf { it.recognizer != null }?.let { finish(it, Outcome.Failed(CANCELLED)) } }
    }

    OnDestroy {
      onMain { session?.let { finish(it, Outcome.Failed(CANCELLED)) } }
    }
  }

  private fun start(promise: Promise) {
    session?.let { finish(it, Outcome.Failed(CANCELLED)) }
    val context = appContext.reactContext?.applicationContext
    if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
      !SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
    ) {
      promise.reject(UNAVAILABLE.code, UNAVAILABLE.message, null)
      return
    }
    val current = Session(promise)
    session = current
    if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
      listen(context, current)
      return
    }
    val permissions = appContext.permissions
    if (permissions == null) {
      finish(current, Outcome.Failed(PERMISSION))
      return
    }
    try {
      permissions.askForPermissions(
        PermissionsResponseListener { result ->
          val granted = result[Manifest.permission.RECORD_AUDIO]?.status == PermissionsStatus.GRANTED
          onMain {
            if (session !== current) return@onMain
            if (granted) listen(context, current) else finish(current, Outcome.Failed(PERMISSION))
          }
        },
        Manifest.permission.RECORD_AUDIO
      )
    } catch (unavailable: IllegalStateException) {
      finish(current, Outcome.Failed(PERMISSION))
    }
  }

  @TargetApi(Build.VERSION_CODES.TIRAMISU)
  private fun listen(context: Context, current: Session) {
    try {
      checkLanguage(context, current)
    } catch (_: RuntimeException) {
      finish(current, Outcome.Failed(UNAVAILABLE))
    }
  }

  @TargetApi(Build.VERSION_CODES.TIRAMISU)
  private fun checkLanguage(context: Context, current: Session) {
    val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
    current.recognizer = recognizer
    current.timeout = Runnable { finish(current, Outcome.Failed(SPEECH)) }.also {
      main.postDelayed(it, MAX_SESSION_MS)
    }
    recognizer.setRecognitionListener(Listener(current))
    recognizer.checkRecognitionSupport(
      intent(null),
      context.mainExecutor,
      object : RecognitionSupportCallback {
        override fun onSupportResult(support: RecognitionSupport) {
          if (session !== current) return
          val language = installedLanguage(support.installedOnDeviceLanguages)
          if (language == null) {
            finish(current, Outcome.Failed(UNAVAILABLE))
            return
          }
          try {
            recognizer.startListening(intent(language))
          } catch (_: RuntimeException) {
            finish(current, Outcome.Failed(UNAVAILABLE))
          }
        }

        override fun onError(error: Int) {
          if (session === current) finish(current, Outcome.Failed(UNAVAILABLE))
        }
      }
    )
  }

  private inner class Listener(private val current: Session) : RecognitionListener {
    override fun onResults(results: Bundle?) {
      if (session !== current) return
      val text = results
        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
        ?.firstOrNull { it.isNotBlank() }
        ?.trim()
      finish(current, if (text == null) Outcome.Failed(SPEECH) else Outcome.Heard(text))
    }

    override fun onError(error: Int) {
      if (session === current) finish(current, Outcome.Failed(failureFor(error)))
    }

    override fun onReadyForSpeech(params: Bundle?) = Unit
    override fun onBeginningOfSpeech() = Unit
    override fun onRmsChanged(rmsdB: Float) = Unit
    override fun onBufferReceived(buffer: ByteArray?) = Unit
    override fun onEndOfSpeech() = Unit
    override fun onPartialResults(partialResults: Bundle?) = Unit
    override fun onEvent(eventType: Int, params: Bundle?) = Unit
  }

  // Settles the session once and releases the recognizer. Callbacks that
  // arrive afterwards fail the `session === current` check and are dropped.
  private fun finish(current: Session, outcome: Outcome) {
    if (session !== current) return
    session = null
    current.timeout?.let { main.removeCallbacks(it) }
    current.recognizer?.let { recognizer ->
      recognizer.setRecognitionListener(null)
      if (outcome is Outcome.Failed) recognizer.cancel()
      recognizer.destroy()
    }
    current.recognizer = null
    when (outcome) {
      is Outcome.Heard -> current.promise.resolve(outcome.text)
      is Outcome.Failed -> current.promise.reject(outcome.failure.code, outcome.failure.message, null)
    }
  }

  private fun onMain(block: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) block() else main.post(block)
  }

  private class Session(val promise: Promise) {
    var recognizer: SpeechRecognizer? = null
    var timeout: Runnable? = null
  }

  private sealed interface Outcome {
    data class Heard(val text: String) : Outcome
    data class Failed(val failure: Failure) : Outcome
  }

  private class Failure(val code: String, val message: String)

  companion object {
    private const val MAX_SESSION_MS = 60_000L

    private val UNAVAILABLE = Failure("E_UNAVAILABLE", "On-device speech recognition is unavailable.")
    private val PERMISSION = Failure("E_PERMISSION", "Microphone permission was not granted.")
    private val CANCELLED = Failure("E_CANCELLED", "Speech recognition was cancelled.")
    private val SPEECH = Failure("E_SPEECH", "No speech was recognised.")

    private fun intent(language: String?) = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
      putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
      putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
      if (language != null) putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
    }

    // Prefers the exact device locale, then any installed variant of its language.
    private fun installedLanguage(installed: List<String>): String? {
      val device = Locale.getDefault()
      return installed.firstOrNull { it.equals(device.toLanguageTag(), ignoreCase = true) }
        ?: installed.firstOrNull { Locale.forLanguageTag(it).language == device.language }
    }

    private fun failureFor(error: Int): Failure = when (error) {
      SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> PERMISSION
      SpeechRecognizer.ERROR_NETWORK,
      SpeechRecognizer.ERROR_NETWORK_TIMEOUT,
      SpeechRecognizer.ERROR_SERVER,
      SpeechRecognizer.ERROR_SERVER_DISCONNECTED,
      SpeechRecognizer.ERROR_RECOGNIZER_BUSY,
      SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED,
      SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE,
      SpeechRecognizer.ERROR_CANNOT_CHECK_SUPPORT -> UNAVAILABLE
      else -> SPEECH
    }
  }
}
