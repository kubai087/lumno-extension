// Choosing a wallpaper: loading custom wallpapers, applying the stored
// or picked wallpaper once it is ready, and saving the choice and whether
// wallpapers are on, per mode.
import type { WallpaperRecord } from '../../../shared/wallpaper-records';
import type { RemoteContentClient } from '../../remote-content';
import type { WallpaperEffectPrefsRuntime } from './wallpaper-effect-prefs';
import type { WallpaperSources } from './wallpaper-sources';
import type { StoredValue, WallpaperStorage } from './wallpaper-storage';
import type { WallpaperVisual } from './wallpaper-visual';
import { newtabCuratedMixExcluded, newtabDailyWallpaperPicks, newtabLinkWallpapers, newtabLocalWallpaper, newtabOnlineWallpaper, newtabWallpaper, newtabWallpaperEffect } from '../../../domain/settings/newtab-wallpaper';
import type { SettingsStore } from '../../../platform/settings-store';
import type { ShowToast, Translate } from '../../newtab-types';
import * as REMOTE_CONTENT from '../../remote-content';
import { NEWTAB_LOCAL_WALLPAPER_DISABLED_VALUE, NEWTAB_WALLPAPER_DEFAULT_ID, NEWTAB_WALLPAPER_MODES } from '../wallpaper-options';
import type {
  CachedWallpaperImage,
  WallpaperItem,
  WallpaperMode
} from './wallpaper-runtime-types';
import { newtabWallpaperPreload } from '../../../domain/settings/newtab-wallpaper';
import type { OnlineWallpapers } from './online-wallpapers';
import { isLinkWallpaperId } from './wallpaper-library';
import type { WallpaperLibrary } from './wallpaper-library';
import type { WallpaperChoice } from './wallpaper-choice';
import type { InitialWallpaper } from './initial-wallpaper';
import { createWallpaperTransitionLayer, releaseWallpaperTransitionLayer } from '../../dom/wallpaper-transition-layer';
import type { WallpaperPreloadCache } from './wallpaper-preload-cache';
import { createEventBus } from '../../../shared/state/events';
import { getDynamicWallpaper } from '../dynamic-wallpapers';

interface WallpaperSelectionDeps extends
  Pick<WallpaperPreloadCache, 'writeWallpaperPreloadCache'>,
  Pick<WallpaperSources,
    'getWallpaperById' | 'getWallpaperImageUrl' | 'normalizeNewtabWallpaperId' | 'normalizeWallpaperMode' |
    'getDisplayedWallpaperImageUrl' | 'getCachedWallpaperImage' | 'isCustomWallpaperId'>,
  Pick<WallpaperStorage, 'mergeCustomWallpaperRecords' |
    'readCustomWallpaperRecords' | 'normalizeCustomWallpaperRecord' | 'getEffectiveWallpaperIdForMode' | 'resolveSyncedWallpaperValue' |
    'resolveLocalWallpaperOverride' | 'applyLocalWallpaperMigrations' | 'setWallpaperPrefs' |
    'writeSyncedWallpaperValue' | 'getWallpaperStorageRawIds' | 'isOnlineWallpaperId' | 'writeLocalWallpaperValue' |
    'buildLocalWallpaperStorageValue' | 'readStoredSetting' | 'mergeOnlineWallpaperValue' |
    'getStoredCustomWallpaperIds' | 'hasLoadedStoredCustomWallpaper' | 'readCustomWallpaperRecordsByIds' |
    'getWritableWallpaperPrefs' | 'getWritableLocalWallpaperOverrides' | 'writeCurrentWallpaperPrefs' |
    'getWallpaperModePreferenceOrder' | 'hasAnyWallpaperEnabled' | 'getFirstEnabledWallpaperIdForModes' |
    'getCopyableWallpaperLocalOverrideForId' | 'getWallpaperLocalOverrideForMode'>,
  Pick<WallpaperVisual,
    'waitForWallpaperImageReady' | 'applyWallpaperVisualState' | 'scheduleWallpaperVisualRefresh' >,
  Pick<WallpaperEffectPrefsRuntime,
    'synchronizeWallpaperEffectPrefsWithWallpaperModes' | 'applyWallpaperEffectForResolvedMode' |
    'getWallpaperEffectStorageValue' | 'getWallpaperEffectPrefsForEditMode' | 'setSharedWallpaperEffectPrefs' |
    'getWallpaperEffectPrefsForMode'> {
  // Reads this device's copies of these network images into the cache map.
  readCachedWallpaperImages(ids: string[]): Promise<void>;
  // Starts caching every link wallpaper's image on this device.
  cacheListedLinkWallpapers(): void;
  refreshWallpaperAdaptiveSampler(): void;
  // Starts caching the images the modes show, and tomorrow's daily photos.
  cacheShownWallpaperImages(): void;
  settings: Pick<SettingsStore, 'getStored' | 'include' | 'set'>;
  // Adds the upload the preload already read, if any, to the loaded ones.
  takePreloadedCustomWallpaper(): Promise<void>;
  warnWallpaperStoreFailure(message: string): (error: unknown) => void;
  showToast: ShowToast;
  t: Translate;
  remoteClient: Pick<RemoteContentClient, 'restoreWallpaper' | 'setPinnedIds' | 'ensureWallpaper'>;
  dailyWallpaperStandIns: Map<string, CachedWallpaperImage>;
  window: Window;
  online: OnlineWallpapers;
  library: WallpaperLibrary;
  choice: WallpaperChoice;
  initialWallpaper: InitialWallpaper;
  beginVisualChange(): number;
  isLatestVisualChange(seq: number): boolean;
  getAppliedVisual(): { url: string; id: string };
  document: Document;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object';
}

interface WallpaperSelectionEvents {
  // The wallpaper the edited mode uses may have moved to another source.
  chosen: null;
}

function createWallpaperSelection(deps: WallpaperSelectionDeps) {
  const {
    mergeCustomWallpaperRecords,
    document,
    initialWallpaper,
    beginVisualChange,
    isLatestVisualChange,
    getAppliedVisual,
    choice,
    library,
    online,
    settings,
    getWallpaperById,
    waitForWallpaperImageReady,
    getWallpaperImageUrl,
    readCachedWallpaperImages,
    readCustomWallpaperRecords,
    cacheListedLinkWallpapers,
    normalizeNewtabWallpaperId,
    normalizeWallpaperMode,
    writeWallpaperPreloadCache,
    applyWallpaperVisualState,
    refreshWallpaperAdaptiveSampler,
    scheduleWallpaperVisualRefresh,
    getDisplayedWallpaperImageUrl,
    getEffectiveWallpaperIdForMode,
    cacheShownWallpaperImages,
    resolveSyncedWallpaperValue,
    resolveLocalWallpaperOverride,
    applyLocalWallpaperMigrations,
    setWallpaperPrefs,
    synchronizeWallpaperEffectPrefsWithWallpaperModes,
    applyWallpaperEffectForResolvedMode,
    writeSyncedWallpaperValue,
    getWallpaperStorageRawIds,
    isOnlineWallpaperId,
    writeLocalWallpaperValue,
    buildLocalWallpaperStorageValue,
    getWallpaperEffectStorageValue,
    readStoredSetting,
    mergeOnlineWallpaperValue,
    takePreloadedCustomWallpaper,
    getStoredCustomWallpaperIds,
    hasLoadedStoredCustomWallpaper,
    readCustomWallpaperRecordsByIds,
    warnWallpaperStoreFailure,
    showToast,
    t,
    remoteClient,
    getCachedWallpaperImage,
    dailyWallpaperStandIns,
    window,
    getWritableWallpaperPrefs,
    getWritableLocalWallpaperOverrides,
    writeCurrentWallpaperPrefs,
    isCustomWallpaperId,
    getWallpaperEffectPrefsForEditMode,
    getWallpaperModePreferenceOrder,
    hasAnyWallpaperEnabled,
    getFirstEnabledWallpaperIdForModes,
    getCopyableWallpaperLocalOverrideForId,
    setSharedWallpaperEffectPrefs,
    getWallpaperEffectPrefsForMode,
    getWallpaperLocalOverrideForMode
  } = deps;
  const events = createEventBus<WallpaperSelectionEvents>();


  let hasWallpaperBootstrapStarted = false;
  let customWallpaperCatalogPromise: Promise<WallpaperRecord[]> | null = null;
  let lastActiveWallpaperId = '';
  const lastActiveWallpaperIdsByMode: Record<WallpaperMode, string> = {
    light: '',
    dark: ''
  };
  function primeWallpaperImage(id: unknown): Promise<void> {
    const wallpaper = getWallpaperById(id);
    return waitForWallpaperImageReady(wallpaper ? getWallpaperImageUrl(wallpaper) : '');
  }
  function loadCustomWallpapers(): Promise<WallpaperRecord[]> {
    if (library.state.uploadsLoaded) {
      return Promise.resolve(library.state.uploads);
    }
    if (customWallpaperCatalogPromise) {
      return customWallpaperCatalogPromise;
    }
    const linkImagesTask = readCachedWallpaperImages(library.state.links.map((item) => item.id));
    customWallpaperCatalogPromise = readCustomWallpaperRecords().then((records) => {
      const showRecords = () => {
        library.uploadsRead(records);
        return records;
      };
      // Wait for cached link images so the tiles do not load full images from the links first.
      return library.state.links.length ? linkImagesTask.then(showRecords) : showRecords();
    }).catch(() => {
      return library.state.uploads;
    }).finally(() => {
      customWallpaperCatalogPromise = null;
      cacheListedLinkWallpapers();
    });
    return customWallpaperCatalogPromise;
  }

  function refreshCustomWallpapers(): Promise<WallpaperRecord[]> {
    library.invalidateUploads();
    return loadCustomWallpapers();
  }

  function rememberActiveWallpaperId(mode: unknown, id: unknown): void {
    const nextId = normalizeNewtabWallpaperId(id);
    if (!nextId) {
      return;
    }
    const normalizedMode = normalizeWallpaperMode(mode);
    lastActiveWallpaperId = nextId;
    lastActiveWallpaperIdsByMode[normalizedMode] = nextId;
    if (choice.state.prefs && choice.state.prefs.sameForModes) {
      NEWTAB_WALLPAPER_MODES.forEach((item) => {
        lastActiveWallpaperIdsByMode[item] = nextId;
      });
    }
  }

  function applyNewtabWallpaper(value: unknown, options?: { mode?: WallpaperMode } | null): void {
    const config = options || {};
    const mode = normalizeWallpaperMode(config.mode || choice.getResolvedWallpaperMode());
    const nextId = normalizeNewtabWallpaperId(value);
    const wallpaper = getWallpaperById(nextId);
    const imageUrl = wallpaper ? getWallpaperImageUrl(wallpaper) : '';
    const isInitialWallpaperApply = !initialWallpaper.applied;
    const visualSeq = beginVisualChange();
    choice.setShownId(wallpaper ? wallpaper.id : '');
    if (choice.state.shownId) {
      rememberActiveWallpaperId(mode, choice.state.shownId);
    }
    writeWallpaperPreloadCache();
    if (isInitialWallpaperApply) {
      applyWallpaperVisualState(wallpaper);
      refreshWallpaperAdaptiveSampler();
      scheduleWallpaperVisualRefresh(visualSeq);
      initialWallpaper.finish();
      if (getAppliedVisual().url !== imageUrl) {
        showWallpaperWhenReady(wallpaper, imageUrl, visualSeq);
      }
      return;
    }
    initialWallpaper.finish();
    showWallpaperWhenReady(wallpaper, imageUrl, visualSeq);
  }

  // Keeps the current wallpaper until the next one has loaded, or until its fallback is ready.
  function showWallpaperWhenReady(wallpaper: WallpaperItem | null, imageUrl: string, visualSeq: number): void {
    void waitForWallpaperImageReady(imageUrl).then(() => {
      return waitForWallpaperImageReady(wallpaper ? getDisplayedWallpaperImageUrl(wallpaper) : '');
    }).then(() => {
      if (!isLatestVisualChange(visualSeq)) {
        return;
      }
      const displayedUrl = wallpaper ? getDisplayedWallpaperImageUrl(wallpaper) : '';
      const applied = getAppliedVisual();
      const switchesDynamic = (wallpaper?.id || '') !== applied.id &&
        Boolean(getDynamicWallpaper(wallpaper?.id) || getDynamicWallpaper(applied.id));
      const shouldAnimateVisualChange = displayedUrl !== applied.url || Boolean(wallpaper) !== Boolean(applied.id) ||
        switchesDynamic;
      const transitionLayer = shouldAnimateVisualChange ? createWallpaperTransitionLayer(document, window) : null;
      applyWallpaperVisualState(wallpaper);
      releaseWallpaperTransitionLayer(window, transitionLayer);
      scheduleWallpaperVisualRefresh(visualSeq);
    });
  }

  function applyResolvedNewtabWallpaper(options?: { mode?: WallpaperMode } | null): void {
    const mode = choice.getResolvedWallpaperMode();
    applyNewtabWallpaper(getEffectiveWallpaperIdForMode(mode), { ...options, mode });
    if (choice.state.loaded) cacheShownWallpaperImages();
  }

  let repairingLocalWallpaper: { synced: unknown; local: unknown } | null = null;
  let queuedLocalWallpaperRepair: { synced: unknown; local: unknown } | null = null;

  function syncSnapshot(): string {
    return JSON.stringify([settings.getStored(newtabWallpaper), settings.getStored(newtabOnlineWallpaper)]);
  }

  function isSameWallpaperRepair(left: { synced: unknown; local: unknown }, synced: unknown, local: unknown): boolean {
    return JSON.stringify([left.synced, left.local]) === JSON.stringify([synced, local]);
  }

  function persistStoredWallpaperRepairs(synced: unknown, local: unknown): void {
    // The store notifies subscribers optimistically, so its own notification repeats the repair in
    // flight; that repeat is dropped. A different repair is kept and runs once the one in flight
    // settles, so a change that arrives mid-write is not lost.
    if (repairingLocalWallpaper) {
      if (!isSameWallpaperRepair(repairingLocalWallpaper, synced, local)) {
        queuedLocalWallpaperRepair = { synced, local };
      }
      return;
    }
    runStoredWallpaperRepair(synced, local);
  }

  function runStoredWallpaperRepair(synced: unknown, local: unknown): void {
    if (local === null) {
      if (synced !== null) writeSyncedWallpaperValue(synced);
      return;
    }
    const expectedSync = syncSnapshot();
    repairingLocalWallpaper = { synced, local };
    // Retire a synced upload only after its local choice is durable. The store
    // notifies subscribers optimistically, so those notifications must not retire it early.
    void writeLocalWallpaperValue(local).then((saved) => {
      if (saved && synced !== null && syncSnapshot() === expectedSync &&
          JSON.stringify(settings.getStored(newtabLocalWallpaper)) === JSON.stringify(local)) {
        writeSyncedWallpaperValue(synced);
      }
    }).finally(() => {
      repairingLocalWallpaper = null;
      const queued = queuedLocalWallpaperRepair;
      queuedLocalWallpaperRepair = null;
      if (queued && !isSameWallpaperRepair({ synced, local }, queued.synced, queued.local)) {
        runStoredWallpaperRepair(queued.synced, queued.local);
      }
    });
  }

  function applyStoredWallpaperState(syncedValue: StoredValue, localValue: StoredValue,
    onlineUnread: boolean, uploadsUnread: boolean): void {
    const syncedResolution = resolveSyncedWallpaperValue(syncedValue.value, syncedValue.hasValue);
    const localResolution = resolveLocalWallpaperOverride(localValue.value, localValue.hasValue);
    const migrated = applyLocalWallpaperMigrations(
      localResolution.overrides,
      syncedResolution.localMigrations
    );
    setWallpaperPrefs(syncedResolution.prefs, migrated.overrides);
    choice.markLoaded();
    choice.setEditMode(syncedResolution.prefs.sameForModes
      ? choice.getResolvedWallpaperMode()
      : normalizeWallpaperMode(choice.state.editMode));
    const didSyncWallpaperEffects = synchronizeWallpaperEffectPrefsWithWallpaperModes();
    applyWallpaperEffectForResolvedMode();
    applyResolvedNewtabWallpaper();
    events.emit('chosen', null);
    const dependsOnLocal = Boolean(syncedResolution.localMigrations.light || syncedResolution.localMigrations.dark);
    const canWriteLocal = localResolution.canRewrite && !localValue.unread && !uploadsUnread;
    const canWriteSynced = syncedResolution.canRewrite && !syncedValue.unread && !onlineUnread &&
      (!dependsOnLocal || canWriteLocal);
    // Move online picks saved under the shared key before older versions clear them.
    const legacyOnline = !syncedValue.fromOnlineKey && getWallpaperStorageRawIds(syncedValue.value).some(isOnlineWallpaperId);
    const syncedRepair = canWriteSynced ? syncedResolution.sanitizedValue ?? (legacyOnline ? syncedValue.value : null) : null;
    const needsLocalWrite = localResolution.shouldRewrite || migrated.changed || (dependsOnLocal && syncedRepair !== null);
    const localRepair = canWriteLocal && needsLocalWrite && (!migrated.changed || canWriteSynced)
      ? buildLocalWallpaperStorageValue(migrated.overrides, syncedResolution.prefs.sameForModes)
      : null;
    persistStoredWallpaperRepairs(syncedRepair, localRepair);
    if (didSyncWallpaperEffects) {
      void settings.set(newtabWallpaperEffect, getWallpaperEffectStorageValue());
    }
  }

  function loadStoredWallpaperState(options?: { shouldApply?: () => boolean } | null): Promise<boolean> {
    const config = options || {};
    const changeSeq = choice.storageChange;
    return Promise.all([
      readStoredSetting(newtabWallpaper),
      readStoredSetting(newtabLocalWallpaper),
      readStoredSetting(newtabOnlineWallpaper),
      readStoredSetting(newtabLinkWallpapers),
      readStoredSetting(newtabDailyWallpaperPicks),
      readStoredSetting(newtabCuratedMixExcluded)
    ]).then((stored) => {
      online.restoreDailyPicks(stored[4].value);
      // Before any photo resolves: the random daily photo and the mix's pages follow it.
      REMOTE_CONTENT.setRandomMixExcluded(stored[5].value);
      const results = [mergeOnlineWallpaperValue(stored[0], stored[2]), stored[1]];
      const linksChanged = library.restoreLinks(stored[3].value);
      const linkIds = getWallpaperStorageRawIds(results[0].value).filter(isLinkWallpaperId);
      let uploadsUnread = false;
      const customWallpaperPromise = takePreloadedCustomWallpaper().then(() => {
        const customWallpaperIds = getStoredCustomWallpaperIds(results)
          .filter((id) => !hasLoadedStoredCustomWallpaper(id));
        return customWallpaperIds.length > 0
          ? readCustomWallpaperRecordsByIds(customWallpaperIds).then((records) => {
            mergeCustomWallpaperRecords(records);
          })
          : null;
      }).catch((error: unknown) => {
        uploadsUnread = true;
        warnWallpaperStoreFailure('Could not read local wallpapers; showing the default.')(error);
      });
      const remoteIds = getWallpaperStorageRawIds(results[0].value)
        .map((id) => normalizeNewtabWallpaperId(id))
        .filter((id) => REMOTE_CONTENT.wallpaperFromId(id));
      // Picks are dated Bing photos or bundled ones; restore them like any chosen photo.
      const pickIds = remoteIds.map((id) => online.getDailyPick(id)).filter(Boolean);
      const preloadedDailyCopies = readPreloadedDailyWallpaperCopies();
      // Read cached copies only once photos are restored: the daily Bing photo resolves from storage.
      const cachedImagesTask = Promise.all(remoteIds.concat(pickIds).map((id) => remoteClient.restoreWallpaper(id)))
        .then(() => readCachedWallpaperImages(linkIds.concat(remoteIds.map((id) => getWallpaperById(id))
          .filter((item): item is WallpaperItem => Boolean(item && item.cacheImage)).map((item) => item.dailyId || item.id))
          .concat(Array.from(preloadedDailyCopies.values()).map((image) => image.id))))
        .then(() => preloadedDailyCopies.forEach((image, slotId) => {
          const copy = getCachedWallpaperImage(image.id, image.url);
          if (copy && !dailyWallpaperStandIns.has(slotId)) dailyWallpaperStandIns.set(slotId, copy);
        }));
      return Promise.all([customWallpaperPromise, cachedImagesTask]).then(() => {
        if (!choice.isLatestStorageChange(changeSeq) ||
            typeof config.shouldApply === 'function' && !config.shouldApply()) {
          return false;
        }
        applyStoredWallpaperState(results[0], results[1], Boolean(stored[2].unread), uploadsUnread);
        cacheShownWallpaperImages();
        if (linksChanged && library.state.uploadsLoaded) {
          cacheListedLinkWallpapers();
        }
        remoteClient.setPinnedIds(remoteIds);
        if (remoteIds.includes(REMOTE_CONTENT.BING_DAILY_ID)) {
          void remoteClient.ensureWallpaper(REMOTE_CONTENT.BING_DAILY_ID).then(() => {
            if (getEffectiveWallpaperIdForMode(choice.getResolvedWallpaperMode()) === REMOTE_CONTENT.BING_DAILY_ID) {
              applyResolvedNewtabWallpaper();
            }
            online.remoteContentChanged();
          }).catch(() => {
            // Offline or Bing is down: the built-in stand-in stays until the next visit.
          });
        }
        return true;
      });
    });
  }

  // The copy the preload painted for each daily slot (see wallpaper-preload.ts), which stands in
  // until the slot's photo of the day has its own copy, so the first frame and the runtime agree.
  function readPreloadedDailyWallpaperCopies(): Map<string, { id: string; url: string }> {
    const copies = new Map<string, { id: string; url: string }>();
    try {
      const data: unknown = JSON.parse(window.localStorage.getItem(newtabWallpaperPreload.key) || 'null');
      const wallpapers = isRecord(data) && isRecord(data.wallpapers) ? data.wallpapers : {};
      const today = REMOTE_CONTENT.localDay(Date.now());
      NEWTAB_WALLPAPER_MODES.forEach((mode) => {
        const entry = wallpapers[mode];
        if (!isRecord(entry) || typeof entry.id !== 'string' || !REMOTE_CONTENT.isDailyWallpaperId(entry.id)) return;
        const next = isRecord(entry.next) ? entry.next : null;
        const image = next && next.day === today ? next.cachedImage : entry.cachedImage;
        if (isRecord(image) && typeof image.id === 'string' && typeof image.url === 'string') {
          copies.set(entry.id, { id: image.id, url: image.url });
        }
      });
    } catch {
      // Only a head start; a slot without a stand-in shows its photo once cached.
    }
    return copies;
  }

  function bootstrapInitialWallpaper(): Promise<void> {
    if (hasWallpaperBootstrapStarted) {
      return initialWallpaper.ready;
    }
    hasWallpaperBootstrapStarted = true;
    void loadStoredWallpaperState();
    return initialWallpaper.ready;
  }

  function normalizeWallpaperRestoreId(mode: unknown): string {
    const normalizedMode = normalizeWallpaperMode(mode);
    return normalizeNewtabWallpaperId(lastActiveWallpaperIdsByMode[normalizedMode]) ||
      normalizeNewtabWallpaperId(lastActiveWallpaperId) ||
      NEWTAB_WALLPAPER_DEFAULT_ID;
  }

  function persistWallpaperEnabled(enabled: boolean): void {
    online.dropSelections();
    choice.beginStorageChange();
    const prefs = getWritableWallpaperPrefs();
    const overrides = getWritableLocalWallpaperOverrides();
    if (enabled) {
      NEWTAB_WALLPAPER_MODES.forEach((mode) => {
        if (getEffectiveWallpaperIdForMode(mode)) {
          return;
        }
        overrides[mode] = null;
        prefs[mode] = normalizeWallpaperRestoreId(mode);
      });
      if (prefs.sameForModes) {
        const sharedId = prefs.light || prefs.dark || normalizeWallpaperRestoreId(choice.getResolvedWallpaperMode());
        prefs.light = sharedId;
        prefs.dark = sharedId;
        overrides.dark = overrides.light;
      }
      setWallpaperPrefs(prefs, overrides);
      applyResolvedNewtabWallpaper();
      events.emit('chosen', null);
      writeCurrentWallpaperPrefs({ showError: true });
      return;
    }
    NEWTAB_WALLPAPER_MODES.forEach((mode) => {
      const activeId = getEffectiveWallpaperIdForMode(mode);
      if (activeId) {
        rememberActiveWallpaperId(mode, activeId);
      }
      if (activeId && isCustomWallpaperId(activeId)) {
        overrides[mode] = NEWTAB_LOCAL_WALLPAPER_DISABLED_VALUE;
        return;
      }
      overrides[mode] = null;
      prefs[mode] = '';
    });
    if (prefs.sameForModes) {
      prefs.dark = prefs.light;
      overrides.dark = overrides.light;
    }
    setWallpaperPrefs(prefs, overrides);
    applyResolvedNewtabWallpaper();
    events.emit('chosen', null);
    writeCurrentWallpaperPrefs({ showError: true });
  }

  function persistWallpaperModeConsistency(sameForModes: boolean, editMode = choice.getResolvedWallpaperMode()): void {
    const nextSameForModes = sameForModes !== false;
    const prefs = getWritableWallpaperPrefs();
    const overrides = getWritableLocalWallpaperOverrides();
    if (prefs.sameForModes === nextSameForModes) {
      return;
    }
    online.dropSelections();
    choice.beginStorageChange();
    if (!nextSameForModes) {
      const sharedEffectPrefs = getWallpaperEffectPrefsForEditMode();
      const modeOrder = getWallpaperModePreferenceOrder();
      const sharedId = hasAnyWallpaperEnabled()
        ? getFirstEnabledWallpaperIdForModes(modeOrder)
        : '';
      const sharedOverride = getCopyableWallpaperLocalOverrideForId(modeOrder, sharedId);
      prefs.sameForModes = false;
      prefs.light = sharedOverride
        ? (prefs.light || NEWTAB_WALLPAPER_DEFAULT_ID)
        : sharedId;
      prefs.dark = prefs.light;
      if (sharedOverride) {
        overrides.light = sharedOverride;
        overrides.dark = sharedOverride;
      } else {
        overrides.light = null;
        overrides.dark = null;
      }
      setSharedWallpaperEffectPrefs(sharedEffectPrefs);
    } else {
      const sharedMode = choice.getWallpaperEditMode();
      const sharedEffectPrefs = getWallpaperEffectPrefsForMode(sharedMode);
      const sharedId = getEffectiveWallpaperIdForMode(sharedMode, true);
      const sharedOverride = getWallpaperLocalOverrideForMode(sharedMode);
      prefs.sameForModes = true;
      prefs.light = sharedOverride && isCustomWallpaperId(sharedOverride)
        ? (prefs[sharedMode] || NEWTAB_WALLPAPER_DEFAULT_ID)
        : sharedId;
      prefs.dark = prefs.light;
      overrides.light = sharedOverride || null;
      overrides.dark = overrides.light;
      setSharedWallpaperEffectPrefs(sharedEffectPrefs);
    }
    setWallpaperPrefs(prefs, overrides, editMode);
    applyWallpaperEffectForResolvedMode();
    applyResolvedNewtabWallpaper();
    events.emit('chosen', null);
    writeCurrentWallpaperPrefs({ showError: true });
    void settings.set(newtabWallpaperEffect, getWallpaperEffectStorageValue());
  }

  function persistNewtabWallpaper(id: unknown): void {
    const nextId = normalizeNewtabWallpaperId(id);
    if (choice.state.prefs?.sameForModes === false && getDynamicWallpaper(nextId)) {
      // A dynamic scene follows the clock, so it cannot differ per mode. Say so rather than
      // leaving the choice looking like it took effect.
      showToast(t('newtab_wallpaper_dynamic_shared_only',
        'Dynamic wallpapers apply to both modes. Switch to Shared to use one.'), true);
      return;
    }
    online.dropSelections();
    choice.beginStorageChange();
    const prefs = getWritableWallpaperPrefs();
    const overrides = getWritableLocalWallpaperOverrides();
    const targetModes = prefs.sameForModes
      ? NEWTAB_WALLPAPER_MODES.slice()
      : [choice.getWallpaperEditMode()];
    targetModes.forEach((mode) => {
      if (nextId && isCustomWallpaperId(nextId)) {
        overrides[mode] = nextId;
        rememberActiveWallpaperId(mode, nextId);
        return;
      }
      overrides[mode] = null;
      prefs[mode] = nextId;
      if (nextId) {
        rememberActiveWallpaperId(mode, nextId);
      }
    });
    if (prefs.sameForModes) {
      prefs.dark = prefs.light;
      overrides.dark = overrides.light;
    }
    setWallpaperPrefs(prefs, overrides);
    remoteClient.setPinnedIds([prefs.light, prefs.dark]);
    applyResolvedNewtabWallpaper();
    if (nextId && isCustomWallpaperId(nextId)) {
      writeLocalWallpaperValue(
        buildLocalWallpaperStorageValue(choice.state.overrides, prefs.sameForModes),
        { showError: true }
      );
      return;
    }
    writeCurrentWallpaperPrefs({ showError: true });
  }

  return {
    events,
    primeWallpaperImage,
    loadCustomWallpapers,
    refreshCustomWallpapers,
    applyResolvedNewtabWallpaper,
    loadStoredWallpaperState,
    bootstrapInitialWallpaper,
    persistWallpaperEnabled,
    persistWallpaperModeConsistency,
    persistNewtabWallpaper
  };
}

type WallpaperSelection = ReturnType<typeof createWallpaperSelection>;

export { createWallpaperSelection };
export type { WallpaperSelection, WallpaperSelectionDeps };
