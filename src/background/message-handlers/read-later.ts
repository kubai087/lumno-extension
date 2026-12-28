// The read later list's actions, from its side panel, the toolbar popup, the
// New Tab and the overlay on a web page.
import { openReadLaterPanel } from '../../platform/read-later-panel';
import type { HandlersFor } from '../message-router';
import { pageShortcutMenuController, readLaterController, readLaterService } from '../worker-controllers';
import { getErrorMessage } from './readers';
import { getPopupTargetTab } from './toolbar-popup';

type ReadLaterAction =
  | 'readLaterSavePage' | 'readLaterGetPageState' | 'readLaterRemovePage' | 'readLaterOpen' | 'readLaterOpenAll' | 'readLaterRemove' | 'readLaterRestore'
  | 'readLaterMarkUnread' | 'readLaterNext' | 'readLaterAddShortcut' | 'openReadLaterList';

// The window a list action works in: the one asked for, or the sender's.
function readWindowId(windowId: unknown, sender: chrome.runtime.MessageSender): number | undefined {
  if (typeof windowId === 'number') return windowId;
  return sender && sender.tab ? sender.tab.windowId : undefined;
}

function readUrls(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((url): url is string => typeof url === 'string') : [];
}

function answer(work: Promise<unknown>, sendResponse: (reply: { ok: boolean; reason?: string }) => void): true {
  work.then((ok) => sendResponse({ ok: ok !== false }), (error: unknown) => {
    sendResponse({ ok: false, reason: getErrorMessage(error, 'read-later-failed') });
  });
  return true;
}

const READ_LATER_MESSAGE_HANDLERS: HandlersFor<ReadLaterAction> = Object.freeze({
  readLaterSavePage(request, sender, sendResponse) {
    const save = (tab: chrome.tabs.Tab | null, showsErrors: boolean): void => {
      void readLaterController.saveTab(tab, showsErrors).then(sendResponse);
    };
    // The popup and the list tell a failure themselves; the overlay has
    // closed by then.
    if (typeof request.tabId === 'number') getPopupTargetTab(request.tabId, (tab) => save(tab, false));
    else save(sender && sender.tab ? sender.tab : null, true);
    return true;
  },
  readLaterGetPageState(request, sender, sendResponse) {
    readLaterService.findSaved(sender && sender.tab ? sender.tab : null)
      .then((url) => sendResponse({ saved: Boolean(url) }), () => sendResponse({ saved: false }));
    return true;
  },
  readLaterRemovePage(request, sender, sendResponse) {
    return answer(readLaterController.removeTab(sender && sender.tab ? sender.tab : null), sendResponse);
  },
  readLaterOpen(request, sender, sendResponse) {
    return answer(readLaterService.open(String(request.url || ''), {
      windowId: readWindowId(request.windowId, sender),
      background: request.disposition === 'backgroundTab',
      newTab: request.disposition === 'newTab'
    }), sendResponse);
  },
  readLaterOpenAll(request, sender, sendResponse) {
    readLaterService.openAll(readWindowId(request.windowId, sender)).then((openedCount) => {
      sendResponse({ ok: openedCount > 0, openedCount });
    }, (error: unknown) => {
      sendResponse({ ok: false, openedCount: 0, reason: getErrorMessage(error, 'read-later-failed') });
    });
    return true;
  },
  readLaterRemove(request, sender, sendResponse) {
    return answer(readLaterService.remove(readUrls(request.urls)), sendResponse);
  },
  readLaterRestore(request, sender, sendResponse) {
    return answer(readLaterService.restore(request.pages), sendResponse);
  },
  readLaterMarkUnread(request, sender, sendResponse) {
    return answer(readLaterService.markUnread(String(request.url || '')), sendResponse);
  },
  readLaterNext(request, sender, sendResponse) {
    readLaterService.finishAndOpenNext(String(request.url || ''), Number(request.tabId)).then((nextUrl) => {
      sendResponse({ ok: true, nextUrl });
    }, (error: unknown) => {
      sendResponse({ ok: false, reason: getErrorMessage(error, 'read-later-failed') });
    });
    return true;
  },
  readLaterAddShortcut(request, sender, sendResponse) {
    const failed = { status: 'failed' as const, message: '', error: true };
    if (!pageShortcutMenuController) {
      sendResponse(failed);
      return false;
    }
    pageShortcutMenuController.addPage({ url: String(request.url || ''), title: String(request.title || '') })
      .then(sendResponse, () => sendResponse(failed));
    return true;
  },
  // The browser opens the panel only while this message is being handled.
  openReadLaterList(request, sender, sendResponse) {
    return answer(openReadLaterPanel(chrome, readWindowId(undefined, sender)), sendResponse);
  }
});

export { READ_LATER_MESSAGE_HANDLERS };
export type { ReadLaterAction };
