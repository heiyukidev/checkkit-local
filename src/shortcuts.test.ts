import { expect, it } from 'vitest'
import { widgetShortcut } from './shortcuts'

it('accepts only the two widget destinations for this installation', () => {
  const scheme = 'com.example.checkkit.offline'
  expect(widgetShortcut(scheme + '://widget/today', scheme)).toBe('today')
  expect(widgetShortcut('checkkit-local://widget/add', 'checkkit-local')).toBe('add')
  expect(widgetShortcut('checkkit-local://widget/add', null)).toBeUndefined()
  expect(widgetShortcut('checkkit-local://widget/add', scheme)).toBeUndefined()
  for (const url of [
    'com.example.checkkit.development://widget/add',
    'checkkit-local://widget/add?title=test',
    'checkkit-local://widget/erase',
    'https://widget/add',
  ])
    expect(widgetShortcut(url, scheme)).toBeUndefined()
})
