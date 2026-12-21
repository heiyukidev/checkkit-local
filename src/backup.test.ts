import { describe, expect, it } from 'vitest'
import { Effect, Exit } from 'effect'
import { FileError, readBackup, writeBackup, type BackupFiles, type RestoreFiles } from './backup'
import { fresh } from './initial'
import { blankTask, type Data } from './model'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const bytes = (size: number, seed: number) =>
  Uint8Array.from({ length: size }, (_, i) => (i * 31 + seed) % 251)

function disk(initial: Record<string, Uint8Array> = {}) {
  const files = new Map(Object.entries(initial))
  let next = 100
  let reads = 0
  const backup: BackupFiles = {
    open: (name) =>
      Effect.sync(() => {
        const content = files.get(name)
        if (!content) return null
        let at = 0
        return {
          size: content.length,
          source: {
            read: (n) =>
              Effect.sync(() => {
                reads = Math.max(reads, n)
                const chunk = content.slice(at, at + n)
                at += chunk.length
                return chunk
              }),
          },
        }
      }),
  }
  const restore: RestoreFiles = {
    uuid: () => id(next++),
    create: (name) =>
      files.has(name)
        ? Effect.fail(new FileError({ cause: new Error('exists') }))
        : Effect.sync(() => {
            files.set(name, new Uint8Array(0))
            return {
              write: (chunk: Uint8Array) =>
                Effect.sync(() => {
                  const old = files.get(name)!
                  const joined = new Uint8Array(old.length + chunk.length)
                  joined.set(old)
                  joined.set(chunk, old.length)
                  files.set(name, joined)
                }),
            }
          }),
    remove: (name) => Effect.sync(() => void files.delete(name)),
  }
  return { files, backup, restore, largestRead: () => reads }
}
function archive(data: Data, store = disk()) {
  const parts: Uint8Array[] = []
  Effect.runSync(
    writeBackup(data, { write: (b) => Effect.sync(() => void parts.push(b.slice())) }, store.backup),
  )
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) all.set(p, (at += p.length) - p.length)
  return all
}
function source(content: Uint8Array) {
  let at = 0
  return {
    read: (n: number) =>
      Effect.sync(() => {
        const chunk = content.slice(at, at + Math.min(n, 1000))
        at += chunk.length
        return chunk
      }),
  }
}
const notebook = (attachments: string[]): Data => ({
  ...fresh(1),
  tasks: [{ ...blankTask(1), title: 'Récépissé 📎', attachments }],
})

describe('Offline backup', () => {
  const photo = id(1) + '_Ordonnance été.jpg'
  const gone = id(2) + '_lost.pdf'
  const large = bytes(700_000, 7)

  it('restores a large attachment into a new file and marks a missing one', () => {
    const source1 = disk({ [photo]: large })
    const file = archive(notebook([photo, gone]), source1)
    expect(source1.largestRead()).toBeLessThanOrEqual(256 * 1024)
    expect(new TextDecoder().decode(file.subarray(0, 18))).toBe('CHECKKIT-BACKUP 1\n')
    expect(new TextDecoder().decode(file)).toContain('"missing":true')

    const target = disk({ [photo]: bytes(10, 1) })
    const data = Effect.runSync(readBackup(source(file), target.restore))
    const [restored] = data.tasks[0].attachments!
    expect(data.tasks[0].title).toBe('Récépissé 📎')
    expect(data.tasks[0].attachments).toEqual([id(100) + '_Ordonnance été.jpg'])
    expect(target.files.get(restored)).toEqual(large)
    expect(target.files.get(photo)).toEqual(bytes(10, 1))
  })

  it('keeps all framing ASCII so it decodes without a text decoder', () => {
    const file = archive(notebook([photo]), disk({ [photo]: new Uint8Array(0) }))
    expect(file.every((b) => b < 128)).toBe(true)
  })

  it.each([
    ['truncated', (f: Uint8Array) => f.slice(0, f.length - 300_000)],
    ['without its end', (f: Uint8Array) => f.slice(0, f.lastIndexOf(123))],
    ['with trailing bytes', (f: Uint8Array) => Uint8Array.from([...f, 1])],
    ['with another magic line', (f: Uint8Array) => Uint8Array.from([88, ...f])],
  ])('rejects a backup %s and leaves no restored file', (_, damage) => {
    const file = damage(archive(notebook([photo]), disk({ [photo]: large })))
    const target = disk()
    expect(Exit.isFailure(Effect.runSyncExit(readBackup(source(file), target.restore)))).toBe(true)
    expect(target.files.size).toBe(0)
  })

  it('rejects a notebook that does not decode, and unknown attachments', () => {
    const text = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))
    const valid = new TextDecoder().decode(archive(notebook([])))
    const [magic, json] = valid.split('\n')
    const cases = [
      `${magic}\n{"version":2}\n{"end":0}\n`,
      `${magic}\n${json}\n{"name":"${photo}","size":1}\nx{"end":1}\n`,
      `${magic}\n${json.replace('"attachments":[]', `"attachments":["../${photo}"]`)}\n{"name":"../${photo}","size":1}\nx{"end":1}\n`,
    ]
    for (const raw of cases) {
      const target = disk()
      const exit = Effect.runSyncExit(readBackup(source(text(raw)), target.restore))
      expect(Exit.isFailure(exit)).toBe(true)
      expect(target.files.size).toBe(0)
    }
  })

  it('never overwrites an existing attachment and removes what it already wrote', () => {
    const other = id(3) + '_scan.png'
    const file = archive(notebook([photo, other]), disk({ [photo]: large, [other]: bytes(5, 2) }))
    const target = disk({ [id(101) + '_scan.png']: bytes(3, 9) })
    expect(Exit.isFailure(Effect.runSyncExit(readBackup(source(file), target.restore)))).toBe(true)
    expect([...target.files.keys()]).toEqual([id(101) + '_scan.png'])
    expect(target.files.get(id(101) + '_scan.png')).toEqual(bytes(3, 9))
  })
})
