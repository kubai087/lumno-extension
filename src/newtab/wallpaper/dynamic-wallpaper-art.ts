import { createMountainLandscape } from './dynamic-landscapes';
import { createTreeLandscape } from './leaf-shadow-landscape';
import { createSolarGradient, SOLAR_WALLPAPER_ID } from './solar-gradients';
import { createTidelineFrame } from './tideline-scene';
import { DYNAMIC_WALLPAPERS, MINUTES_PER_DAY } from './dynamic-wallpapers';
import type { DynamicWallpaper, DynamicWallpaperFrame, DynamicWallpaperId } from './dynamic-wallpapers';
import type { FormatMessage, Translate } from '../newtab-types';
import type { DynamicTimePreviewModel, WallpaperPanelState } from '../react/wallpaper-panel/panel-model';
import { createDynamicWallpaperClock } from './runtime/dynamic-wallpaper-clock';

const renderers: Readonly<Record<DynamicWallpaperId, (minute: number, width: number, height: number) => DynamicWallpaperFrame>> = {
  [SOLAR_WALLPAPER_ID](minute, width, height) {
    const sky = createSolarGradient(minute);
    return { background: sky.background, sampleUrl: sky.getSampleUrl(width, height) };
  },
  'distant-mountains': createMountainLandscape,
  'leaf-shadows': createTreeLandscape,
  tideline: createTidelineFrame
};

function renderDynamicWallpaper(id: DynamicWallpaperId, minute: number, width: number, height: number): DynamicWallpaperFrame {
  return renderers[id](minute, width, height);
}

const thumbnails = new Map<string, string>();
const thumbnailMinutes: Record<DynamicWallpaperId, number> = {
  [SOLAR_WALLPAPER_ID]: 1071,
  'distant-mountains': 395,
  'leaf-shadows': 988,
  tideline: 741
};

function buildDynamicWallpaperPanel(options: {
  label: string;
  selectedId: string;
  time: DynamicTimePreviewModel['time'];
  getWallpaperName(wallpaper: DynamicWallpaper): string;
  getSelectLabel(name: string): string;
  formatMessage: FormatMessage;
  t: Translate;
}): NonNullable<WallpaperPanelState['wallpaper']['dynamic']> {
  const { label, selectedId, time, getWallpaperName, getSelectLabel, formatMessage, t } = options;
  return {
    label,
    tiles: DYNAMIC_WALLPAPERS.map((wallpaper) => {
      const { id } = wallpaper;
      const name = getWallpaperName(wallpaper);
      const thumbnailUrl = thumbnails.get(id) ?? renderDynamicWallpaper(id, thumbnailMinutes[id], 240, 135).sampleUrl;
      thumbnails.set(id, thumbnailUrl);
      return {
        id, name, label: getSelectLabel(name), selected: id === selectedId, thumbnailUrl,
        previewLabel: formatMessage('newtab_wallpaper_dynamic_preview_label', 'Preview {name}', { name })
      };
    }),
    preview: {
      time,
      panelLabel: t('newtab_wallpaper_solar_time_preview', 'Time preview'),
      localLabel: t('newtab_wallpaper_solar_local_time', 'Local time'),
      previewLabel: t('newtab_wallpaper_solar_preview_time', 'Preview time'),
      closeLabel: t('newtab_wallpaper_solar_close_preview', 'Close preview'),
      periods: [
        [300, t('newtab_wallpaper_period_night', 'Night')],
        [420, t('newtab_wallpaper_period_dawn', 'Dawn')],
        [690, t('newtab_wallpaper_period_morning', 'Morning')],
        [810, t('newtab_wallpaper_period_midday', 'Midday')],
        [1020, t('newtab_wallpaper_period_afternoon', 'Afternoon')],
        [1140, t('newtab_wallpaper_period_dusk', 'Dusk')],
        [MINUTES_PER_DAY, t('newtab_wallpaper_period_night', 'Night')]
      ]
    }
  };
}

function createClock(document: Document, window: Window) {
  return createDynamicWallpaperClock(document, window, renderDynamicWallpaper);
}

export { buildDynamicWallpaperPanel, createClock, renderDynamicWallpaper };
export { applyDynamicWallpaperMotion } from './dynamic-wallpaper-motion';
export { createTidelineController } from './tideline-motion';
