import { expect } from 'vitest'
import { Effect } from 'effect'
import { TestHost, Locator } from 'effect/ui/testing'
import { Checkkit } from './app'
import { fresh, initial } from './initial'

export const now = new Date(2026, 11, 12, 8, 0).getTime()
const open = () => TestHost.mount(Checkkit, { initial: initial(fresh(now), now) })
export type Root = Effect.Success<ReturnType<typeof open>>
export function fire(root: Root, id: string, value?: string) {
  Locator.fire(root.get(Locator.testId(id)), value === undefined ? 'press' : 'change', value)
  return TestHost.settle
}
export function run(test: (root: Root) => typeof TestHost.settle) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const root = yield* open()
      yield* test(root)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )
}
export function ready(root: Root) {
  return Effect.gen(function* () {
    for (let n = 0; n < 3; n++) yield* fire(root, 'Continue')
    expect(root.text()).toContain('Getting Started')
  })
}
