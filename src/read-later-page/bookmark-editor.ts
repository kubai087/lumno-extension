// Keeps a page as a bookmark: its name and folder, chosen in the list's own
// dialog, since no browser lets an extension open the browser's. A page that
// is already bookmarked opens with that bookmark, to change or remove.
import { createStore } from '../shared/state/store';
import type { Store } from '../shared/state/store';
import type { FormatMessage } from './model';

// A node of chrome.bookmarks; Firefox names its separators by type.
interface BookmarkNode {
  id: string;
  parentId?: string;
  title?: string;
  url?: string;
  type?: string;
  folderType?: string;
  syncing?: boolean;
  unmodifiable?: string;
  children?: BookmarkNode[];
}

interface BookmarkFolder {
  id: string;
  title: string;
  // Levels below the browser's own folders.
  depth: number;
  // One of two browser folders with the same name, the one kept on this
  // device only.
  localOnly: boolean;
}

interface BookmarkEditorPorts {
  find(url: string): Promise<readonly BookmarkNode[]>;
  getTree(): Promise<readonly BookmarkNode[]>;
  create(bookmark: { parentId: string; title: string; url: string }): Promise<unknown>;
  rename(id: string, title: string): Promise<unknown>;
  move(id: string, parentId: string): Promise<unknown>;
  remove(id: string): Promise<unknown>;
  // The folder chosen last time, on this device.
  getLastFolderId(): string;
  setLastFolderId(id: string): Promise<unknown>;
  showToast(message: string, options?: { error?: boolean }): void;
}

interface BookmarkDraft {
  url: string;
  title: string;
  folderId: string;
  folders: readonly BookmarkFolder[];
  // The bookmark the page already has, or null for a new one.
  existing: { id: string; title: string; folderId: string } | null;
  // The change being made, '' when none is.
  busy: '' | 'save' | 'remove';
  // Why the last try failed.
  error: string;
}

interface BookmarkEditorState {
  draft: BookmarkDraft | null;
}

// Chrome and Firefox name their "Other bookmarks" folder differently.
const OTHER_FOLDER_IDS: readonly string[] = ['2', 'unfiled_____'];

function isFolder(node: BookmarkNode): boolean {
  return !node.url && node.type !== 'separator';
}

function getErrorName(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Every folder a bookmark can go in, in the browser's order; folders an
// administrator manages take none.
function listBookmarkFolders(tree: readonly BookmarkNode[], untitled: string): BookmarkFolder[] {
  const roots = tree.flatMap((node) => node.children || []).filter(isFolder);
  const isRepeated = (root: BookmarkNode): boolean => roots.some((other) => other !== root && other.title === root.title);
  const list = (node: BookmarkNode, depth: number): BookmarkFolder[] => (node.unmodifiable || node.folderType === 'managed' ? [] : [
    {
      id: node.id,
      title: node.title || untitled,
      depth,
      localOnly: depth === 0 && node.syncing === false && isRepeated(node)
    },
    ...(node.children || []).filter(isFolder).flatMap((child) => list(child, depth + 1))
  ]);
  return roots.flatMap((root) => list(root, 0));
}

class BookmarkEditor {
  readonly store: Store<BookmarkEditorState> = createStore<BookmarkEditorState>({ draft: null });
  private readonly ports: BookmarkEditorPorts;
  private readonly t: FormatMessage;
  private opening = 0;

  constructor(ports: BookmarkEditorPorts, t: FormatMessage) {
    this.ports = ports;
    this.t = t;
  }

  async open(page: { url: string; title: string }): Promise<void> {
    const opening = ++this.opening;
    try {
      const [found, tree] = await Promise.all([this.ports.find(page.url), this.ports.getTree()]);
      if (opening !== this.opening) return;
      const folders = listBookmarkFolders(tree, this.t('bookmarks_untitled_folder', 'Untitled folder'));
      // One in a managed folder cannot change, so the page gets its own.
      const bookmark = found.find((node) => folders.some((folder) => folder.id === node.parentId));
      const existing = bookmark
        ? { id: bookmark.id, title: bookmark.title || '', folderId: bookmark.parentId || '' }
        : null;
      this.store.setState({
        draft: {
          url: page.url,
          title: existing ? existing.title : page.title,
          folderId: existing ? existing.folderId : this.pickFolder(folders),
          folders,
          existing,
          busy: '',
          error: ''
        }
      });
    } catch (error) {
      console.warn('[Lumno] Could not read the bookmarks.', getErrorName(error));
      this.ports.showToast(this.failure(), { error: true });
    }
  }

  close(): void {
    this.opening += 1;
    this.store.setState({ draft: null });
  }

  setTitle(title: string): void {
    this.change({ title });
  }

  setFolder(folderId: string): void {
    this.change({ folderId });
  }

  save(): Promise<void> {
    return this.finish('save', async ({ existing, url, title, folderId }) => {
      const name = title.trim() || url;
      if (!existing) {
        await this.ports.create({ parentId: folderId, title: name, url });
      } else {
        if (name !== existing.title) await this.ports.rename(existing.id, name);
        if (folderId !== existing.folderId) await this.ports.move(existing.id, folderId);
      }
      // The bookmark is kept whether or not the choice is remembered.
      await this.ports.setLastFolderId(folderId).catch(() => {});
      return existing
        ? this.t('bookmarks_updated', 'Bookmark updated')
        : this.t('read_later_bookmarked', 'Added to bookmarks');
    });
  }

  remove(): Promise<void> {
    return this.finish('remove', async ({ existing }) => {
      if (existing) await this.ports.remove(existing.id);
      return this.t('read_later_bookmark_removed', 'Removed from bookmarks');
    });
  }

  private pickFolder(folders: readonly BookmarkFolder[]): string {
    const last = this.ports.getLastFolderId();
    const folder = folders.find((each) => each.id === last) ||
      folders.find((each) => OTHER_FOLDER_IDS.includes(each.id)) || folders[0];
    return folder ? folder.id : '';
  }

  private change(changes: Partial<BookmarkDraft>): void {
    const { draft } = this.store.getSnapshot();
    if (draft) this.store.setState({ draft: { ...draft, ...changes } });
  }

  // Runs the change and closes; a failure stays in the dialog, with what was
  // typed.
  private async finish(change: 'save' | 'remove', run: (draft: BookmarkDraft) => Promise<string>): Promise<void> {
    const { draft } = this.store.getSnapshot();
    if (!draft || draft.busy) return;
    this.change({ busy: change, error: '' });
    try {
      const message = await run(draft);
      this.close();
      this.ports.showToast(message);
    } catch (error) {
      console.warn('[Lumno] Could not change the bookmark.', getErrorName(error));
      this.change({ busy: '', error: this.failure() });
    }
  }

  private failure(): string {
    return this.t('toast_error', 'Action failed. Try again.');
  }
}

export { BookmarkEditor, listBookmarkFolders };
export type { BookmarkDraft, BookmarkEditorPorts, BookmarkFolder, BookmarkNode };
