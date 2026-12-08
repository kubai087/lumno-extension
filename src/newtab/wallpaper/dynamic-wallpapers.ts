import { createMountainLandscape } from './dynamic-landscapes';
import { createTreeLandscape } from './leaf-shadow-landscape';
import { createSolarGradient, SOLAR_WALLPAPER_ID } from './solar-gradients';
import type { DynamicWallpaperMotion } from './dynamic-wallpaper-motion';
export { getLocalSolarMinute as getLocalWallpaperMinute, MINUTES_PER_DAY } from './solar-gradients';

interface DynamicWallpaperFrame {
  background: string;
  sampleUrl: string;
  waitForDecode?: boolean;
  motion?: DynamicWallpaperMotion;
}

interface DynamicWallpaper {
  id: string;
  nameKey: string;
  fallbackName: string;
  thumbnailMinute: number;
  frame(minute: number, width: number, height: number): DynamicWallpaperFrame;
}

const DYNAMIC_WALLPAPERS: readonly DynamicWallpaper[] = [
  {
    id: SOLAR_WALLPAPER_ID,
    nameKey: 'newtab_wallpaper_name_solar_gradients',
    fallbackName: 'Solar Gradients',
    thumbnailMinute: 1071,
    frame(minute, width, height) {
      const sky = createSolarGradient(minute);
      return { background: sky.background, sampleUrl: sky.getSampleUrl(width, height) };
    }
  },
  {
    id: 'distant-mountains',
    nameKey: 'newtab_wallpaper_name_distant_mountains',
    fallbackName: 'Distant Mountains',
    thumbnailMinute: 395,
    frame: createMountainLandscape
  },
  {
    id: 'leaf-shadows',
    nameKey: 'newtab_wallpaper_name_leaf_shadows',
    fallbackName: 'Leaf Shadows',
    thumbnailMinute: 988,
    frame: createTreeLandscape
  }
];

function getDynamicWallpaper(id: unknown): DynamicWallpaper | null {
  return DYNAMIC_WALLPAPERS.find((wallpaper) => wallpaper.id === id) || null;
}

const RETIRED_WALLPAPER_IDS = new Set(['tidal-shore', 'window-light', 'sandbar', 'shallow-pool']);

function isRetiredDynamicWallpaper(id: string): boolean {
  return RETIRED_WALLPAPER_IDS.has(id);
}

export { DYNAMIC_WALLPAPERS, getDynamicWallpaper, isRetiredDynamicWallpaper };
export type { DynamicWallpaper, DynamicWallpaperFrame };
