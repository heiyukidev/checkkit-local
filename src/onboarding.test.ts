import { it, expect } from 'vitest'
import { Schema, Effect } from 'effect'
import { Component } from 'effect/ui'
import { TestHost, Locator } from 'effect/ui/testing'
import { fresh, initial } from './initial'
import { ui } from './ui'
import { onboarding } from './settings'
import { type Model, type Msg } from './model'
it('navigates onboarding on the Effect renderer and preserves selections after going back', async () => {
  const app = Component.define({
    name: 'Setup',
    model: Schema.declare<Model>((m): m is Model => !!m),
    message: Schema.declare<Msg>((m): m is Msg => !!m),
  }).make({
    init: () => initial(fresh(1), 1),
    update: ($, msg) => ({ ...$.model, fields: { ...$.model.fields, ...msg.patch.fieldsPatch } }),
    view: (h, m) => onboarding(ui(h, m)),
  })
  await Effect.runPromise(
    Effect.gen(function* () {
      const root = yield* TestHost.mount(app, {})
      expect(root.text()).toContain('Choose the features')
      for (const id of ['Continue', 'Shopping', 'Continue', 'Previous step']) {
        Locator.fire(root.get(Locator.testId(id)), 'press')
        yield* TestHost.settle
      }
      expect(root.model()?.fields.onboardLists).toContain('shopping')
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )
})
