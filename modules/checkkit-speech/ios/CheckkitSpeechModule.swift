import AVFoundation
import ExpoModulesCore
import Speech

// One dictation at a time, recognised only on the device. Recognition fails
// with E_UNAVAILABLE rather than falling back to Apple's servers, and the
// buffer request never asks for an asset download.
public final class CheckkitSpeechModule: Module {
  private var session: Session?

  public func definition() -> ModuleDefinition {
    Name("CheckkitSpeech")

    AsyncFunction("start") { (promise: Promise) in
      self.start(promise)
    }.runOnQueue(.main)

    Function("cancel") {
      DispatchQueue.main.async { self.cancelActive() }
    }

    // Permission alerts only resign active, so they never reach this.
    OnAppEntersBackground {
      DispatchQueue.main.async { self.cancelActive() }
    }

    OnDestroy {
      DispatchQueue.main.async { self.cancelActive() }
    }
  }

  private func cancelActive() {
    if let current = session {
      finish(current, .failed(.cancelled))
    }
  }

  private func start(_ promise: Promise) {
    cancelActive()
    guard let recognizer = SFSpeechRecognizer(), recognizer.supportsOnDeviceRecognition else {
      Failure.unavailable.reject(promise)
      return
    }
    let current = Session(promise: promise, recognizer: recognizer)
    session = current
    authorizeSpeech(current) { [weak self] in
      self?.authorizeMicrophone(current) { [weak self] in
        self?.listen(current)
      }
    }
  }

  private func authorizeSpeech(_ current: Session, then next: @escaping () -> Void) {
    switch SFSpeechRecognizer.authorizationStatus() {
    case .authorized:
      next()
    case .notDetermined:
      SFSpeechRecognizer.requestAuthorization { status in
        DispatchQueue.main.async {
          guard self.session === current else { return }
          if status == .authorized { next() } else { self.finish(current, .failed(.permission)) }
        }
      }
    default:
      finish(current, .failed(.permission))
    }
  }

  private func authorizeMicrophone(_ current: Session, then next: @escaping () -> Void) {
    let resume: (Bool) -> Void = { granted in
      DispatchQueue.main.async {
        guard self.session === current else { return }
        if granted { next() } else { self.finish(current, .failed(.permission)) }
      }
    }
    if #available(iOS 17.0, *) {
      switch AVAudioApplication.shared.recordPermission {
      case .granted: next()
      case .undetermined: AVAudioApplication.requestRecordPermission(completionHandler: resume)
      default: finish(current, .failed(.permission))
      }
    } else {
      let audio = AVAudioSession.sharedInstance()
      switch audio.recordPermission {
      case .granted: next()
      case .undetermined: audio.requestRecordPermission(resume)
      default: finish(current, .failed(.permission))
      }
    }
  }

  private func listen(_ current: Session) {
    guard current.recognizer.isAvailable else {
      finish(current, .failed(.unavailable))
      return
    }
    let audio = AVAudioSession.sharedInstance()
    // The session is shared with expo-audio playback, so its setup is put back.
    current.savedAudio = (audio.category, audio.mode, audio.categoryOptions)
    do {
      try audio.setCategory(.record, mode: .measurement, options: [])
      try audio.setActive(true, options: .notifyOthersOnDeactivation)
      current.activatedAudio = true
    } catch {
      finish(current, .failed(.unavailable))
      return
    }

    let input = current.engine.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else {
      finish(current, .failed(.unavailable))
      return
    }

    let request = SFSpeechAudioBufferRecognitionRequest()
    request.requiresOnDeviceRecognition = true
    request.shouldReportPartialResults = true
    request.taskHint = .dictation
    if #available(iOS 16.0, *) {
      request.addsPunctuation = true
    }
    current.request = request

    input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
      request.append(buffer)
    }
    current.tapInstalled = true
    current.engine.prepare()
    do {
      try current.engine.start()
    } catch {
      finish(current, .failed(.unavailable))
      return
    }

    current.interruption = NotificationCenter.default.addObserver(
      forName: AVAudioSession.interruptionNotification,
      object: audio,
      queue: .main
    ) { [weak self] notification in
      let type = (notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt)
        .flatMap(AVAudioSession.InterruptionType.init(rawValue:))
      if type == .began {
        self?.finish(current, .failed(.cancelled))
      }
    }

    current.recognizer.queue = .main
    current.task = current.recognizer.recognitionTask(with: request) { [weak self] result, error in
      self?.handle(current, result: result, error: error)
    }
    schedule(current, after: Self.noSpeechSeconds) { [weak self] in
      self?.finish(current, .failed(.speech))
    }
    current.cap = Self.timer(after: Self.maxSessionSeconds) { [weak self] in
      self?.endAudio(current)
    }
  }

  private func handle(_ current: Session, result: SFSpeechRecognitionResult?, error: Error?) {
    guard session === current else { return }
    if let result {
      let text = result.bestTranscription.formattedString.trimmingCharacters(in: .whitespacesAndNewlines)
      if !text.isEmpty {
        current.transcript = text
      }
      if result.isFinal {
        finishWithTranscript(current)
      } else if !text.isEmpty && !current.endedAudio {
        schedule(current, after: Self.silenceSeconds) { [weak self] in
          self?.endAudio(current)
        }
      }
      return
    }
    if error != nil {
      if current.endedAudio && current.transcript != nil {
        finishWithTranscript(current)
      } else {
        finish(current, .failed(current.recognizer.isAvailable ? .speech : .unavailable))
      }
    }
  }

  // Stops listening and waits briefly for the final result.
  private func endAudio(_ current: Session) {
    guard session === current, !current.endedAudio else { return }
    current.endedAudio = true
    current.stopCapture()
    current.request?.endAudio()
    schedule(current, after: Self.finalResultSeconds) { [weak self] in
      self?.finishWithTranscript(current)
    }
  }

  private func finishWithTranscript(_ current: Session) {
    if let text = current.transcript {
      finish(current, .heard(text))
    } else {
      finish(current, .failed(.speech))
    }
  }

  private func schedule(_ current: Session, after seconds: TimeInterval, _ block: @escaping () -> Void) {
    current.timer?.invalidate()
    current.timer = Self.timer(after: seconds, block)
  }

  // Common modes keep the timers firing while a list is scrolling.
  private static func timer(after seconds: TimeInterval, _ block: @escaping () -> Void) -> Timer {
    let timer = Timer(timeInterval: seconds, repeats: false) { _ in block() }
    RunLoop.main.add(timer, forMode: .common)
    return timer
  }

  // Settles the session once and releases audio and the recognition task.
  // Callbacks that arrive afterwards fail the `session === current` check.
  private func finish(_ current: Session, _ outcome: Outcome) {
    guard session === current else { return }
    session = nil
    current.timer?.invalidate()
    current.cap?.invalidate()
    if let interruption = current.interruption {
      NotificationCenter.default.removeObserver(interruption)
    }
    current.stopCapture()
    current.request?.endAudio()
    current.task?.cancel()
    current.task = nil
    current.request = nil
    let audio = AVAudioSession.sharedInstance()
    if current.activatedAudio {
      try? audio.setActive(false, options: .notifyOthersOnDeactivation)
    }
    if let saved = current.savedAudio {
      try? audio.setCategory(saved.category, mode: saved.mode, options: saved.options)
    }
    switch outcome {
    case .heard(let text): current.promise.resolve(text)
    case .failed(let failure): failure.reject(current.promise)
    }
  }

  private static let noSpeechSeconds: TimeInterval = 8
  private static let silenceSeconds: TimeInterval = 1.5
  private static let finalResultSeconds: TimeInterval = 2
  private static let maxSessionSeconds: TimeInterval = 60
}

private final class Session {
  let promise: Promise
  let recognizer: SFSpeechRecognizer
  let engine = AVAudioEngine()
  var request: SFSpeechAudioBufferRecognitionRequest?
  var task: SFSpeechRecognitionTask?
  var timer: Timer?
  var cap: Timer?
  var interruption: NSObjectProtocol?
  var transcript: String?
  var savedAudio: (category: AVAudioSession.Category, mode: AVAudioSession.Mode, options: AVAudioSession.CategoryOptions)?
  var activatedAudio = false
  var tapInstalled = false
  var endedAudio = false

  init(promise: Promise, recognizer: SFSpeechRecognizer) {
    self.promise = promise
    self.recognizer = recognizer
  }

  func stopCapture() {
    if engine.isRunning {
      engine.stop()
    }
    if tapInstalled {
      engine.inputNode.removeTap(onBus: 0)
      tapInstalled = false
    }
  }
}

private enum Outcome {
  case heard(String)
  case failed(Failure)
}

private enum Failure {
  case unavailable, permission, cancelled, speech

  func reject(_ promise: Promise) {
    switch self {
    case .unavailable: promise.reject("E_UNAVAILABLE", "On-device speech recognition is unavailable.")
    case .permission: promise.reject("E_PERMISSION", "Speech or microphone permission was not granted.")
    case .cancelled: promise.reject("E_CANCELLED", "Speech recognition was cancelled.")
    case .speech: promise.reject("E_SPEECH", "No speech was recognised.")
    }
  }
}
