// The list's one React root: it reads the stored pages, the tab in front and
// the actions' state, and builds its model from them on every render.
import { useCallback, useEffect, useState } from 'react';
import { getHistoryShortcut } from '../../domain/history-keys';
import { motionEffectsEnabled } from '../../domain/settings/appearance';
import { localeToHtmlLang } from '../../domain/settings/locale';
import { readLaterPages, readLaterTabs } from '../../domain/settings/read-later';
import type { SettingsStore } from '../../platform/settings-store';
import { isEditableElement } from '../../shared/dom-guards';
import type { SurfaceLocale } from '../../shared/i18n/surface-locale';
import { useSetting } from '../../shared/react/use-setting';
import { useStore } from '../../shared/react/use-store';
import type { Store } from '../../shared/state/store';
import type { ReadLaterActions } from '../actions';
import type { BookmarkEditor } from '../bookmark-editor';
import type { ActiveTabState } from '../active-tab';
import { buildModel } from '../model';
import { ReadLaterView } from '../react/read-later-view';
import type { ReadLaterHandlers, RowExitEffect } from '../react/read-later-view';

interface ReadLaterAppProps {
  settingsStore: SettingsStore;
  locale: SurfaceLocale;
  activeTab: Store<ActiveTabState>;
  actions: ReadLaterActions;
  bookmarks: BookmarkEditor;
  exit: RowExitEffect;
  getIconUrl(url: string): string;
}

const CLOCK_MS = 60_000;

// The panel may stay open for days: the groups follow the clock.
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

// The undo and redo keys step through the removals, except while typing.
function useHistoryKeys(enabled: boolean, step: ReadLaterActions['step']): void {
  useEffect(() => {
    if (!enabled) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || isEditableElement(event.target)) return;
      const direction = getHistoryShortcut(event);
      if (direction && step(direction)) event.preventDefault();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [enabled, step]);
}

function ReadLaterApp({ settingsStore, locale, activeTab, actions, bookmarks, exit, getIconUrl }: ReadLaterAppProps) {
  const pages = useSetting(settingsStore, readLaterPages);
  const tabs = useSetting(settingsStore, readLaterTabs);
  const motion = useSetting(settingsStore, motionEffectsEnabled);
  const { tab } = useStore(activeTab);
  const { leaving } = useStore(actions.store);
  const { draft } = useStore(bookmarks.store);
  const { messages, locale: localeName } = useStore(locale.store);
  const now = useNow();
  const t = locale.formatMessage;
  const used = settingsStore.getStored(readLaterPages) !== undefined;
  const model = buildModel({ pages, used, tabs, activeTab: tab, leaving, now, lang: localeToHtmlLang(localeName) }, t);

  useEffect(() => {
    document.title = `${model.title} - Lumno`;
  }, [model.title, messages, localeName]);

  const step = useCallback<ReadLaterActions['step']>((direction) => actions.step(direction), [actions]);
  useHistoryKeys(!draft, step);

  const handlers: ReadLaterHandlers = {
    onOpen: (url, inBackground) => void actions.open(url, inBackground),
    onOpenAll: () => void actions.openAll(),
    onFinish: (url) => void actions.finish(url),
    onMarkUnread: (url) => void actions.markUnread(url),
    onSaveTab: (tabId) => void actions.saveTab(tabId),
    onAddBookmark: (url) => void bookmarks.open({ url, title: Object.hasOwn(pages, url) ? pages[url].title : url }),
    onAddShortcut: (url) => void actions.addShortcut(url),
    onOpenSettings: () => void actions.openSettings(),
    bookmark: {
      onTitleChange: (title) => bookmarks.setTitle(title),
      onFolderChange: (folderId) => bookmarks.setFolder(folderId),
      onSave: () => void bookmarks.save(),
      onRemove: () => void bookmarks.remove(),
      onClose: () => bookmarks.close()
    }
  };
  return (
    <ReadLaterView
      bookmark={draft}
      exit={motion ? exit : null}
      getIconUrl={getIconUrl}
      handlers={handlers}
      model={model}
      settings={settingsStore}
      t={t}
    />
  );
}

export { ReadLaterApp };
export type { ReadLaterAppProps };
