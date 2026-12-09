import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CUSTOM_WALLPAPER_ID_PREFIX,
  DEFAULT_WALLPAPER_ID,
  STORAGE_KEYS,
  WALLPAPER_PREFS_STORAGE_VERSION,
  WALLPAPER_PRELOAD_STORAGE_VERSION,
  clickTile,
  createRuntime,
  findTile,
  installBroadcastChannel,
  installMatchMedia,
  openPanel,
  panelActions,
  panelState,
  readPreloadCache,
  shownWallpaperImage
} from '../../../tests/fakes/wallpaper/runtime';
import { installUploads, settleTasks, upload } from '../../../tests/fakes/wallpaper/uploads';
import { createBrowserFake } from '../../../tests/fakes/browser';
import { installCanvasFake, installImageFake } from '../../../tests/fakes/canvas';

vi.mock('../react/wallpaper-view', async () => ({
  createWallpaperViewController: (await import('../../../tests/fakes/wallpaper/view-recorder')).createRecordingWallpaperView
}));

beforeEach(() => {
  installMatchMedia();
  installBroadcastChannel();
  installImageFake();
  installCanvasFake();
});

const ASSET_REVISION_STORAGE_KEY = '_x_extension_asset_revision_2026_unique_';

describe('the stored wallpaper at start-up', () => {
  it('does not write a default over wallpaper settings whose storage could not be read', async () => {
    const preload = { version: WALLPAPER_PRELOAD_STORAGE_VERSION, wallpapers: { light: { id: 'white-shanshui' } } };
    localStorage.setItem(STORAGE_KEYS.wallpaperPreload, JSON.stringify(preload));
    const browser = createBrowserFake({ sync: { [STORAGE_KEYS.wallpaper]: 'white-shanshui' } });
    const load = browser.storage.sync.get;
    vi.spyOn(browser.storage.sync, 'get').mockImplementation((keys, callback) => {
      if (Array.isArray(keys) && keys.includes(STORAGE_KEYS.wallpaper)) return Promise.reject(new Error('Sync unavailable'));
      return load(keys, callback);
    });
    const { runtime } = await createRuntime({ browser });
    await runtime.bootstrapInitialWallpaper();
    await settleTasks();
    expect(shownWallpaperImage()).toContain('lumno-newtab-monet-coastal-white.webp');
    expect(browser.storage.sync.values[STORAGE_KEYS.wallpaper]).toBe('white-shanshui');
    expect(readPreloadCache()).toEqual(preload);
  });

  it('reads no upload for a built-in wallpaper until the Local tab opens, and then the catalog once', async () => {
    const browser = createBrowserFake({ sync: { [STORAGE_KEYS.wallpaper]: DEFAULT_WALLPAPER_ID } });
    const library = installUploads([
      upload(`${CUSTOM_WALLPAPER_ID_PREFIX}unused`, 'data:image/webp;base64,unused', 'data:image/webp;base64,unused-thumb')
    ], browser);
    const { runtime } = await createRuntime({ browser });

    await runtime.bootstrapInitialWallpaper();
    expect(library.calls.getAll).toBe(0);
    expect(library.calls.get).toEqual([]);

    runtime.createControls();
    openPanel(runtime);
    expect(panelState(runtime).wallpaper.activeTab).toBe('built-in');
    await settleTasks();
    expect(library.calls.getAll).toBe(0);

    panelActions(runtime).selectSourceTab('local');
    expect(panelState(runtime).wallpaper.activeTab).toBe('local');
    await vi.waitFor(() => expect(findTile(runtime, `${CUSTOM_WALLPAPER_ID_PREFIX}unused`)).not.toBeNull());
    expect(library.calls.getAll).toBe(1);

    panelActions(runtime).selectSourceTab('built-in');
    panelActions(runtime).selectSourceTab('local');
    await settleTasks();
    expect(library.calls.getAll).toBe(1);
  });

  it('falls back here without clearing the synced upload another device may still have', async () => {
    const id = `${CUSTOM_WALLPAPER_ID_PREFIX}remote-only`;
    const { runtime, browser } = await createRuntime({
      sync: { [STORAGE_KEYS.wallpaper]: id }
    });

    await runtime.bootstrapInitialWallpaper();

    expect(document.body.getAttribute('data-wallpaper-active')).toBe('true');
    expect(shownWallpaperImage()).toContain('lumno-newtab-monet-coastal-white.webp');
    await settleTasks();
    expect(browser.storage.sync.values[STORAGE_KEYS.wallpaper]).toBe(id);
  });

  it('shows the default for a wallpaper id from a newer install without overwriting it', async () => {
    const { runtime, browser } = await createRuntime({ sync: { [STORAGE_KEYS.wallpaper]: 'future-source-photo' } });

    await runtime.bootstrapInitialWallpaper();
    await settleTasks();

    expect(shownWallpaperImage()).toContain('lumno-newtab-monet-coastal-white.webp');
    expect(browser.storage.sync.values[STORAGE_KEYS.wallpaper]).toBe('future-source-photo');
  });

  it('moves a synced upload that is on this device into local storage, reading only that upload', async () => {
    const id = `${CUSTOM_WALLPAPER_ID_PREFIX}local-record`;
    const browser = createBrowserFake({ sync: { [STORAGE_KEYS.wallpaper]: id } });
    const library = installUploads([upload(id, 'data:image/webp;base64,wallpaper', 'data:image/webp;base64,thumb')], browser);
    const { runtime } = await createRuntime({ browser });

    await runtime.bootstrapInitialWallpaper();

    expect(shownWallpaperImage()).toContain('data:image/webp;base64,wallpaper');
    await vi.waitFor(() => expect(browser.storage.sync.values[STORAGE_KEYS.wallpaper]).toBe(DEFAULT_WALLPAPER_ID));
    expect(browser.storage.local.values[STORAGE_KEYS.localWallpaper]).toBe(id);
    expect(library.calls.get).toEqual([id]);
    expect(library.calls.getAll).toBe(0);

    const syncWrites = vi.spyOn(browser.storage.sync, 'set');
    const localWrites = vi.spyOn(browser.storage.local, 'set');
    const next = await createRuntime({ browser });
    await next.runtime.bootstrapInitialWallpaper();
    await settleTasks();
    expect(syncWrites.mock.calls.some(([payload]) => Object.hasOwn(payload, STORAGE_KEYS.wallpaper))).toBe(false);
    expect(localWrites.mock.calls.some(([payload]) => Object.hasOwn(payload, STORAGE_KEYS.localWallpaper))).toBe(false);
  });

  it('keeps the synced upload when writing its local override fails, then retries safely on the next start', async () => {
    const id = `${CUSTOM_WALLPAPER_ID_PREFIX}retry`;
    const browser = createBrowserFake({ sync: { [STORAGE_KEYS.wallpaper]: id } });
    installUploads([upload(id, 'data:image/webp;base64,retry', 'data:image/webp;base64,thumb')], browser);
    const saveLocal = browser.storage.local.set;
    const rejected = vi.spyOn(browser.storage.local, 'set').mockImplementation((payload, callback) => {
      if (Object.hasOwn(payload, STORAGE_KEYS.localWallpaper)) return Promise.reject(new Error('Local storage unavailable'));
      return saveLocal(payload, callback);
    });
    const first = await createRuntime({ browser });
    await first.runtime.bootstrapInitialWallpaper();
    await settleTasks();
    expect(rejected.mock.calls.some(([payload]) => Object.hasOwn(payload, STORAGE_KEYS.localWallpaper))).toBe(true);
    expect(browser.storage.sync.values[STORAGE_KEYS.wallpaper]).toBe(id);
    expect(browser.storage.local.values[STORAGE_KEYS.localWallpaper]).toBeUndefined();

    rejected.mockRestore();
    const next = await createRuntime({ browser });
    await next.runtime.bootstrapInitialWallpaper();
    await vi.waitFor(() => expect(browser.storage.sync.values[STORAGE_KEYS.wallpaper]).toBe(DEFAULT_WALLPAPER_ID));
    expect(browser.storage.local.values[STORAGE_KEYS.localWallpaper]).toBe(id);
    expect(shownWallpaperImage()).toContain('data:image/webp;base64,retry');
  });

  it('keeps a later local choice while cleaning up a synced legacy upload', async () => {
    const legacy = `${CUSTOM_WALLPAPER_ID_PREFIX}old`;
    const chosen = `${CUSTOM_WALLPAPER_ID_PREFIX}chosen`;
    const browser = createBrowserFake({
      sync: { [STORAGE_KEYS.wallpaper]: legacy },
      local: { [STORAGE_KEYS.localWallpaper]: chosen }
    });
    installUploads([legacy, chosen].map((id) => upload(id, `data:image/webp;base64,${id}`, 'data:image/webp;base64,thumb')), browser);
    const { runtime } = await createRuntime({ browser });
    await runtime.bootstrapInitialWallpaper();
    await vi.waitFor(() => expect(browser.storage.sync.values[STORAGE_KEYS.wallpaper]).toBe(DEFAULT_WALLPAPER_ID));
    expect(browser.storage.local.values[STORAGE_KEYS.localWallpaper]).toBe(chosen);
    expect(shownWallpaperImage()).toContain(`data:image/webp;base64,${chosen}`);
  });

  it('leaves a newer sync selection in place if it arrives while a legacy upload is being saved locally', async () => {
    const id = `${CUSTOM_WALLPAPER_ID_PREFIX}pending`;
    const browser = createBrowserFake({ sync: { [STORAGE_KEYS.wallpaper]: id } });
    installUploads([upload(id, 'data:image/webp;base64,pending', 'data:image/webp;base64,thumb')], browser);
    const saveLocal = browser.storage.local.set;
    let acknowledgeLocal = () => {};
    const delayed = vi.spyOn(browser.storage.local, 'set').mockImplementation((payload, callback) => {
      if (!Object.hasOwn(payload, STORAGE_KEYS.localWallpaper)) return saveLocal(payload, callback);
      acknowledgeLocal = () => { void saveLocal(payload, callback); };
      return undefined;
    });
    const { runtime } = await createRuntime({ browser });
    await runtime.bootstrapInitialWallpaper();
    await vi.waitFor(() => expect(delayed.mock.calls.some(([payload]) => Object.hasOwn(payload, STORAGE_KEYS.localWallpaper))).toBe(true));
    expect(browser.storage.sync.values[STORAGE_KEYS.wallpaper]).toBe(id);
    browser.storage.sync.externalSet({ [STORAGE_KEYS.wallpaper]: 'white-shanshui' });
    acknowledgeLocal();
    await settleTasks();
    expect(browser.storage.local.values[STORAGE_KEYS.localWallpaper]).toBe(id);
    expect(browser.storage.sync.values[STORAGE_KEYS.wallpaper]).toBe('white-shanshui');
  });

  it.each([
    { newer: 'local', title: 'a new local choice', expectedUpload: 'latest', expectedShared: DEFAULT_WALLPAPER_ID },
    { newer: 'return', title: 'a return to the first upload', expectedUpload: 'in-flight', expectedShared: DEFAULT_WALLPAPER_ID },
    { newer: 'panel', title: 'a user selection', expectedUpload: '', expectedShared: 'white-shanshui' },
    { newer: 'none', title: 'no newer change', expectedUpload: 'queued', expectedShared: DEFAULT_WALLPAPER_ID }
  ])('re-evaluates an upload repair after $title', async ({ newer, expectedUpload, expectedShared }) => {
    const first = `${CUSTOM_WALLPAPER_ID_PREFIX}in-flight`;
    const queued = `${CUSTOM_WALLPAPER_ID_PREFIX}queued`;
    const latest = `${CUSTOM_WALLPAPER_ID_PREFIX}latest`;
    const browser = createBrowserFake({ sync: { [STORAGE_KEYS.wallpaper]: first } });
    installUploads([first, queued, latest].map((id) => upload(id, `data:image/webp;base64,${id}`, 'data:image/webp;base64,thumb')), browser);
    const saveLocal = browser.storage.local.set;
    let acknowledgeFirst: (() => void) | undefined;
    let holdFirst = true;
    const writes = vi.spyOn(browser.storage.local, 'set').mockImplementation((payload, callback) => {
      if (!holdFirst || payload[STORAGE_KEYS.localWallpaper] !== first) return saveLocal(payload, callback);
      holdFirst = false;
      // The write itself has landed. Its acknowledgement is still in flight.
      return saveLocal(payload, () => { acknowledgeFirst = callback; });
    });
    const { runtime } = await createRuntime({ browser });
    await runtime.bootstrapInitialWallpaper();
    await vi.waitFor(() => expect(acknowledgeFirst).toBeTypeOf('function'));

    browser.storage.local.externalSet({ [STORAGE_KEYS.localWallpaper]: { version: 1, light: queued, dark: queued } });
    await vi.waitFor(() => expect(shownWallpaperImage()).toContain(queued));

    await act(async () => {
      if (newer === 'panel') {
        runtime.createControls();
        openPanel(runtime);
        panelActions(runtime).selectWallpaper('white-shanshui');
      } else if (newer !== 'none') {
        browser.storage.local.externalSet({ [STORAGE_KEYS.localWallpaper]: newer === 'local' ? latest : first });
      }
      // A acknowledges before the asynchronous reload can replace the queued B repair.
      acknowledgeFirst?.();
      await settleTasks();
    });

    expect(writes.mock.calls.some(([payload]) => payload[STORAGE_KEYS.localWallpaper] === queued)).toBe(newer === 'none');
    expect(browser.storage.local.values[STORAGE_KEYS.localWallpaper])
      .toBe(expectedUpload ? `${CUSTOM_WALLPAPER_ID_PREFIX}${expectedUpload}` : '');
    expect(browser.storage.sync.values[STORAGE_KEYS.wallpaper]).toBe(expectedShared);
  });

  it('does not replace an upload reference when its file has not reached this device yet', async () => {
    const id = `${CUSTOM_WALLPAPER_ID_PREFIX}restoring`;
    const browser = createBrowserFake({
      sync: { [STORAGE_KEYS.wallpaper]: 'white-shanshui' },
      local: { [STORAGE_KEYS.localWallpaper]: id }
    });
    installUploads([], browser);
    const first = await createRuntime({ browser });
    await first.runtime.bootstrapInitialWallpaper();
    await settleTasks();
    expect(shownWallpaperImage()).toContain('lumno-newtab-white-shanshui.webp');
    expect(browser.storage.local.values[STORAGE_KEYS.localWallpaper]).toBe(id);

    installUploads([upload(id, 'data:image/webp;base64,restored', 'data:image/webp;base64,thumb')], browser);
    const restored = await createRuntime({ browser });
    await restored.runtime.bootstrapInitialWallpaper();
    expect(shownWallpaperImage()).toContain('data:image/webp;base64,restored');
    await restored.runtime.waitForInitialWallpaperTone();
    await settleTasks();
  });

  it('leaves an empty sync slot open for startup to move the old device setting', async () => {
    const { runtime, browser } = await createRuntime({ local: { [STORAGE_KEYS.wallpaper]: 'white-shanshui' } });
    await runtime.bootstrapInitialWallpaper();
    await settleTasks();
    expect(browser.storage.sync.values[STORAGE_KEYS.wallpaper]).toBeUndefined();
    browser.storage.sync.externalSet({ [STORAGE_KEYS.wallpaper]: 'white-shanshui' });
    await vi.waitFor(() => expect(shownWallpaperImage()).toContain('lumno-newtab-white-shanshui.webp'));
  });

  it('uses recognizable choices from newer preference structures while preserving their contents', async () => {
    const synced = { version: 20, sameForModes: false, light: 'white-shanshui', dark: 'dark-shanshui-moonlit', future: true };
    const local = { version: 20, light: '', dark: '', future: true };
    const { runtime, browser } = await createRuntime({
      sync: { [STORAGE_KEYS.wallpaper]: synced }, local: { [STORAGE_KEYS.localWallpaper]: local }
    });
    await runtime.bootstrapInitialWallpaper();
    await settleTasks();
    expect(shownWallpaperImage()).toContain('lumno-newtab-white-shanshui.webp');
    expect(browser.storage.sync.values[STORAGE_KEYS.wallpaper]).toEqual(synced);
    expect(browser.storage.local.values[STORAGE_KEYS.localWallpaper]).toEqual(local);
  });

  // Chrome on Windows can fail to open IndexedDB for a moment, such as while it restores
  // several pages at once after an update; the upload is still there on the next start.
  it('keeps this device\'s upload chosen when its library cannot be read at start-up', async () => {
    const id = `${CUSTOM_WALLPAPER_ID_PREFIX}kept`;
    const browser = createBrowserFake({ local: { [STORAGE_KEYS.localWallpaper]: id } });
    const library = installUploads([upload(id, 'data:image/webp;base64,kept', 'data:image/webp;base64,kept-thumb')], browser);
    const failingOpen = vi.fn(() => {
      const request: { error: Error; onerror: (() => void) | null; onsuccess: (() => void) | null; onupgradeneeded: null } = {
        error: new Error('Internal error opening backing store for indexedDB.open.'),
        onerror: null,
        onsuccess: null,
        onupgradeneeded: null
      };
      setTimeout(() => request.onerror?.(), 0);
      return request;
    });
    vi.stubGlobal('indexedDB', { ...library.factory, open: failingOpen });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const first = await createRuntime({ browser });

    await first.runtime.bootstrapInitialWallpaper();
    await settleTasks();

    expect(failingOpen).toHaveBeenCalled();
    expect(shownWallpaperImage()).toContain('lumno-newtab-monet-coastal-white.webp');
    expect(browser.storage.local.values[STORAGE_KEYS.localWallpaper]).toBe(id);

    vi.stubGlobal('indexedDB', library.factory);
    const second = await createRuntime({ browser });
    await second.runtime.bootstrapInitialWallpaper();

    expect(shownWallpaperImage()).toContain('data:image/webp;base64,kept');
  });

  // Chrome drops a CSS custom property over 2 MB, so a stored wallpaper whose data URL is longer
  // would leave the page blank; it has to reach --x-nt-wallpaper-image as a blob URL.
  it('shows an upload whose data URL is too long for CSS through a blob URL', async () => {
    const id = `${CUSTOM_WALLPAPER_ID_PREFIX}oversized`;
    const payload = 'A'.repeat(2 * 1024 * 1024 + 400);
    const browser = createBrowserFake({ local: { [STORAGE_KEYS.localWallpaper]: id } });
    installUploads([upload(id, `data:image/webp;base64,${payload}`, 'data:image/webp;base64,thumb')], browser);
    const created: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      if (blob instanceof Blob) created.push(blob);
      return `blob:chrome-extension://lumno/wallpaper-${created.length}`;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const { runtime } = await createRuntime({ browser });

    await runtime.bootstrapInitialWallpaper();

    expect(shownWallpaperImage()).toBe('url("blob:chrome-extension://lumno/wallpaper-1")');
    expect(created).toHaveLength(1);
    expect(created[0].type).toBe('image/webp');
    expect(created[0].size).toBe((payload.length / 4) * 3);
  });

  it.each(['light', 'dark'])('paints nothing in %s mode before the local upload it uses has loaded', async (mode) => {
    const id = `${CUSTOM_WALLPAPER_ID_PREFIX}initial-${mode}`;
    const browser = createBrowserFake({
      sync: {
        [STORAGE_KEYS.wallpaper]: {
          version: WALLPAPER_PREFS_STORAGE_VERSION, sameForModes: false, light: DEFAULT_WALLPAPER_ID, dark: DEFAULT_WALLPAPER_ID
        }
      },
      local: { [STORAGE_KEYS.localWallpaper]: { version: WALLPAPER_PREFS_STORAGE_VERSION, light: id, dark: id } }
    });
    installUploads([upload(id, `data:image/webp;base64,initial-${mode}`, `data:image/webp;base64,thumb-${mode}`)], browser);
    document.body.setAttribute('data-theme', mode);
    const { runtime } = await createRuntime({ browser });

    runtime.handleThemeModeChange();

    expect(shownWallpaperImage()).toBe('');
    expect(document.body.getAttribute('data-wallpaper-active')).toBeNull();

    await runtime.bootstrapInitialWallpaper();

    // The preload reads the upload from IndexedDB, never a bundled file.
    expect(readPreloadCache()).toEqual(expect.objectContaining({
      version: WALLPAPER_PRELOAD_STORAGE_VERSION,
      wallpapers: expect.objectContaining({ [mode]: { id, customImage: { id } } })
    }));
    expect(shownWallpaperImage()).toContain(`data:image/webp;base64,initial-${mode}`);
  });
});

describe('deleting uploads', () => {
  it('keeps the Local tab open, and a theme change that keeps the choice keeps the tab', async () => {
    const firstId = `${CUSTOM_WALLPAPER_ID_PREFIX}first`;
    const secondId = `${CUSTOM_WALLPAPER_ID_PREFIX}second`;
    const browser = createBrowserFake({ sync: { [STORAGE_KEYS.wallpaper]: DEFAULT_WALLPAPER_ID } });
    installUploads([firstId, secondId].map((id, index) =>
      upload(id, `data:image/webp;base64,${id}`, `data:image/webp;base64,${id}-thumb`, index + 1)), browser);
    document.body.setAttribute('data-theme', 'light');
    const { runtime } = await createRuntime({ browser });
    await runtime.bootstrapInitialWallpaper();
    runtime.createControls();
    openPanel(runtime);
    panelActions(runtime).selectSourceTab('local');
    const activeTab = () => panelState(runtime).wallpaper.activeTab;
    const localIds = () => panelState(runtime).wallpaper.local.tiles.map((tile) => tile.id);
    await vi.waitFor(() => expect(localIds()).toEqual([firstId, secondId]));
    expect(activeTab()).toBe('local');

    // Each delete writes an asset revision, which reloads the stored state.
    panelActions(runtime).deleteWallpaper(firstId);
    await vi.waitFor(() => expect(browser.storage.local.values[ASSET_REVISION_STORAGE_KEY]).toBeDefined());
    await vi.waitFor(() => expect(findTile(runtime, firstId)).toBeNull());
    await settleTasks();
    expect(activeTab()).toBe('local');

    clickTile(runtime, secondId);
    await vi.waitFor(() => expect(browser.storage.local.values[STORAGE_KEYS.localWallpaper]).toBe(secondId));
    panelActions(runtime).deleteWallpaper(secondId);
    await vi.waitFor(() => expect(findTile(runtime, secondId)).toBeNull());
    await settleTasks();
    expect(activeTab()).toBe('local');

    panelActions(runtime).selectSourceTab('bing');
    document.body.setAttribute('data-theme', 'dark');
    runtime.handleThemeModeChange();
    await settleTasks();
    expect(activeTab()).toBe('bing');
  });
});
