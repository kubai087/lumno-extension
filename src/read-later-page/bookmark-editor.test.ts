import { afterEach, describe, expect, it, vi } from 'vitest';
import { BookmarkEditor, listBookmarkFolders } from './bookmark-editor';
import type { BookmarkEditorPorts, BookmarkNode } from './bookmark-editor';

const PAGE = { url: 'https://a.example/', title: 'A' };
const TREE: BookmarkNode[] = [{ id: '0', children: [
  { id: '1', title: 'Bar', children: [
    { id: '10', title: 'Work', children: [{ id: '11', title: '', children: [] }, { id: '12', title: 'Link', url: 'https://b.example/' }] },
    { id: '13', title: '', type: 'separator' }
  ] },
  { id: '2', title: 'Other', children: [] },
  { id: '90', title: 'Managed', folderType: 'managed', children: [{ id: '91', title: 'Inside', children: [] }] }
] }];

function createEditor(found: BookmarkNode[] = [], overrides: Partial<BookmarkEditorPorts> = {}) {
  const calls: unknown[][] = [];
  const log = (name: string) => (...args: unknown[]): Promise<void> => {
    calls.push([name, ...args]);
    return Promise.resolve();
  };
  const showToast = vi.fn();
  const editor = new BookmarkEditor({
    find: () => Promise.resolve(found),
    getTree: () => Promise.resolve(TREE),
    create: log('create'),
    rename: log('rename'),
    move: log('move'),
    remove: log('remove'),
    getLastFolderId: () => '',
    setLastFolderId: log('last'),
    showToast,
    ...overrides
  }, (_key, fallback) => fallback);
  return { editor, calls, showToast, draft: () => editor.store.getSnapshot().draft };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the folders a bookmark can go in', () => {
  it('lists them in the browser’s order, without links, separators and managed folders', () => {
    expect(listBookmarkFolders(TREE, 'Untitled').map(({ id, title, depth }) => [id, title, depth]))
      .toEqual([['1', 'Bar', 0], ['10', 'Work', 1], ['11', 'Untitled', 2], ['2', 'Other', 0]]);
  });

  it('tells apart an account folder and a device one of the same name', () => {
    const roots = [{ id: '1', title: 'Bar', syncing: true }, { id: '5', title: 'Bar', syncing: false }, { id: '2', title: 'Other', syncing: false }];
    expect(listBookmarkFolders([{ id: '0', children: roots }], '').map((folder) => folder.localOnly)).toEqual([false, true, false]);
  });
});

describe('Bookmark editor', () => {
  it('saves a new bookmark under the typed name and remembers its folder', async () => {
    const { editor, calls, showToast, draft } = createEditor();
    await editor.open(PAGE);
    expect(draft()).toMatchObject({ title: 'A', folderId: '2', existing: null });
    editor.setTitle('  Kept  ');
    editor.setFolder('10');
    await editor.save();
    expect(calls).toEqual([['create', { parentId: '10', title: 'Kept', url: PAGE.url }], ['last', '10']]);
    expect(showToast).toHaveBeenCalledWith('Added to bookmarks');
    expect(draft()).toBeNull();
  });

  it('starts from the folder chosen last, unless it is gone', async () => {
    const kept = createEditor([], { getLastFolderId: () => '11' });
    await kept.editor.open(PAGE);
    expect(kept.draft()?.folderId).toBe('11');
    const gone = createEditor([], { getLastFolderId: () => 'deleted' });
    await gone.editor.open(PAGE);
    expect(gone.draft()?.folderId).toBe('2');
  });

  it('changes the bookmark the page already has instead of adding another', async () => {
    const { editor, calls, draft } = createEditor([{ id: '50', parentId: '10', title: 'Old', url: PAGE.url }]);
    await editor.open(PAGE);
    expect(draft()).toMatchObject({ title: 'Old', folderId: '10', existing: { id: '50' } });
    editor.setFolder('2');
    await editor.save();
    expect(calls).toEqual([['move', '50', '2'], ['last', '2']]);
  });

  it('removes the bookmark', async () => {
    const { editor, calls, showToast } = createEditor([{ id: '50', parentId: '10', title: 'Old', url: PAGE.url }]);
    await editor.open(PAGE);
    await editor.remove();
    expect(calls).toEqual([['remove', '50']]);
    expect(showToast).toHaveBeenCalledWith('Removed from bookmarks');
  });

  it('stays open with what was typed when saving fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { editor, showToast, draft } = createEditor([], { create: () => Promise.reject(new Error('no parent')) });
    await editor.open(PAGE);
    editor.setTitle('Typed');
    await editor.save();
    expect(draft()).toMatchObject({ title: 'Typed', busy: false, error: 'Action failed. Try again.' });
    expect(showToast).not.toHaveBeenCalled();
  });

  it('does not open after it was closed while the bookmarks were read', async () => {
    const { editor, draft } = createEditor();
    const opening = editor.open(PAGE);
    editor.close();
    await opening;
    expect(draft()).toBeNull();
  });
});
