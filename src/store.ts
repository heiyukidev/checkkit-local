import { Context, Data as Tagged, Effect, Layer } from 'effect'
import type { Data } from './model'
import { fresh } from './initial'
import { loadNotebook, hasUniqueIds, NotebookInvalid } from './notebook'
export class StorageError extends Tagged.TaggedError('StorageError')<{ cause: unknown }> {}
export interface Database {
  execSync(sql: string): void
  closeSync?(): void
  getFirstSync<T>(sql: string): T | null
  runSync(sql: string, value: string): unknown
}
const attempt = <A>(read: () => A) =>
  Effect.try({ try: read, catch: (cause) => new StorageError({ cause }) })
export function repository(db: Database) {
  function ensureDeviceSettings() {
    db.execSync(
      'CREATE TABLE IF NOT EXISTS device (id INTEGER PRIMARY KEY CHECK(id=1), updates TEXT NOT NULL)',
    )
  }
  return {
    load: (now: number) =>
      attempt(() => {
        db.execSync(
          'PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS notebook (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)',
        )
        const row = db.getFirstSync<{ body: string }>('SELECT body FROM notebook WHERE id=1')
        return row
      }).pipe(Effect.flatMap((row) => (row ? loadNotebook(row.body) : Effect.succeed(fresh(now))))),
    // This installation's opt-out survives notebook imports and erasure.
    updatesEnabled: () =>
      attempt(() => {
        ensureDeviceSettings()
        const row = db.getFirstSync<{ updates: string }>('SELECT updates FROM device WHERE id=1')
        return row === null || row.updates === 'on'
      }),
    setUpdatesEnabled: (enabled: boolean) =>
      attempt(() => {
        ensureDeviceSettings()
        db.runSync('INSERT OR REPLACE INTO device(id,updates) VALUES(1,?)', enabled ? 'on' : 'off')
      }),
    original: () =>
      attempt(() => db.getFirstSync<{ body: string }>('SELECT body FROM notebook WHERE id=1')?.body),
    save: (data: Data) =>
      Effect.gen(function* () {
        if (!hasUniqueIds(data)) return yield* Effect.fail(new NotebookInvalid())
        yield* attempt(() => {
          db.runSync('INSERT OR REPLACE INTO notebook(id,body) VALUES(1,?)', JSON.stringify(data))
        })
      }),
    erase: () =>
      attempt(() => db.execSync('DELETE FROM notebook; VACUUM; PRAGMA wal_checkpoint(TRUNCATE)')),
  }
}

export class Storage extends Context.Service<Storage, ReturnType<typeof repository>>()(
  'checkkit/Storage',
) {}
export const storageLayer = (open: () => Database) =>
  Layer.effect(
    Storage,
    Effect.acquireRelease(attempt(open), (db) => Effect.sync(() => db.closeSync?.())).pipe(
      Effect.map(repository),
    ),
  )
