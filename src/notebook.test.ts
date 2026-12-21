import { describe, expect, it } from 'vitest'
import { fresh } from './initial'
import { decodeNotebook } from './notebook'
describe('Reading a saved notebook', () => {
  it('keeps state across the JSON boundary', () => {
    const data = fresh(42)
    expect(decodeNotebook(JSON.stringify(data))).toEqual(data)
  })
  it('rejects damage instead of silently replacing user data', () => {
    const data = fresh(42)
    for (const sample of [
      null,
      {},
      [],
      { ...data, timer: {} },
      { ...data, tasks: [{}] },
      { ...data, prefs: { ...data.prefs, tabs: ['unknown'] } },
    ]) {
      expect(() => decodeNotebook(JSON.stringify(sample))).toThrow()
    }
  })
})
it('recognizes corrupt dates and duplicate identities before opening a backup', () => {
  const data = fresh(42)
  for (const tasks of [
    [...data.tasks, data.tasks[0]],
    [{ ...data.tasks[0], date: '2027-02-29' }],
    [{ ...data.tasks[0], time: '25:00' }],
  ]) {
    expect(() => decodeNotebook(JSON.stringify({ ...data, tasks }))).toThrow()
  }
})
