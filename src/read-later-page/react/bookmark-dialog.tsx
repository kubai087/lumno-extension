// The dialog that keeps a page as a bookmark: its name and its folder.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { queryHtmlElements } from '../../shared/dom-lookup';
import { isHtmlElement } from '../../shared/dom-guards';
import { BusyLabel } from '../../shared/react/busy-label';
import { SelectMenu } from '../../shared/react/select-menu';
import type { BookmarkDraft } from '../bookmark-editor';
import type { FormatMessage } from '../model';

export interface BookmarkDialogHandlers {
  onTitleChange(title: string): void;
  onFolderChange(folderId: string): void;
  onSave(): void;
  onRemove(): void;
  onClose(): void;
}

const TITLE_ID = 'x-lumno-read-later-bookmark-title';
const FOLDER_LABEL_ID = 'x-lumno-read-later-bookmark-folder-label';
const INPUT_CLASS = '_x_extension_shortcut_input_2024_unique_';
const FOLDER_MENU_Z_INDEX = 10060;
// Longer folder lists get a filter field.
const SEARCHABLE_FOLDER_COUNT = 10;
// How long the closing motion runs.
const CLOSE_MS = 220;

function FolderSelect({ draft, onChange, t }: { draft: BookmarkDraft; onChange(folderId: string): void; t: FormatMessage }) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  return (
    <div
      className="_x_extension_select_wrap_2024_unique_ _x_extension_custom_select_2024_unique_ x-lumno-read-later__select"
      ref={setHost}
    >
      {host ? (
        <SelectMenu
          config={{
            ariaLabelledBy: FOLDER_LABEL_ID,
            disabled: draft.busy !== '',
            emptyLabel: t('read_later_bookmark_folder_none', 'No matching folders'),
            id: 'x-lumno-read-later-bookmark-folder',
            menuPortal: true,
            menuPortalZIndex: FOLDER_MENU_Z_INDEX,
            menuWidth: 'trigger',
            onValueChange: onChange,
            options: draft.folders.map((folder) => ({
              badge: folder.localOnly ? t('read_later_bookmark_local', 'This device only') : undefined,
              depth: folder.depth,
              label: folder.title,
              value: folder.id
            })),
            searchable: draft.folders.length >= SEARCHABLE_FOLDER_COUNT,
            searchInputClassName: INPUT_CLASS,
            searchPlaceholder: t('read_later_bookmark_folder_search', 'Search folders'),
            value: draft.folderId
          }}
          documentObj={host.ownerDocument}
          host={host}
          windowObj={window}
        />
      ) : null}
    </div>
  );
}

// Tab stays among the dialog's controls.
function keepFocusInside(event: KeyboardEvent, dialog: HTMLElement): void {
  const controls = queryHtmlElements(dialog, 'button:not(:disabled), input:not(:disabled)');
  const active = document.activeElement;
  const edge = event.shiftKey ? controls[0] : controls[controls.length - 1];
  if (controls.length && (active === edge || active === dialog || !dialog.contains(active))) {
    event.preventDefault();
    (event.shiftKey ? controls[controls.length - 1] : controls[0]).focus();
  }
}

// Escape closes the dialog, unless an open menu inside it took the key.
function useDialogKeys(open: boolean, dialogRef: RefObject<HTMLElement | null>, onClose: () => void): void {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'Tab' && dialogRef.current) {
        keepFocusInside(event, dialogRef.current);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [dialogRef, onClose, open]);
}

// The name is ready to be typed over; closing gives the focus back.
function useDialogFocus(open: boolean, nameRef: RefObject<HTMLInputElement | null>): void {
  useEffect(() => {
    if (!open) return undefined;
    const source = document.activeElement;
    nameRef.current?.focus();
    nameRef.current?.select();
    return () => {
      if (isHtmlElement(source)) source.focus({ preventScroll: true });
    };
  }, [nameRef, open]);
}

// Drawn closed first, so that opening moves.
function useEntered(): boolean {
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  return entered;
}

function BookmarkDialog({ draft, open, handlers, t }: {
  draft: BookmarkDraft;
  open: boolean;
  handlers: BookmarkDialogHandlers;
  t: FormatMessage;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const entered = useEntered();
  const busy = draft.busy !== '';
  useDialogFocus(open, nameRef);
  useDialogKeys(open, dialogRef, handlers.onClose);
  return (
    <div
      className="x-lumno-read-later__backdrop"
      data-open={open && entered ? 'true' : 'false'}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) handlers.onClose();
      }}
    >
      <div aria-labelledby={TITLE_ID} aria-modal="true" className="x-lumno-read-later__dialog" ref={dialogRef} role="dialog" tabIndex={-1}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            handlers.onSave();
          }}
        >
          <h2 id={TITLE_ID}>
            {draft.existing ? t('bookmarks_edit_dialog_title', 'Edit bookmark') : t('read_later_add_bookmark', 'Add to bookmarks')}
          </h2>
          <label className="x-lumno-read-later__field">
            <span>{t('bookmarks_name_placeholder', 'Name')}</span>
            <input
              autoComplete="off"
              className={`${INPUT_CLASS} x-lumno-read-later__input`}
              disabled={busy}
              onChange={(event) => handlers.onTitleChange(event.currentTarget.value)}
              ref={nameRef}
              spellCheck={false}
              type="text"
              value={draft.title}
            />
          </label>
          <div className="x-lumno-read-later__field">
            <span id={FOLDER_LABEL_ID}>{t('read_later_bookmark_folder', 'Folder')}</span>
            <FolderSelect draft={draft} onChange={handlers.onFolderChange} t={t} />
          </div>
          {draft.error ? <p className="x-lumno-read-later__error" role="alert">{draft.error}</p> : null}
          <div className="x-lumno-read-later__dialog-actions">
            {draft.existing ? (
              <button
                aria-busy={draft.busy === 'remove'}
                className="x-lumno-action-button x-lumno-action-button--secondary"
                data-remove="true"
                disabled={busy}
                onClick={handlers.onRemove}
                type="button"
              >
                <BusyLabel busy={draft.busy === 'remove'}>{t('shortcuts_remove', 'Remove')}</BusyLabel>
              </button>
            ) : null}
            <button className="x-lumno-action-button x-lumno-action-button--secondary" onClick={handlers.onClose} type="button">
              {t('confirm_cancel', 'Cancel')}
            </button>
            <button
              aria-busy={draft.busy === 'save'}
              className="x-lumno-action-button x-lumno-action-button--primary"
              disabled={busy || !draft.folderId}
              type="submit"
            >
              <BusyLabel busy={draft.busy === 'save'}>{t('newtab_shortcuts_save', 'Save')}</BusyLabel>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// The dialog for the draft, kept with what it last showed while it closes.
export function BookmarkDialogPresence({ draft, handlers, t }: {
  draft: BookmarkDraft | null;
  handlers: BookmarkDialogHandlers;
  t: FormatMessage;
}) {
  const [shown, setShown] = useState(draft);
  if (draft && draft !== shown) setShown(draft);
  const open = draft !== null;
  useEffect(() => {
    if (open) return undefined;
    const timer = window.setTimeout(() => setShown(null), CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [open]);
  const current = draft || shown;
  return current ? <BookmarkDialog draft={current} handlers={handlers} key={current.url} open={open} t={t} /> : null;
}
