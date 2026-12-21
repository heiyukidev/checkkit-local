import { describe, it, expect, vi, afterEach } from 'vitest'

const configure = require('../app.config.js')
const config = require('../app.json').expo

describe('internal Expo updates', () => {
  afterEach(() => vi.unstubAllEnvs())
  it('leaves ordinary builds off the development channel', () => {
    vi.stubEnv('CHECKKIT_OTA', undefined)
    expect(configure({ config }).updates).toEqual({ enabled: false })
  })
  it('defers checks to the local switch and removes launch error text', () => {
    vi.stubEnv('CHECKKIT_OTA', '1')
    expect(configure({ config }).updates).toEqual({ enabled: false })
    const projectId = 'example-project'
    const app = configure({ config: { ...config, extra: { eas: { projectId } } } })
    expect(app.runtimeVersion).toEqual({ policy: 'appVersion' })
    expect(app.updates).toEqual({
      enabled: true,
      url: 'https://u.expo.dev/' + projectId,
      fallbackToCacheTimeout: 0,
      checkAutomatically: 'NEVER',
      requestHeaders: { 'expo-channel-name': 'development', 'Expo-Fatal-Error': '' },
    })
  })
})
