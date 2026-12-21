import { describe, it, expect } from 'vitest'
import { Effect, Schema } from 'effect'
import { Component, Renderer } from 'effect/ui'
import { makeHostTree, nativeProps, type HostElement, type HostNode } from './hostTree'
import { initial, fresh } from './initial'
import { ui } from './ui'
import { focus } from './focus'
import { editor } from './editor'
import { blankTask, type Msg, type Model } from './model'
import { calendar, matrix, countdown } from './calendar'
import { onboarding, settings } from './settings'

function all(node: HostNode): HostElement[] {
  if (node._tag === 'Text') return []
  return [node, ...node.view.children.flatMap(all)]
}
describe('React Native host', () => {
  for (const [name, view] of Object.entries({
    focus,
    editor,
    calendar,
    countdown,
    matrix,
    onboarding,
    settings,
  })) {
    it('renders ' + name + ' through the native host without a phone', async () => {
      const tree = makeHostTree()
      const now = new Date(2026, 11, 12, 10).getTime()
      const data = fresh(now)
      const sample = { ...initial(data, now), editor: name === 'editor' ? blankTask(now) : null }
      const component = Component.define({
        name: 'Screen',
        model: Schema.declare<Model>((m): m is Model => !!m),
        message: Schema.declare<Msg>((m): m is Msg => !!m),
      }).make({ init: () => sample, update: ($) => $.model, view: (h, m) => view(ui(h, m)) })
      await Effect.runPromise(
        Effect.gen(function* () {
          const root = yield* Renderer.mount<'Screen', {}, Model, Msg, never, never, never>(
            component,
            {},
            tree.container,
          )
          yield* root.adopted
          const nodes = all(tree.container)
          expect(nodes.length).toBeGreaterThan(5)
          const controls = nodes.filter((n) => n.tag === 'press' && n.view.events.has('press'))
          expect(controls.length).toBeGreaterThan(0)
          for (const node of controls)
            expect(nativeProps(tree, node, node.view).onPress).toBeTypeOf('function')
          for (const node of nodes)
            if (node.tag !== 'text')
              expect(node.view.children.some((t) => t._tag === 'Text' && t.text !== '')).toBe(false)
        }).pipe(Effect.scoped, Effect.provide(Renderer.layer(tree.host))),
      )
    })
  }
})
