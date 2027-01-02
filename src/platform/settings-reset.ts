// Puts the settings back to their defaults by clearing what is stored for
// them; each surface then reads its defaults as it does for a new install.
// The person's own content (shortcuts, site searches, wallpapers) stays.
import { RESETTABLE_SETTINGS, keysOf } from '../domain/settings/registry';
import type { ProviderStorageRuntime, StorageChromeApi } from './settings-storage';
import { callStorage } from './storage-call';

interface SettingsResetOptions {
  chromeApi: StorageChromeApi;
  provider: Pick<ProviderStorageRuntime, 'area' | 'ready' | 'isModeKnown'>;
}

const PREFERENCE_KEYS = keysOf(RESETTABLE_SETTINGS.filter((setting) => setting.area === 'preferences'));
const RESET_KEYS = keysOf(RESETTABLE_SETTINGS);

async function resetSettings({ chromeApi, provider }: SettingsResetOptions): Promise<void> {
  await provider.ready;
  if (!provider.isModeKnown()) throw new Error('settings-area-unknown');
  // Browser sync goes first: it is the one that may refuse, and then nothing
  // has changed yet.
  await provider.area.remove([...PREFERENCE_KEYS]);
  const localArea = chromeApi.storage && chromeApi.storage.local;
  if (!localArea || !localArea.remove) return;
  const remove = localArea.remove.bind(localArea);
  // Preferences an older version left in the local area are copied into
  // browser sync wherever it has none, so they are cleared as well.
  await callStorage(chromeApi, (done) => remove([...RESET_KEYS], done));
}

export { resetSettings };
export type { SettingsResetOptions };
