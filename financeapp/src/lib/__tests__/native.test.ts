import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('native', () => {
  it('fora do navegador (servidor) não é app nativo', async () => {
    const { isNativeApp, nativePlatform, setupNativeApp } = await import('../native')
    expect(isNativeApp()).toBe(false)
    expect(nativePlatform()).toBe('web')
    const cleanup = await setupNativeApp()
    expect(() => cleanup()).not.toThrow()
  })

  it('no navegador comum não é app nativo', async () => {
    vi.stubGlobal('window', {})
    const { isNativeApp, nativePlatform } = await import('../native')
    expect(isNativeApp()).toBe(false)
    expect(nativePlatform()).toBe('web')
  })

  it('reconhece Android e iOS quando a ponte do Capacitor existe', async () => {
    for (const platform of ['android', 'ios'] as const) {
      vi.resetModules()
      vi.stubGlobal('window', {})
      vi.doMock('@capacitor/core', () => ({
        Capacitor: { isNativePlatform: () => true, getPlatform: () => platform },
      }))
      const { isNativeApp, nativePlatform } = await import('../native')
      expect(isNativeApp()).toBe(true)
      expect(nativePlatform()).toBe(platform)
      vi.doUnmock('@capacitor/core')
    }
  })
})
