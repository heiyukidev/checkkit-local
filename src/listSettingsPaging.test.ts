import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { describe, expect, it } from 'vitest'
import { Checkkit } from './app'
import { fresh, initial } from './initial'
import { listSettings } from './listSettings'
import type { Model } from './model'

const now = new Date(2026, 11, 13, 8).getTime()
function mount(model: Partial<Model> = {}) {
  const data = fresh(now)
  data.onboarded = true
  return TestHost.mount(Checkkit, {
    initial: { ...initial(data, now), panel: listSettings, ...model },
  })
}
type TestNode = TestHost.TestNode
type TestElement = TestHost.TestElement
type Root = Effect.Success<ReturnType<typeof mount>>
const test = <E>(
  body: (root: Root) => Effect.Effect<void, E, Effect.Services<typeof TestHost.settle>>,
  model?: Partial<Model>,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* body(yield* mount(model))
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )

const find = (node: TestNode, match: (n: TestElement) => boolean): TestElement | undefined => {
  if (node._tag !== 'Element') return undefined
  if (match(node)) return node
  for (const child of node.children) {
    const hit = find(child, match)
    if (hit) return hit
  }
  return undefined
}
const page = (root: Root) => {
  const node = find(root.container, (n) => n.props.pageSwipe === true)
  if (!node) throw new Error('No paging view on Customize Lists')
  return node
}
const tab = (root: Root) => root.model()!.fields.view || 'Lists'
const swipe = (root: Root, gesture: 'swipeLeft' | 'swipeRight') => {
  Locator.fire(page(root), gesture)
  return TestHost.settle
}
const tap = (root: Root, id: string) => {
  Locator.fire(root.get(Locator.testId(id)), 'press')
  return TestHost.settle
}

describe('Customize Lists paging', () => {
  it('pages Lists → Smart Lists → Tags with left swipes and back with right swipes', () =>
    test((root) =>
      Effect.gen(function* () {
        expect(page(root).props.style).toMatchObject({ flex: 1 })
        yield* swipe(root, 'swipeLeft')
        expect(tab(root)).toBe('Smart Lists')
        expect(root.get(Locator.testId('Add Filter'))).toBeDefined()
        yield* swipe(root, 'swipeLeft')
        expect(tab(root)).toBe('Tags')
        expect(root.get(Locator.testId('Add Tag'))).toBeDefined()
        yield* swipe(root, 'swipeRight')
        expect(tab(root)).toBe('Smart Lists')
        yield* swipe(root, 'swipeRight')
        expect(tab(root)).toBe('Lists')
      }),
    ))

  it('stops at both ends without wrapping or touching the notebook', () =>
    test((root) =>
      Effect.gen(function* () {
        const data = root.model()!.data
        expect(page(root).handlers.swipeRight).toBeUndefined()
        expect(page(root).handlers.swipeLeft).toBeDefined()
        yield* tap(root, 'Tags')
        expect(page(root).handlers.swipeLeft).toBeUndefined()
        expect(page(root).handlers.swipeRight).toBeDefined()
        expect(root.model()!.data).toBe(data)
        expect(root.model()!.panel).toBe(listSettings)
      }),
    ))

  it('keeps tab taps and holds paging while the visibility chooser is open', () =>
    test((root) =>
      Effect.gen(function* () {
        yield* tap(root, 'Smart Lists')
        yield* tap(root, 'Today')
        expect(root.model()!.fields.choice).toBe('today')
        expect(page(root).handlers.swipeLeft).toBeUndefined()
        expect(page(root).handlers.swipeRight).toBeUndefined()
        yield* tap(root, 'Cancel')
        expect(tab(root)).toBe('Smart Lists')
        yield* swipe(root, 'swipeLeft')
        expect(tab(root)).toBe('Tags')
      }),
    ))
})
