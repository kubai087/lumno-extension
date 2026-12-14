import { MINUTES_PER_DAY, SOLAR_WALLPAPER_ID } from './solar-gradients';
import type { DynamicWallpaperMotion } from './dynamic-wallpaper-motion';
import type { TidelineConditions } from './tideline-scene';
export { getLocalSolarMinute as getLocalWallpaperMinute, MINUTES_PER_DAY } from './solar-gradients';

interface DynamicWallpaperFrame {
  background: string;
  sampleUrl: string;
  waitForDecode?: boolean;
  motion?: DynamicWallpaperMotion;
  tideline?: TidelineConditions;
}

const DISTANT_MOUNTAINS_ID = 'distant-mountains';
const LEAF_SHADOWS_ID = 'leaf-shadows';
const TIDELINE_ID = 'tideline';
const DYNAMIC_WALLPAPER_IDS = [SOLAR_WALLPAPER_ID, DISTANT_MOUNTAINS_ID, LEAF_SHADOWS_ID, TIDELINE_ID] as const;
type DynamicWallpaperId = typeof DYNAMIC_WALLPAPER_IDS[number];

interface DynamicWallpaper {
  id: DynamicWallpaperId;
  nameKey: string;
  fallbackName: string;
}

const DYNAMIC_WALLPAPERS: readonly DynamicWallpaper[] = [
  {
    id: SOLAR_WALLPAPER_ID,
    nameKey: 'newtab_wallpaper_name_solar_gradients',
    fallbackName: 'Solar Gradients'
  },
  {
    id: DISTANT_MOUNTAINS_ID,
    nameKey: 'newtab_wallpaper_name_distant_mountains',
    fallbackName: 'Distant Mountains'
  },
  {
    id: LEAF_SHADOWS_ID,
    nameKey: 'newtab_wallpaper_name_leaf_shadows',
    fallbackName: 'Leaf Shadows'
  },
  {
    id: TIDELINE_ID,
    nameKey: 'newtab_wallpaper_name_tideline',
    fallbackName: 'Tideline'
  }
];

function getDynamicWallpaper(id: unknown): DynamicWallpaper | null {
  return DYNAMIC_WALLPAPERS.find((wallpaper) => wallpaper.id === id) || null;
}

function isDynamicWallpaperId(id: string): id is DynamicWallpaperId {
  return DYNAMIC_WALLPAPER_IDS.some((known) => known === id);
}

const RETIRED_WALLPAPER_IDS = new Set(['tidal-shore', 'window-light', 'sandbar', 'shallow-pool']);

function isRetiredDynamicWallpaper(id: string): boolean {
  return RETIRED_WALLPAPER_IDS.has(id);
}

// A minute of the day, or null for anything that is not one.
function normalizeDynamicWallpaperMinute(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(MINUTES_PER_DAY - 1, Math.round(value)));
}

// The stored time the dynamic wallpapers hold, or null to follow the clock.
function readDynamicWallpaperTime(value: unknown): number | null {
  return typeof value === 'object' && value !== null && 'minute' in value
    ? normalizeDynamicWallpaperMinute(value.minute)
    : null;
}

export {
  DYNAMIC_WALLPAPERS,
  getDynamicWallpaper,
  isDynamicWallpaperId,
  isRetiredDynamicWallpaper,
  normalizeDynamicWallpaperMinute,
  readDynamicWallpaperTime
};
export type { DynamicWallpaper, DynamicWallpaperFrame, DynamicWallpaperId };
