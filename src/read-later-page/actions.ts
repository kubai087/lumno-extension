// What the read later list's controls do. The worker owns the list, so each
// action asks it; the view follows the stored list.
import type { BackgroundAction, BackgroundReply, BackgroundRequest } from '../domain/messages';
import { formatHistoryHint } from '../domain/history-keys';
import type { HistoryDirection } from '../domain/history-keys';
import type { ReadLaterPage, ReadLaterPages } from '../domain/read-later';
import { createStore } from '../shared/state/store';
import type { Store } from '../shared/state/store';
import type { FormatMessage } from './model';

interface ReadLaterPorts {
  sendMessage<A extends BackgroundAction>(payload: BackgroundRequest<A>): Promise<BackgroundReply<A> | null>;
  getPages(): ReadLaterPages;
  getWindowId(): number | undefined;
  showToast(message: string, options?: { error?: boolean; hint?: string }): void;
  // The undo and redo keys as this platform writes them.
  historyKeys: Readonly<Record<HistoryDirection, string>>;
}

interface ReadLaterActionsState {
  // Removed pages whose rows are still on their way out.
  leaving: readonly ReadLaterPage[];
}

// As long as a leaving row's animations in read-later.css.
const LEAVE_MS = 710;

class ReadLaterActions {
  readonly store: Store<ReadLaterActionsState> = createStore<ReadLaterActionsState>({ leaving: [] });
  private readonly ports: ReadLaterPorts;
  private readonly t: FormatMessage;
  // The removals that can be undone, and the undone ones, the last at the end.
  private readonly removed: ReadLaterPage[] = [];
  private readonly restored: ReadLaterPage[] = [];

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

  // At the list's own section in Lumno's settings.
  async openSettings(): Promise<void> {
    this.expect(await this.ports.sendMessage({ action: 'openOptionsPage', hash: 'appearance:read-later' }));
  }

  async finish(url: string): Promise<void> {
    const page = this.find(url);
    if (!page || !await this.remove(page)) return;
    this.removed.push(page);
    this.restored.length = 0;
    this.showChange(this.t('read_later_removed_undo', 'Page removed'), 'undo');
  }

  // Steps through the removals; null when there is none to step to.
  step(direction: HistoryDirection): Promise<void> | null {
    const page = (direction === 'undo' ? this.removed : this.restored).pop();
    if (!page) return null;
    return direction === 'undo' ? this.undo(page) : this.redo(page);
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
    const page = this.find(url);
    const reply = page ? await this.ports.sendMessage({ action: 'readLaterAddShortcut', url, title: page.title }) : null;
    if (reply && (reply.status === 'added' || reply.status === 'exists')) this.ports.showToast(reply.message);
    else this.fail(reply ? reply.message : '');
  }

  private async undo(page: ReadLaterPage): Promise<void> {
    this.endLeave(page.url);
    if (!this.expect(await this.ports.sendMessage({ action: 'readLaterRestore', pages: [page] }))) {
      this.removed.push(page);
      return;
    }
    this.restored.push(page);
    this.showChange(this.t('read_later_remove_undone', 'Page restored'), 'redo');
  }

  private async redo(page: ReadLaterPage): Promise<void> {
    if (!await this.remove(page)) {
      this.restored.push(page);
      return;
    }
    this.removed.push(page);
    this.showChange(this.t('read_later_remove_redone', 'Page removed'), 'undo');
  }

  // The page is removed at once; only its row stays to be seen leaving.
  private async remove(page: ReadLaterPage): Promise<boolean> {
    this.leave(page);
    const removed = this.expect(await this.ports.sendMessage({ action: 'readLaterRemove', urls: [page.url] }));
    if (!removed) this.endLeave(page.url);
    return removed;
  }

  private find(url: string): ReadLaterPage | null {
    const pages = this.ports.getPages();
    return Object.hasOwn(pages, url) ? pages[url] : null;
  }

  private leave(page: ReadLaterPage): void {
    this.endLeave(page.url);
    this.store.setState({ leaving: [...this.store.getSnapshot().leaving, page] });
    setTimeout(() => this.endLeave(page.url), LEAVE_MS);
  }

  private endLeave(url: string): void {
    const { leaving } = this.store.getSnapshot();
    if (leaving.some((page) => page.url === url)) this.store.setState({ leaving: leaving.filter((page) => page.url !== url) });
  }

  // Says what changed, and which keys take that back.
  private showChange(message: string, direction: HistoryDirection): void {
    this.ports.showToast(message, { hint: formatHistoryHint(direction, this.ports.historyKeys, this.t) });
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

export { LEAVE_MS, ReadLaterActions };
export type { ReadLaterPorts };
