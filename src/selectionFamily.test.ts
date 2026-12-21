import { expect, it } from 'vitest'
import { fresh, initial } from './initial'
import { blankTask } from './model'
import { moveSelection } from './taskSelection'

it('moves selected families together, detaching separately trashed branches and independently selected children', () => {
  const now = new Date(2026, 11, 13, 12).getTime()
  const data = fresh(now)
  const task = (id: string, parent?: string) => ({
    ...blankTask(now, 'work'),
    id,
    parent,
    section: 'Planning',
  })
  const deleted = { ...task('removed', 'root'), deleted: now }
  const tasks = [
    task('root'),
    task('child', 'root'),
    task('leaf', 'child'),
    deleted,
    task('other'),
    task('separate', 'other'),
  ]
  data.tasks = tasks
  const model = { ...initial(data, now), panel: 'select', fields: { selection: 'root,separate' } }
  const move = moveSelection(model, 'personal')
  expect(move.save?.tasks?.map((t) => [t.id, t.list, t.parent, t.section])).toEqual([
    ['root', 'personal', undefined, ''],
    ['child', 'personal', 'root', ''],
    ['leaf', 'personal', 'child', ''],
    ['removed', 'work', undefined, 'Planning'],
    ['other', 'work', undefined, 'Planning'],
    ['separate', 'personal', undefined, ''],
  ])
  expect(move.save?.tasks?.[3].deleted).toBe(now)
  expect(move.undo?.tasks).toEqual(tasks)
  expect(moveSelection(model, 'work').save?.tasks).toEqual(tasks)
})
