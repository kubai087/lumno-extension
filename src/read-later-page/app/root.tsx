// The list's one React root: it reads the stored pages, the tab in front and
// the actions' state, and builds its model from them on every render.
import { useEffect, useState } from 'react';
import { readLaterPages, readLaterTabs } from '../../domain/settings/read-later';
import type { SettingsStore } from '../../platform/settings-store';
import type { SurfaceLocale } from '../../shared/i18n/surface-locale';
import { useSetting } from '../../shared/react/use-setting';
import { useStore } from '../../shared/react/use-store';
import type { Store } from '../../shared/state/store';
import type { ReadLaterActions } from '../actions';
import type { BookmarkEditor } from '../bookmark-editor';
import type { ActiveTabState } from '../active-tab';
import { buildModel } from '../model';
import { ReadLaterView } from '../react/read-later-view';
import type { ReadLaterHandlers } from '../react/read-later-view';

interface ReadLaterAppProps {
  settingsStore: SettingsStore;
  locale: SurfaceLocale;
  activeTab: Store<ActiveTabState>;
  actions: ReadLaterActions;
  bookmarks: BookmarkEditor;
  tooltips: Pick<ReadLaterHandlers, 'onShowTooltip' | 'onHideTooltip'>;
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

function ReadLaterApp({ settingsStore, locale, activeTab, actions, bookmarks, tooltips, getIconUrl }: ReadLaterAppProps) {
  const pages = useSetting(settingsStore, readLaterPages);
  const tabs = useSetting(settingsStore, readLaterTabs);
  const { tab } = useStore(activeTab);
  const { removed } = useStore(actions.store);
  const { draft } = useStore(bookmarks.store);
  const { messages, locale: localeName } = useStore(locale.store);
  const now = useNow();
  const t = locale.formatMessage;
  const model = buildModel({ pages, tabs, activeTab: tab, removed, now }, t);

  useEffect(() => {
    document.title = `${model.title} - Lumno`;
  }, [model.title, messages, localeName]);

  const handlers: ReadLaterHandlers = {
    ...tooltips,
    onOpen: (url, inBackground) => void actions.open(url, inBackground),
    onOpenAll: () => void actions.openAll(),
    onFinish: (url) => void actions.finish([url]),
    onFinishAndNext: (url, tabId) => void actions.finishAndOpenNext(url, tabId),
    onMarkUnread: (url) => void actions.markUnread(url),
    onClearOpened: () => void actions.clearOpened(),
    onUndo: () => void actions.undo(),
    onSaveTab: (tabId) => void actions.saveTab(tabId),
    onAddBookmark: (url) => void bookmarks.open({ url, title: Object.hasOwn(pages, url) ? pages[url].title : url }),
    onAddShortcut: (url) => void actions.addShortcut(url),
    bookmark: {
      onTitleChange: (title) => bookmarks.setTitle(title),
      onFolderChange: (folderId) => bookmarks.setFolder(folderId),
      onSave: () => void bookmarks.save(),
      onRemove: () => void bookmarks.remove(),
      onClose: () => bookmarks.close()
    }
  };
  return <ReadLaterView bookmark={draft} getIconUrl={getIconUrl} handlers={handlers} model={model} t={t} />;
}

export { ReadLaterApp };
export type { ReadLaterAppProps };
