// Bookmark actions started from the page: editing a bookmark in the
// shortcut dialog, opening a folder as a tab group after confirmation, and
// the bookmark context menu's copy.
import type { BookmarkTabGroupReply } from '../../domain/messages';
import * as LumnoMessaging from '../../platform/messaging';
import type { FormatMessage, ShowToast, Translate } from '../newtab-types';
import type { ShortcutDialogOpenOptions } from '../react/shortcut-dialog';
import type { BookmarkContextTarget } from './bookmark-context-menu';
import type { SiteIcons } from '../shortcuts/site-icons';
import type { BookmarksRuntime } from './bookmarks-runtime';
import * as NEWTAB_BOOKMARKS_STORE from './bookmarks-store';
import { SHORTCUT_DIALOG_ITEM_BOOKMARK, SHORTCUT_DIALOG_ITEM_FOLDER } from '../menu-values';

// The bookmark an action is for, as far as the actions read it.
type BookmarkEditTarget = Pick<BookmarkContextTarget, 'bookmarkId' | 'isFolder' | 'title'> &
  Partial<Pick<BookmarkContextTarget, 'url' | 'sourceKind'>> & { element: HTMLElement | null };


interface BookmarkActionsDeps {
  t: Translate;
  bookmarksRuntime: BookmarksRuntime;
  openShortcutDialog(options: ShortcutDialogOpenOptions): unknown;
  formatMessage: FormatMessage;
  showToast: ShowToast;
  siteIcons: Pick<SiteIcons, 'getBookmarkIcon' | 'getBookmarkIconUrl'>;
}

function createBookmarkActions(deps: BookmarkActionsDeps) {
  const {
    t,
    bookmarksRuntime,
    openShortcutDialog,
    formatMessage,
    showToast,
    siteIcons
  } = deps;
  const { getBookmarkIcon, getBookmarkIconUrl } = siteIcons;


  function requestBookmarkFolderTabGroup(folderId: string, title: string): Promise<BookmarkTabGroupReply> {
    return new Promise((resolve) => {
      if (!chrome || !chrome.runtime || typeof chrome.runtime.sendMessage !== 'function') {
        resolve({ ok: false, reason: 'runtime-unavailable' });
        return;
      }
      LumnoMessaging.sendBackgroundMessage(chrome.runtime, {
        action: 'openBookmarkFolderInNewTabGroup',
        folderId,
        title
      }, (response) => {
        const error = chrome.runtime && chrome.runtime.lastError
          ? chrome.runtime.lastError.message || 'runtime-error'
          : '';
        resolve(error ? { ok: false, reason: error } : (response || { ok: false }));
      });
    });
  }

  function openBookmarkFolderTabGroupConfirmation(target: BookmarkEditTarget | null): void {
    if (!target || !target.isFolder || !target.bookmarkId) {
      return;
    }
    const node = bookmarksRuntime.getNode(target.bookmarkId);
    const count = NEWTAB_BOOKMARKS_STORE.collectFolderBookmarkUrls(node).length;
    if (count <= 0) {
      return;
    }
    const folderTitle = String((node && node.title) || target.title || '').trim() ||
      t('bookmarks_untitled_folder', 'Untitled folder');
    openShortcutDialog({
      sourceElement: target.element,
      confirmationTitle: formatMessage(
        'bookmarks_open_group_confirm_title',
        'Open {count} tabs?',
        { count }
      ),
      confirmationDescription: formatMessage(
        'bookmarks_open_group_confirm_description',
        'All bookmarks in “{folder}” and its subfolders will open in one tab group.',
        { folder: folderTitle }
      ),
      confirmLabel: t('bookmarks_open_group_confirm_button', 'Open'),
      async onConfirm() {
        const response = await requestBookmarkFolderTabGroup(
          String(target.bookmarkId),
          folderTitle
        );
        const openedCount = Math.max(0, Number(response && response.openedCount) || 0);
        const failedCount = Math.max(0, Number(response && response.failedCount) || 0);
        if (openedCount > 0 && failedCount > 0) {
          showToast(formatMessage(
            'bookmarks_open_group_partial_failed',
            'Opened {openedCount} tabs; {failedCount} could not be opened.',
            { openedCount, failedCount }
          ), true);
        } else if (!response || response.ok !== true) {
          showToast(t(
            'bookmarks_open_group_failed',
            'Could not open the bookmark folder'
          ), true);
        }
        return true;
      }
    });
  }

  function openBookmarkEditor(target: BookmarkEditTarget | null): void {
    if (!target || !target.bookmarkId) {
      return;
    }
    const node = bookmarksRuntime.getNode(target.bookmarkId);
    const isFolder = Boolean(target.isFolder);
    const url = isFolder ? '' : String((node && node.url) || target.url || '');
    const icon = isFolder ? null : getBookmarkIcon(target.bookmarkId, url);
    const imageUrl = isFolder ? '' : getBookmarkIconUrl(target.bookmarkId, url);
    openShortcutDialog({
      mode: 'edit',
      itemType: isFolder ? SHORTCUT_DIALOG_ITEM_FOLDER : SHORTCUT_DIALOG_ITEM_BOOKMARK,
      iconEditable: !isFolder,
      ...(isFolder ? {} : { automaticIcon: true, iconPreviewUrl: imageUrl }),
      shortcut: {
        id: String(target.bookmarkId),
        title: String((node && node.title) || target.title || ''),
        url,
        // Without a choice a bookmark shows the browser's icon.
        ...(isFolder ? {} : { iconSource: (icon && icon.iconSource) || 'cache' }),
        ...(icon && icon.iconSource === 'custom' ? { iconDataUrl: imageUrl } : {})
      },
      sourceElement: target.element
    });
  }

  return {
    openBookmarkFolderTabGroupConfirmation,
    openBookmarkEditor
  };
}

export { createBookmarkActions };
export type { BookmarkActionsDeps, BookmarkEditTarget };
