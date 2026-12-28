// The theme of a small extension page (the toolbar popup, the read later
// list): it follows the theme setting and, under the system setting, the
// system's preference.
import * as AppearanceSettings from '../domain/settings/appearance';
import * as PageCacheSettings from '../domain/settings/page-cache';
import type { SettingsStore } from '../platform/settings-store';

// Applies the theme setting now and whenever it or the system's preference
// changes. The next page paints the same theme before extension storage
// answers, from a page cached copy.
function followTheme(settingsStore: SettingsStore, doc: Document, win: Window): void {
  const darkQuery = win.matchMedia('(prefers-color-scheme: dark)');
  function apply(): void {
    const mode = settingsStore.get(AppearanceSettings.themeMode);
    const resolved = mode === 'system' ? (darkQuery.matches ? 'dark' : 'light') : mode;
    doc.body.setAttribute('data-theme', resolved);
    doc.documentElement.style.colorScheme = resolved;
    void settingsStore.set(PageCacheSettings.optionsThemePreload, mode);
  }
  apply();
  settingsStore.subscribe(AppearanceSettings.themeMode, apply);
  darkQuery.addEventListener('change', () => {
    if (settingsStore.get(AppearanceSettings.themeMode) === 'system') apply();
  });
}

export { followTheme };
