import { Context, Effect, Layer } from 'effect'
import { Directory, File, FileMode, Paths, type FileHandle } from 'expo-file-system'
import { randomUUID } from 'expo-crypto'
import { shareAsync } from 'expo-sharing'
import type { Data, Task } from './model'
import {
  FileError,
  attachmentNames,
  isAttachmentName,
  readBackup,
  writeBackup,
  type Sink,
  type Source,
} from './backup'
export { FileError } from './backup'

const folder = () => new Directory(Paths.document, 'attachments')
// Shared backups stay here until the next cold start or erase, because Android's share
// targets can read the file after shareAsync has resolved.
const exportsFolder = () => new Directory(Paths.cache, 'exports')
const importsFolder = () => new Directory(Paths.cache, 'imports')
const localFile = (name: string) => {
  if (!isAttachmentName(name)) throw new Error('Invalid attachment name')
  return new File(folder(), name)
}
const attempt = <A>(run: () => A) =>
  Effect.try({ try: run, catch: (cause) => new FileError({ cause }) })
const attemptAsync = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new FileError({ cause }) })
const handle = (file: File, mode: FileMode) =>
  Effect.acquireRelease(
    attempt(() => file.open(mode)),
    (h) => Effect.sync(() => h.close()),
  )
// Reads stop at the known end instead of asking the native handle to read past it.
const source = (h: FileHandle): Source => ({
  read: (n) => {
    const left = h.size !== null && h.offset !== null ? h.size - h.offset : n
    return left > 0
      ? attemptAsync(() => h.readBytes(Math.min(n, left)))
      : Effect.succeed(new Uint8Array(0))
  },
})
const sink = (h: FileHandle): Sink => ({ write: (bytes) => attemptAsync(() => h.writeBytes(bytes)) })
const remove = (file: File) =>
  attempt(() => {
    if (file.exists) file.delete()
  })
const clear = (dir: () => Directory) =>
  attempt(() => {
    const target = dir()
    if (target.exists) target.delete()
  })
const stamp = () => new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')

export const pickAttachment = attemptAsync(async () => {
  const pick = await File.pickFileAsync({})
  if (pick.canceled) return null
  const name = randomUUID() + '_' + pick.result.name.replace(/[^\p{L}\p{N}. _-]/gu, '_').slice(-155)
  folder().create({ intermediates: true, idempotent: true })
  await pick.result.copy(localFile(name))
  return name
})
export const preview = (name: string) => attemptAsync(() => File.preview(localFile(name)))
export const pruneFiles = (data: Data, draft?: Task | null) =>
  attempt(() => {
    const dir = folder()
    if (!dir.exists) return
    const keep = attachmentNames(data)
    draft?.attachments?.forEach((name) => keep.add(name))
    for (const file of dir.list()) if (file instanceof File && !keep.has(file.name)) file.delete()
  })
export const cleanupExports = Effect.all([clear(exportsFolder), clear(importsFolder)], {
  discard: true,
})

export const exportBackup = (data: Data) =>
  Effect.gen(function* () {
    const dir = exportsFolder()
    yield* attempt(() => dir.create({ intermediates: true, idempotent: true }))
    const file = new File(dir, 'checkkit-' + stamp() + '-' + randomUUID().slice(0, 8) + '.checkkit')
    yield* Effect.scoped(
      Effect.gen(function* () {
        yield* attempt(() => file.create())
        const out = sink(yield* handle(file, FileMode.WriteOnly))
        yield* writeBackup(data, out, {
          open: (name) =>
            Effect.gen(function* () {
              if (!isAttachmentName(name)) return null
              const stored = yield* attempt(() => localFile(name))
              if (!stored.exists) return null
              const size = stored.size
              return { size, source: source(yield* handle(stored, FileMode.ReadOnly)) }
            }),
        })
      }),
    ).pipe(Effect.onError(() => remove(file).pipe(Effect.ignore)))
    yield* attemptAsync(() =>
      shareAsync(file.uri, {
        mimeType: 'application/octet-stream',
        UTI: 'public.data',
        dialogTitle: 'Checkkit backup',
      }),
    )
  })

// The picked file may be a provider URI that cannot be opened for streaming, so it is first
// copied into the app's cache and read from there.
export const importBackup = Effect.gen(function* () {
  const pick = yield* attemptAsync(() => File.pickFileAsync({}))
  if (pick.canceled) return null
  const dir = importsFolder()
  yield* attempt(() => dir.create({ intermediates: true, idempotent: true }))
  const copy = new File(dir, randomUUID() + '.checkkit')
  return yield* Effect.scoped(
    Effect.gen(function* () {
      yield* attemptAsync(() => pick.result.copy(copy))
      yield* attempt(() => folder().create({ intermediates: true, idempotent: true }))
      const input = source(yield* handle(copy, FileMode.ReadOnly))
      return yield* readBackup(input, {
        uuid: randomUUID,
        create: (name) =>
          Effect.gen(function* () {
            const file = yield* attempt(() => localFile(name))
            yield* attempt(() => {
              if (file.exists) throw new Error('Attachment already exists')
              file.create()
            })
            return sink(
              yield* handle(file, FileMode.WriteOnly).pipe(
                Effect.onError(() => remove(file).pipe(Effect.ignore)),
              ),
            )
          }),
        remove: (name) => attempt(() => localFile(name)).pipe(Effect.flatMap(remove)),
      })
    }),
  ).pipe(Effect.ensuring(remove(copy).pipe(Effect.ignore)))
})

export class Attachments extends Context.Service<
  Attachments,
  {
    readonly pickAttachment: Effect.Effect<string | null, FileError>
    readonly preview: (name: string) => Effect.Effect<void, FileError>
    readonly pruneFiles: (data: Data, draft?: Task | null) => Effect.Effect<void, FileError>
    readonly exportBackup: (data: Data) => Effect.Effect<void, FileError>
    readonly importBackup: Effect.Effect<Data | null, FileError>
    readonly cleanupExports: Effect.Effect<void, FileError>
  }
>()('checkkit/Attachments') {}
export const attachmentsLayer = Layer.succeed(Attachments, {
  pickAttachment,
  preview,
  pruneFiles,
  exportBackup,
  importBackup,
  cleanupExports,
})
