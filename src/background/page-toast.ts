// What the worker says to the person in a page: its copy in the language
// picked in Lumno, and Lumno's top toast.
import type { PageShortcutToastCommand } from '../domain/injected-commands';
import type { LocaleMessage } from '../domain/messages';
import { themeMode } from '../domain/settings/appearance';
import { language, normalizeLocale } from '../domain/settings/locale';
import { createInjectedAppRun } from '../platform/injection';
import type { SettingsStore } from '../platform/settings-store';

type WorkerMessages = Record<string, LocaleMessage>;

interface PageToast {
  message: string;
  error?: boolean;
  duration?: number;
}

interface PageToastOptions {
  chromeApi: typeof chrome;
  // The worker's settings: the language and the theme the toast follows.
  settingsStore: SettingsStore;
  loadLocaleMessages: (locale: string) => Promise<WorkerMessages>;
}

interface PageToasts {
  // The copy in the person's language; none when it cannot be read.
  getMessages(): Promise<WorkerMessages>;
  // Resolves to whether the toast showed: a page that does not take scripts
  // (a store page, a PDF viewer) shows none.
  show(tabId: unknown, toast: PageToast | null | undefined): Promise<boolean>;
}

function translate(
  messages: WorkerMessages,
  key: string,
  fallback: string,
  params?: Record<string, string | number>
): string {
  const entry = Object.prototype.hasOwnProperty.call(messages, key) ? messages[key] : null;
  let text = entry && entry.message ? String(entry.message) : fallback;
  Object.entries(params || {}).forEach(([token, value]) => {
    text = text.split(`{${token}}`).join(String(value));
  });
  return text;
}

function createPageToasts(options: PageToastOptions): PageToasts {
  const { chromeApi, settingsStore, loadLocaleMessages } = options;

  async function getMessages(): Promise<WorkerMessages> {
    await settingsStore.ready;
    const mode = settingsStore.get(language);
    const uiLanguage = chromeApi.i18n && typeof chromeApi.i18n.getUILanguage === 'function'
      ? chromeApi.i18n.getUILanguage()
      : 'en';
    try {
      return (await loadLocaleMessages(normalizeLocale(!mode || mode === 'system' ? uiLanguage : mode))) || {};
    } catch (_error) {
      return {};
    }
  }

  async function show(tabId: unknown, toast: PageToast | null | undefined): Promise<boolean> {
    if (!chromeApi.scripting || typeof tabId !== 'number' || !toast || !toast.message) return false;
    await settingsStore.ready;
    try {
      const command: PageShortcutToastCommand = {
        type: 'show',
        message: toast.message,
        error: toast.error === true,
        duration: toast.duration,
        themeMode: settingsStore.get(themeMode)
      };
      const results = await chromeApi.scripting.executeScript(
        createInjectedAppRun(chromeApi.runtime, { tabId }, ['page-shortcut-toast'], command)
      );
      return Boolean(Array.isArray(results) && results[0] && results[0].result === true);
    } catch (_error) {
      return false;
    }
  }

  return { getMessages, show };
}

export { createPageToasts, translate };
export type { PageToast, PageToasts, WorkerMessages };
