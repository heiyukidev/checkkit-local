import { Effect, Schema } from 'effect'
import { Component, Renderer } from 'effect/ui'
import { Locator, TestHost } from 'effect/ui/testing'
import { describe, expect, it } from 'vitest'
import { applyPatch, Checkkit } from './app'
import { habits } from './habits'
import { makeHostTree, nativeProps, type HostElement, type HostNode } from './hostTree'
import { categories, templates } from './habits-templates'
import { fresh, initial } from './initial'
import { blankTask, type Data, type Model, type Msg } from './model'
import { ui } from './ui'

const now = new Date(2026, 11, 13, 8).getTime()
function notebook(): Data {
  const d = fresh(now)
  d.onboarded = true
  return d
}
const gallery = (category?: string): Partial<Model> => ({
  tab: 'habits',
  panel: 'habits/full/gallery',
  fields: category ? { category } : {},
})
function mount(model: Partial<Model>) {
  return TestHost.mount(Checkkit, { initial: { ...initial(notebook(), now), ...model } })
}
type Root = Effect.Success<ReturnType<typeof mount>>
const test = <E>(
  model: Partial<Model>,
  body: (root: Root) => Effect.Effect<void, E, Effect.Services<typeof TestHost.settle>>,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* body(yield* mount(model))
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )
const firstCard = (root: Root) => root.get(Locator.testId(categoryOf(root, 'first')))
/** The name of the first template card shown, from the tab the model is on. */
const categoryOf = (root: Root, _: 'first') => {
  const cat = (root.model()!.fields.category ?? 'Suggested') as keyof typeof templates
  return templates[cat][0]!.name
}
/** The container the cards page in: the view around the cards' vertical scroll. */
const pager = (root: Root) => firstCard(root).parent!.parent!
const swipe = (root: Root, gesture: 'swipeLeft' | 'swipeRight') => {
  Locator.fire(pager(root), gesture)
  return TestHost.settle
}
const shown = (root: Root) => root.model()!.fields.category ?? 'Suggested'

describe('habit gallery page swipe', () => {
  it('marks the card container as a page swipe around the vertical card scroll', () =>
    test(gallery(), (root) =>
      Effect.sync(() => {
        const view = pager(root)
        expect(view.tag).toBe('view')
        expect(view.props.pageSwipe).toBe(true)
        expect(firstCard(root).parent!.tag).toBe('scroll')
        expect(firstCard(root).parent!.props.horizontal).toBeUndefined()
      }),
    ))

  it('pages left from Suggested to Life and through every category, then stops at the last', () =>
    test(gallery(), (root) =>
      Effect.gen(function* () {
        for (const cat of categories.slice(1)) {
          yield* swipe(root, 'swipeLeft')
          expect(shown(root)).toBe(cat)
          expect(root.get(Locator.testId(templates[cat][0]!.name))).toBeDefined()
        }
        expect(pager(root).handlers.swipeLeft).toBeUndefined()
        expect(pager(root).handlers.swipeRight).toBeDefined()
      }),
    ))

  it('pages right back to Suggested and does not wrap past the first', () =>
    test(gallery('Life'), (root) =>
      Effect.gen(function* () {
        yield* swipe(root, 'swipeRight')
        expect(shown(root)).toBe('Suggested')
        expect(pager(root).handlers.swipeRight).toBeUndefined()
        expect(pager(root).handlers.swipeLeft).toBeDefined()
      }),
    ))

  it('lands on the same page as tapping that category tab', () =>
    test(gallery(), (root) =>
      Effect.gen(function* () {
        yield* swipe(root, 'swipeLeft')
        const swiped = root.model()!
        yield* swipe(root, 'swipeRight')
        Locator.fire(root.get(Locator.testId('Life')), 'press')
        yield* TestHost.settle
        expect(root.model()!.fields).toEqual(swiped.fields)
        expect(root.model()!.panel).toBe(swiped.panel)
      }),
    ))

  it('still opens a template from a card tap after paging', () =>
    test(gallery(), (root) =>
      Effect.gen(function* () {
        yield* swipe(root, 'swipeLeft')
        const name = templates.Life[0]!.name
        Locator.fire(root.get(Locator.testId(name)), 'press')
        yield* TestHost.settle
        expect(root.model()!.panel).toBe('habits/full/edit')
        expect(root.model()!.fields.name).toBe(name)
      }),
    ))

  for (const [cover, model] of [
    ['the task editor', { editor: blankTask(now) }],
    ['a busy cover', { busy: 'Exporting…' }],
  ] as const)
    it(`ignores swipes while ${cover} is on top`, () =>
      test({ ...gallery('Life'), ...model }, (root) =>
        Effect.sync(() => {
          expect(pager(root).handlers.swipeLeft).toBeUndefined()
          expect(pager(root).handlers.swipeRight).toBeUndefined()
          expect(shown(root)).toBe('Life')
        }),
      ))
})

const all = (node: HostNode): HostElement[] =>
  node._tag === 'Text' ? [] : [node, ...node.view.children.flatMap(all)]

/**
 * The gallery on the React Native host tree, driven by touches as the phone sends them.
 * Touches bubble from the card to the paging view, as in hostTree's own swipe tests.
 */
function drag(dx: number, dy: number) {
  const tree = makeHostTree()
  const start = { ...initial(notebook(), now), ...gallery() }
  const component = Component.define({
    name: 'Gallery',
    model: Schema.declare<Model>((m): m is Model => !!m),
    message: Schema.declare<Msg>((m): m is Msg => !!m),
  }).make({
    init: () => start,
    update: ($, msg) => applyPatch($.model, msg.patch),
    view: (h, m) => habits(ui(h, m)),
  })
  return Effect.runPromise(
    Effect.gen(function* () {
      const root = yield* Renderer.mount<'Gallery', {}, Model, Msg, never, never, never>(
        component,
        {},
        tree.container,
      )
      yield* root.adopted
      const nodes = all(tree.container)
      const card = nodes.find((n) => n.view.props.testID === templates.Suggested[0]!.name)!
      const view = nodes.find((n) => n.view.props.pageSwipe === true)!
      const chain = [card, view].map((n) => nativeProps(tree, n, n.view) as Record<string, any>)
      const from = { pageX: 300, pageY: 300 }
      const to = { pageX: 300 + dx, pageY: 300 + dy }
      for (const p of chain) p.onTouchStart?.({ nativeEvent: from })
      chain[0]!.onPressIn?.()
      for (const p of chain) p.onTouchMove?.({ nativeEvent: to })
      for (const p of chain) p.onTouchEnd?.()
      const tapped = chain[0]!.onPress?.() as boolean | undefined
      yield* Effect.promise(() => new Promise((r) => setTimeout(r, 0)))
      const m = root.model()!
      return { category: m.fields.category ?? 'Suggested', panel: m.panel, tapped }
    }).pipe(Effect.scoped, Effect.provide(Renderer.layer(tree.host))),
  )
}

describe('habit gallery page swipe on the native host', () => {
  it('pages to Life on a left drag across a card, without opening the card', async () => {
    const r = await drag(-120, 10)
    expect(r).toMatchObject({ category: 'Life', panel: 'habits/full/gallery', tapped: false })
  })

  it('stays on Suggested for a right drag at the first category', async () => {
    expect(await drag(120, 0)).toMatchObject({ category: 'Suggested', panel: 'habits/full/gallery' })
  })

  it('leaves a vertical scroll alone and still opens a card on a tap', async () => {
    // On the phone the card scroll takes the responder from the press; this tree only decides swipes.
    expect((await drag(20, 200)).category).toBe('Suggested')
    expect((await drag(-20, 200)).category).toBe('Suggested')
    expect(await drag(2, 2)).toMatchObject({ category: 'Suggested', panel: 'habits/full/edit' })
  })
})
