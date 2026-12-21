import { it, expect } from 'vitest'
import { blankTask, day } from './model'
import { fresh } from './initial'
import { arrange, matchesFilter, renameTag } from './organize'
it('a saved filter tracks a renamed tag and combines all selected criteria', () => {
  const now = Date.now()
  const d = fresh(now)
  const f = {
    id: 'filter',
    name: 'Current',
    query: 'board',
    tag: 'job',
    list: 'work',
    priority: '3',
    when: 'Today',
  }
  d.filters = [f]
  d.tasks = [
    { ...blankTask(now, 'work', day(now)), title: 'Board meeting', priority: 3, tags: ['job'] },
  ]
  const renamed = renameTag(d, 'job', 'project')
  expect(renamed.tasks[0].tags).toEqual(['project'])
  expect(matchesFilter(renamed.tasks[0], renamed.filters![0], now)).toBe(true)
  expect(matchesFilter({ ...renamed.tasks[0], date: null }, renamed.filters![0], now)).toBe(false)
})
it('trash and restore keep subtasks with their parent and preserve older deletions', () => {
  const parent = blankTask(1)
  const items = [
    parent,
    { ...blankTask(2), parent: parent.id },
    { ...blankTask(3), parent: parent.id, deleted: 3 },
  ]
  const trashed = arrange(items, [parent.id], 'trash', 4)
  expect(trashed.map((t) => t.deleted)).toEqual([4, 4, 3])
  expect(arrange(trashed, [parent.id], 'restore', 5).map((t) => t.deleted)).toEqual([
    undefined,
    undefined,
    3,
  ])
  expect(arrange(trashed, [parent.id], 'purge', 6)).toEqual([])
})

it('renames and removes saved tag views along with their tag', () => {
  const d = fresh(1)
  d.tags = ['garden']
  d.prefs = {
    ...d.prefs,
    calendarFilter: 'tag:garden',
    listViews: { '#garden': { board: true }, today: { sort: 'date' } },
  }
  const renamed = { ...d, ...renameTag(d, 'garden', 'yard') }
  expect(renamed.prefs.calendarFilter).toBe('tag:yard')
  expect(renamed.prefs.listViews).toEqual({ '#yard': { board: true }, today: { sort: 'date' } })
  const removed = { ...renamed, ...renameTag(renamed, 'yard', '') }
  expect(removed.prefs.calendarFilter).toBe('')
  expect(removed.prefs.listViews).toEqual({ today: { sort: 'date' } })
})
