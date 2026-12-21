import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { describe, expect, it } from 'vitest'
import { Checkkit } from './app'
import { fresh, initial } from './initial'
import { blankTask, day, type Data, type Model } from './model'

const now = new Date(2026, 11, 13, 8).getTime()
const lilies = { ...blankTask(now, 'work', day(now)), title: 'Water lilies' }
function notebook(): Data {
  const d = fresh(now)
  d.onboarded = true
  d.tasks = [lilies]
  return d
}
const mount = (model: Partial<Model>) =>
  TestHost.mount(Checkkit, { initial: { ...initial(notebook(), now), list: 'work', ...model } })
type Root = Effect.Success<ReturnType<typeof mount>>
const fire = (root: Root, id: string, event: string) => {
  Locator.fire(root.get(Locator.testId(id)), event)
  return TestHost.settle
}
const run = <E>(
  model: Partial<Model>,
  body: (root: Root) => Effect.Effect<void, E, Effect.Services<typeof TestHost.settle>>,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* body(yield* mount(model))
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )
type Found = ReturnType<Root['get']>
const inside = (node: Found, outer: Found): boolean =>
  node === outer || (!!node.parent && inside(node.parent, outer))

const origins = {
  quick: {
    model: { editor: { ...blankTask(now, 'work'), title: 'Draft' }, quick: true },
    open: 'List',
  },
  detail: { model: { editor: lilies, quick: false }, open: 'List' },
  swipe: { model: {}, open: 'Swipe Move Water lilies' },
} as const

/** Opens Move to, dismisses it with the given gesture, and returns what the app shows afterwards. */
const dismiss = (origin: keyof typeof origins, how: 'back' | 'pull') =>
  Effect.runPromise(
    Effect.gen(function* () {
      const root = yield* mount(origins[origin].model)
      yield* fire(root, origins[origin].open, 'press')
      expect(root.model()!.panel).toBe('editor/list')
      if (how === 'back') yield* fire(root, 'Back', 'press')
      else yield* fire(root, 'Move to header', 'swipeDown')
      const m = root.model()!
      return { panel: m.panel, editor: m.editor, quick: m.quick, fields: m.fields, tasks: m.data.tasks }
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )

describe('Move to sheet header pull', () => {
  for (const origin of Object.keys(origins) as (keyof typeof origins)[])
    it(`dismisses like Back when opened from ${origin}`, async () => {
      const pulled = await dismiss(origin, 'pull')
      expect(pulled).toEqual(await dismiss(origin, 'back'))
      expect(pulled.panel).not.toBe('editor/list')
      expect(pulled.tasks).toEqual([lilies])
    })

  it('returns to the editor from quick and detail, and to the list from a row swipe', async () => {
    expect(await dismiss('quick', 'pull')).toMatchObject({ panel: '', quick: true })
    expect(await dismiss('detail', 'pull')).toMatchObject({ panel: '', editor: lilies })
    expect(await dismiss('swipe', 'pull')).toMatchObject({ panel: '', editor: null })
  })

  it('keeps the header pull on the header, leaving the list scroll and picks alone', () =>
    run(origins.swipe.model, (root) =>
      Effect.gen(function* () {
        yield* fire(root, 'Swipe Move Water lilies', 'press')
        const header = root.get(Locator.testId('Move to header'))
        const pick = root.get(Locator.testId('List personal'))
        expect(header.tag).toBe('view')
        expect(inside(root.get(Locator.testId('Back')), header)).toBe(true)
        expect(inside(pick, header)).toBe(false)
        expect(pick.parent!.tag).toBe('scroll')
        yield* fire(root, 'List personal', 'press')
        expect(root.model()!.data.tasks).toEqual([{ ...lilies, list: 'personal', parent: undefined }])
      }),
    ))
})
