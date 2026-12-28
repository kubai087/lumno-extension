// The read later list among the site cards: its newest unread pages as
// cards, and what a card does. The worker owns the list; the side panel
// shows all of it.
import type { RecentSite } from '../../domain/recent-sites-store';
import type { OpenDisposition } from '../../domain/messages';
import { listReadLaterPages } from '../../domain/read-later';
import { readLaterPages } from '../../domain/settings/read-later';
import { recentMode } from '../../domain/settings/recent-sites';
import type { RecentMode } from '../../domain/settings/recent-sites';
import { requestBackground } from '../../platform/messaging';
import type { SettingsStore } from '../../platform/settings-store';

type Settings = Pick<SettingsStore, 'get'>;

function listReadLaterCards(settings: Settings): RecentSite[] {
  return listReadLaterPages(settings.get(readLaterPages), Date.now()).unread.map((page) => ({
    title: page.title,
    url: page.url,
    host: '',
    siteName: '',
    lastVisitTime: 0,
    visitCount: 0,
    pinnedAt: 0,
    savedForLater: true
  }));
}

function hasReadLaterCards(settings: Settings): boolean {
  return listReadLaterCards(settings).length > 0;
}

// What the cards show: with nothing left to read, the recent visits take the
// list's place until a page is saved again.
function getShownRecentMode(settings: Settings): RecentMode {
  const mode = settings.get(recentMode);
  return mode === 'readLater' && !hasReadLaterCards(settings) ? 'latest' : mode;
}

function openReadLaterCard(url: string, disposition: OpenDisposition): void {
  void requestBackground(chrome.runtime, { action: 'readLaterOpen', url, disposition });
}

function removeReadLaterCard(url: string): Promise<boolean> {
  return requestBackground(chrome.runtime, { action: 'readLaterRemove', urls: [url] })
    .then((reply) => reply !== null && reply.ok);
}

// The browser opens the side panel only from the click itself, so this sends
// the request at once.
function openReadLaterList(): void {
  void requestBackground(chrome.runtime, { action: 'openReadLaterList' });
}

export {
  getShownRecentMode,
  hasReadLaterCards,
  listReadLaterCards,
  openReadLaterCard,
  openReadLaterList,
  removeReadLaterCard
};
