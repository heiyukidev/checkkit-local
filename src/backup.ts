import { Data as Tagged, Effect, Scope } from 'effect'
import type { Data } from './model'
import { decodeNotebook } from './notebook'

// A backup is one local file, written and read as a stream so large attachments never sit in
// memory together. Every framing byte is ASCII, so no TextDecoder is needed:
//   CHECKKIT-BACKUP 1\n
//   <notebook JSON>\n
//   {"name":"<attachment>","size":<n>}\n<n raw bytes>   one per stored attachment
//   {"name":"<attachment>","missing":true}\n             one per attachment absent from the device
//   {"end":<attachment frame count>}\n
export class FileError extends Tagged.TaggedError('FileError')<{ cause: unknown }> {}

export interface Source {
  // Resolves with fewer bytes than asked only at the end of the file, and with none after it.
  readonly read: (length: number) => Effect.Effect<Uint8Array, FileError>
}
export interface Sink {
  readonly write: (bytes: Uint8Array) => Effect.Effect<void, FileError>
}
export interface Stored {
  readonly size: number
  readonly source: Source
}
export interface BackupFiles {
  // The attachment's bytes, or null when it is no longer on the device.
  readonly open: (name: string) => Effect.Effect<Stored | null, FileError, Scope.Scope>
}
export interface RestoreFiles {
  readonly uuid: () => string
  // Creates a new attachment and fails when the name is taken, so nothing is overwritten.
  readonly create: (name: string) => Effect.Effect<Sink, FileError, Scope.Scope>
  readonly remove: (name: string) => Effect.Effect<void, FileError>
}

const MAGIC = 'CHECKKIT-BACKUP 1'
const CHUNK = 256 * 1024
const HEADER_LIMIT = 4096
const NOTEBOOK_LIMIT = 256 * 1024 * 1024
const fail = (reason: string) => Effect.fail(new FileError({ cause: new Error(reason) }))

export const isAttachmentName = (name: string) => /^[a-f0-9-]{36}_[^/\\]+$/i.test(name)
export const attachmentNames = (data: Data) => new Set(data.tasks.flatMap((t) => t.attachments ?? []))

const ascii = (text: string) => {
  const escaped = text.replace(
    /[\u007f-￿]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  )
  const bytes = new Uint8Array(escaped.length + 1)
  for (let i = 0; i < escaped.length; i++) bytes[i] = escaped.charCodeAt(i)
  bytes[escaped.length] = 10
  return bytes
}
const line = (value: unknown) => ascii(typeof value === 'string' ? value : JSON.stringify(value))
const text = (bytes: Uint8Array) => {
  let out = ''
  for (let i = 0; i < bytes.length; i += 8192)
    out += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return out
}

export const writeBackup = (data: Data, out: Sink, files: BackupFiles) =>
  Effect.gen(function* () {
    yield* out.write(line(MAGIC))
    yield* out.write(line(data))
    let stored = 0
    for (const name of attachmentNames(data)) {
      const copied = yield* Effect.scoped(
        Effect.gen(function* () {
          const file = yield* files.open(name)
          if (!file) {
            yield* out.write(line({ name, missing: true }))
            return false
          }
          yield* out.write(line({ name, size: file.size }))
          let left = file.size
          while (left > 0) {
            const bytes = yield* file.source.read(Math.min(CHUNK, left))
            if (!bytes.length) return yield* fail('Attachment shrank while exporting: ' + name)
            yield* out.write(bytes)
            left -= bytes.length
          }
          return true
        }),
      )
      if (copied) stored++
    }
    yield* out.write(line({ end: stored }))
  })

const reader = (source: Source) => {
  let buffer: Uint8Array = new Uint8Array(0)
  let start = 0
  let ended = false
  const buffered = () => buffer.length - start
  // Callers drain the buffer before refilling it, so a refill never copies earlier bytes.
  const fill = Effect.gen(function* () {
    const bytes = yield* source.read(CHUNK)
    if (!bytes.length) ended = true
    else {
      buffer = bytes
      start = 0
    }
  })
  return {
    line: (limit: number) =>
      Effect.gen(function* () {
        const parts: string[] = []
        let length = 0
        while (true) {
          const at = buffer.indexOf(10, start)
          const part = buffer.subarray(start, at >= 0 ? at : buffer.length)
          length += part.length
          if (length > limit) return yield* fail('Backup line too long')
          parts.push(text(part))
          start = at >= 0 ? at + 1 : buffer.length
          if (at >= 0) return parts.join('')
          if (ended) return yield* fail('Backup is truncated')
          yield* fill
        }
      }),
    copy: (size: number, out: Sink) =>
      Effect.gen(function* () {
        let left = size
        while (left > 0) {
          if (!buffered()) {
            if (ended) return yield* fail('Backup is truncated')
            yield* fill
            continue
          }
          const take = Math.min(left, buffered())
          yield* out.write(buffer.slice(start, start + take))
          start += take
          left -= take
        }
      }),
    atEnd: Effect.gen(function* () {
      if (!buffered() && !ended) yield* fill
      return !buffered() && ended
    }),
  }
}

const parse = <A>(raw: string, valid: (value: any) => value is A) =>
  Effect.try({
    try: () => JSON.parse(raw) as unknown,
    catch: (cause) => new FileError({ cause }),
  }).pipe(
    Effect.flatMap((value) => (valid(value) ? Effect.succeed(value) : fail('Unexpected backup frame'))),
  )
type Frame = { name: string; size: number } | { name: string; missing: true } | { end: number }
const isFrame = (v: any): v is Frame =>
  typeof v === 'object' &&
  v !== null &&
  (typeof v.name === 'string'
    ? Object.keys(v).length === 2 &&
      (v.missing === true || (Number.isSafeInteger(v.size) && v.size >= 0))
    : Object.keys(v).length === 1 && Number.isSafeInteger(v.end))

// Restores into new attachment files and returns the notebook pointing at them. On any failure
// every file it created is deleted again, and existing attachments are never touched.
export const readBackup = (input: Source, files: RestoreFiles) =>
  Effect.suspend(() => {
    const created: string[] = []
    return restore(reader(input), files, created).pipe(
      Effect.onError(() =>
        Effect.forEach(created, (name) => files.remove(name).pipe(Effect.ignore), {
          discard: true,
        }),
      ),
    )
  })
const restore = (input: ReturnType<typeof reader>, files: RestoreFiles, created: string[]) =>
  Effect.gen(function* () {
    if ((yield* input.line(HEADER_LIMIT)) !== MAGIC) return yield* fail('Not a Checkkit backup')
    const raw = yield* input.line(NOTEBOOK_LIMIT)
    const data = yield* Effect.try({
      try: () => decodeNotebook(raw),
      catch: (cause) => new FileError({ cause }),
    })
    const referenced = attachmentNames(data)
    const seen = new Set<string>()
    const renamed = new Map<string, string>()
    while (true) {
      const frame = yield* parse(yield* input.line(HEADER_LIMIT), isFrame)
      if (!('name' in frame)) {
        if (frame.end !== renamed.size) return yield* fail('Backup attachment count mismatch')
        break
      }
      const { name } = frame
      if (!referenced.has(name) || seen.has(name)) return yield* fail('Unexpected attachment')
      seen.add(name)
      if (!('size' in frame)) continue
      if (!isAttachmentName(name)) return yield* fail('Invalid attachment name')
      const next = files.uuid() + name.slice(name.indexOf('_'))
      yield* Effect.scoped(
        Effect.gen(function* () {
          const sink = yield* files.create(next)
          created.push(next)
          yield* input.copy(frame.size, sink)
        }),
      )
      renamed.set(name, next)
    }
    if (!(yield* input.atEnd)) return yield* fail('Unexpected data after backup end')
    if (seen.size !== referenced.size) return yield* fail('Backup is missing attachments')
    return {
      ...data,
      tasks: data.tasks.map((task) =>
        task.attachments
          ? {
              ...task,
              attachments: task.attachments.flatMap((name) => renamed.get(name) ?? []),
            }
          : task,
      ),
    } satisfies Data
  })
