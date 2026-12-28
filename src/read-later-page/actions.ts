// What the read later list's controls do. The worker owns the list, so each
// action asks it; the view follows the stored list.
import type { BackgroundAction, BackgroundReply, BackgroundRequest } from '../domain/messages';
import { listReadLaterPages } from '../domain/read-later';
import type { ReadLaterPage, ReadLaterPages } from '../domain/read-later';
import { createStore } from '../shared/state/store';
import type { Store } from '../shared/state/store';
import type { FormatMessage } from './model';

interface ReadLaterPorts {
  sendMessage<A extends BackgroundAction>(payload: BackgroundRequest<A>): Promise<BackgroundReply<A> | null>;
  getPages(): ReadLaterPages;
  getWindowId(): number | undefined;
  showToast(message: string, options?: { error?: boolean }): void;
}

interface ReadLaterActionsState {
  removed: readonly ReadLaterPage[];
}

// How long removed pages can be put back.
const UNDO_MS = 8000;

class ReadLaterActions {
  readonly store: Store<ReadLaterActionsState> = createStore<ReadLaterActionsState>({ removed: [] });
  private readonly ports: ReadLaterPorts;
  private readonly t: FormatMessage;
  private undoTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(ports: ReadLaterPorts, t: FormatMessage) {
    this.ports = ports;
    this.t = t;
  }

  async open(url: string, inBackground: boolean): Promise<void> {
    this.expect(await this.ports.sendMessage({
      action: 'readLaterOpen',
      url,
      windowId: this.ports.getWindowId(),
      ...(inBackground ? { disposition: 'backgroundTab' } : {})
    }));
  }

  async openAll(): Promise<void> {
    this.expect(await this.ports.sendMessage({ action: 'readLaterOpenAll', windowId: this.ports.getWindowId() }));
  }

  async finish(urls: readonly string[]): Promise<void> {
    const removed = this.pick(urls);
    if (this.expect(await this.ports.sendMessage({ action: 'readLaterRemove', urls: [...urls] }))) this.offerUndo(removed);
  }

  clearOpened(): Promise<void> {
    return this.finish(listReadLaterPages(this.ports.getPages(), Date.now()).opened.map((page) => page.url));
  }

  async finishAndOpenNext(url: string, tabId: number): Promise<void> {
    const removed = this.pick([url]);
    if (this.expect(await this.ports.sendMessage({ action: 'readLaterNext', url, tabId }))) this.offerUndo(removed);
  }

  async undo(): Promise<void> {
    const { removed } = this.store.getSnapshot();
    this.offerUndo([]);
    this.expect(await this.ports.sendMessage({ action: 'readLaterRestore', pages: [...removed] }));
  }

  async markUnread(url: string): Promise<void> {
    this.expect(await this.ports.sendMessage({ action: 'readLaterMarkUnread', url }));
  }

  async saveTab(tabId: number): Promise<void> {
    const reply = await this.ports.sendMessage({ action: 'readLaterSavePage', tabId });
    // The page's own toast tells a success, and the list shows it.
    if (!reply || reply.status !== 'added') this.fail(reply ? reply.message : '');
  }

  // For pages worth keeping: the list only holds them until they are read.
  async addShortcut(url: string): Promise<void> {
    const [page] = this.pick([url]);
    const reply = page ? await this.ports.sendMessage({ action: 'readLaterAddShortcut', url, title: page.title }) : null;
    if (reply && (reply.status === 'added' || reply.status === 'exists')) this.ports.showToast(reply.message);
    else this.fail(reply ? reply.message : '');
  }

  private pick(urls: readonly string[]): ReadLaterPage[] {
    const pages = this.ports.getPages();
    return urls.flatMap((url) => (Object.hasOwn(pages, url) ? [pages[url]] : []));
  }

  private offerUndo(removed: readonly ReadLaterPage[]): void {
    clearTimeout(this.undoTimer);
    this.store.setState({ removed });
    if (removed.length) this.undoTimer = setTimeout(() => this.store.setState({ removed: [] }), UNDO_MS);
  }

  private expect(reply: { ok: boolean } | null): boolean {
    if (reply && reply.ok) return true;
    this.fail('');
    return false;
  }

  private fail(message: string): void {
    this.ports.showToast(message || this.t('toast_error', 'Action failed. Try again.'), { error: true });
  }
}

export { ReadLaterActions, UNDO_MS };
export type { ReadLaterPorts };
