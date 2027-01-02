import { describe, expect, it, vi } from 'vitest';
import * as settings from '../domain/settings';
import { createDeviceChrome } from '../../tests/fakes/webdav';
import { createProviderStorageRuntime } from './provider-storage';
import { resetSettings } from './settings-reset';

const SHORTCUTS = { groups: [], items: [{ id: 'a', url: 'https://example.com/' }] };

describe('resetting settings', () => {
  it('clears the options and keeps the content', async () => {
    const chromeApi = createDeviceChrome({
      sync: {
        [settings.themeMode.key]: 'dark',
        [settings.newtabZenMode.key]: true,
        [settings.newtabShortcutsGroupHead.key]: SHORTCUTS,
        [settings.siteSearchCustom.key]: [{ key: 'x' }]
      },
      local: {
        [settings.overlayFontFamily.key]: 'Georgia',
        [settings.bookmarkTopbarSurfaceColorLegacy.key]: '#123456',
        [settings.customQuotes.key]: { quotes: ['q'] },
        [settings.settingsSchemaVersion.key]: 6
      }
    });
    await resetSettings({ chromeApi, provider: createProviderStorageRuntime(chromeApi) });
    expect(chromeApi.storage.sync.values).toEqual({
      [settings.newtabShortcutsGroupHead.key]: SHORTCUTS,
      [settings.siteSearchCustom.key]: [{ key: 'x' }]
    });
    expect(chromeApi.storage.local.values).toEqual({
      [settings.customQuotes.key]: { quotes: ['q'] },
      [settings.settingsSchemaVersion.key]: 6
    });
  });

  it('clears the copies an older version left on the device, which would be synced back', async () => {
    const chromeApi = createDeviceChrome({
      sync: { [settings.themeMode.key]: 'dark' },
      local: { [settings.themeMode.key]: 'light', [settings.newtabShortcutsLegacy.key]: [] }
    });
    await resetSettings({ chromeApi, provider: createProviderStorageRuntime(chromeApi) });
    expect(chromeApi.storage.sync.values).toEqual({});
    expect(chromeApi.storage.local.values).toEqual({ [settings.newtabShortcutsLegacy.key]: [] });
  });

  it('resets the device area when settings are kept there', async () => {
    const chromeApi = createDeviceChrome({
      local: { [settings.localPrimary.key]: true, [settings.themeMode.key]: 'dark' }
    });
    await resetSettings({ chromeApi, provider: createProviderStorageRuntime(chromeApi) });
    expect(chromeApi.storage.local.values).toEqual({ [settings.localPrimary.key]: true });
  });

  it('leaves the device alone when browser sync refuses', async () => {
    const chromeApi = createDeviceChrome({ local: { [settings.overlayFontFamily.key]: 'Georgia' } });
    const provider = createProviderStorageRuntime(chromeApi);
    const area = { ...provider.area, remove: vi.fn().mockRejectedValue(new Error('refused')) };
    await expect(resetSettings({ chromeApi, provider: { area, ready: provider.ready, isModeKnown: () => true } })).rejects.toThrow('refused');
    expect(chromeApi.storage.local.values).toEqual({ [settings.overlayFontFamily.key]: 'Georgia' });
  });
});
