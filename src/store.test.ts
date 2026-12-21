import { describe, it, expect } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { Effect } from 'effect'
import { Storage, storageLayer } from './store'
import { blankTask, toggleTask, day } from './model'
import { fresh } from './initial'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
describe('Offline notebook', () => {
  it('persists a dated task through a cold start, and removes all local entries on erase', () => {
    const path = mkdtempSync(join(tmpdir(), 'checkkit-'))
    function run<T>(op: (s: typeof Storage.Service) => Effect.Effect<T, unknown>) {
      const db = new DatabaseSync(join(path, 'local.db'))
      try {
        return Effect.runSync(
          Effect.flatMap(Storage, op).pipe(
            Effect.provide(
              storageLayer(() => ({
                execSync: (sql) => db.exec(sql),
                runSync: (sql, value) => db.prepare(sql).run(value),
                getFirstSync: <A>(sql: string) => (db.prepare(sql).get() as A) ?? null,
              })),
            ),
          ),
        )
      } finally {
        db.close()
      }
    }
    try {
      const now = Date.now()
      const original = run((s) => s.load(now))
      expect(run((s) => s.updatesEnabled())).toBe(true)
      run((s) => s.setUpdatesEnabled(false))
      const changed = {
        ...original,
        onboarded: true,
        tasks: [{ ...blankTask(now, 'work', day(now)), title: 'Offline test', tags: ['work'] }],
      }
      run((s) => s.save(changed))
      expect(run((s) => s.load(now + 5000))).toEqual(changed)
      const invalid = { ...changed, tasks: [...changed.tasks, ...changed.tasks] }
      expect(run((s) => Effect.exit(s.save(invalid)))._tag).toBe('Failure')
      expect(run((s) => s.load(now + 6000))).toEqual(changed)
      run((s) => s.erase())
      expect(run((s) => s.load(now))).toEqual(fresh(now))
      expect(run((s) => s.updatesEnabled())).toBe(false)
      run((s) => s.setUpdatesEnabled(true))
      expect(run((s) => s.updatesEnabled())).toBe(true)
    } finally {
      rmSync(path, { recursive: true })
    }
  })
  it('keeps task history while repeating across a weekend', () => {
    const task = { ...blankTask(1, 'inbox', '2026-12-11'), title: 'Read', repeat: 'weekdays' as const }
    const result = toggleTask([task], task, 2)
    expect(result.map((t) => [t.completed, t.date])).toEqual([
      [null, '2026-12-14'],
      [2, '2026-12-11'],
    ])
  })
})
it('reopening and finishing a repeating task keeps just one future occurrence and its duration', () => {
  const t = {
    ...blankTask(1, 'inbox', '2026-03-27'),
    title: 'Conference',
    repeat: 'weekly' as const,
    endDate: '2026-03-30',
  }
  const done = toggleTask([t], t, 2)
  const reopened = toggleTask(done, done[1], 3)
  const again = toggleTask(reopened, reopened[1], 4)
  expect(again).toHaveLength(2)
  expect(again[0]).toMatchObject({ date: '2026-04-03', endDate: '2026-04-06' })
})
it('refuses to open a newer database without replacing it', () => {
  let writes = 0
  const open = () => ({
    execSync: () => {},
    getFirstSync: <A>() => ({ body: '{"version":2}' }) as A,
    runSync: () => {
      writes++
    },
  })
  const result = Effect.runSyncExit(
    Effect.flatMap(Storage, (s) => s.load(1)).pipe(Effect.provide(storageLayer(open))),
  )
  expect(result._tag).toBe('Failure')
  expect(writes).toBe(0)
})

it('creates separate successors after purging another task within the same tick', () => {
  const first = { ...blankTask(1, 'inbox', '2026-12-11'), repeat: 'daily' as const }
  const second = { ...first, id: '2' }
  const tasks = toggleTask([first, second, blankTask(3)], first, 4).filter((t) => t.id !== '3')
  const result = toggleTask(tasks, second, 4)
  expect(new Set(result.map((t) => t.id)).size).toBe(4)
})
