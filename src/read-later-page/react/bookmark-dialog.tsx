// The dialog that keeps a page as a bookmark: its name and its folder.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
const NAME_ID = 'x-lumno-read-later-bookmark-name';
const FOLDER_LABEL_ID = 'x-lumno-read-later-bookmark-folder-label';
// Longer folder lists get a filter field.
const SEARCHABLE_FOLDER_COUNT = 10;

function FolderSelect({ draft, onChange, t }: { draft: BookmarkDraft; onChange(folderId: string): void; t: FormatMessage }) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  return (
    <div
      className="_x_extension_select_wrap_2024_unique_ _x_extension_custom_select_2024_unique_ x-lumno-read-later__select"
      onMouseDown={(event) => {
        // A press on a row would focus the dialog, and the menu closes when
        // the focus leaves it, before the click.
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
      ref={setHost}
    >
      {host ? (
        <SelectMenu
          config={{
            ariaLabelledBy: FOLDER_LABEL_ID,
            disabled: draft.busy,
            emptyLabel: t('read_later_bookmark_folder_none', 'No matching folders'),
            id: 'x-lumno-read-later-bookmark-folder',
            menuPortal: false,
            menuWidth: 'trigger',
            onValueChange: onChange,
            options: draft.folders.map((folder) => ({
              badge: folder.localOnly ? t('read_later_bookmark_local', 'This device only') : undefined,
              depth: folder.depth,
              label: folder.title,
              value: folder.id
            })),
            searchable: draft.folders.length >= SEARCHABLE_FOLDER_COUNT,
            searchInputClassName: 'x-lumno-read-later__input',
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

export function BookmarkDialog({ draft, handlers, t }: { draft: BookmarkDraft; handlers: BookmarkDialogHandlers; t: FormatMessage }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  // The name is ready to be typed over.
  useEffect(() => {
    nameRef.current?.focus();
    nameRef.current?.select();
  }, []);

  return (
    <dialog
      aria-labelledby={TITLE_ID}
      className="x-lumno-read-later__dialog"
      onCancel={(event) => {
        event.preventDefault();
        handlers.onClose();
      }}
      onPointerDown={(event) => {
        // The backdrop is the dialog itself; its content sits in the form.
        if (event.target === event.currentTarget) handlers.onClose();
      }}
      ref={dialogRef}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          handlers.onSave();
        }}
      >
        <h2 id={TITLE_ID}>
          {draft.existing ? t('bookmarks_edit_dialog_title', 'Edit bookmark') : t('read_later_add_bookmark', 'Add to bookmarks')}
        </h2>
        <label className="x-lumno-read-later__field-label" htmlFor={NAME_ID}>{t('bookmarks_name_placeholder', 'Name')}</label>
        <input
          autoComplete="off"
          className="x-lumno-read-later__input"
          disabled={draft.busy}
          id={NAME_ID}
          onChange={(event) => handlers.onTitleChange(event.currentTarget.value)}
          ref={nameRef}
          spellCheck={false}
          type="text"
          value={draft.title}
        />
        <span className="x-lumno-read-later__field-label" id={FOLDER_LABEL_ID}>{t('read_later_bookmark_folder', 'Folder')}</span>
        <FolderSelect draft={draft} onChange={handlers.onFolderChange} t={t} />
        {draft.error ? <p className="x-lumno-read-later__error" role="alert">{draft.error}</p> : null}
        <div className="x-lumno-read-later__dialog-actions">
          {draft.existing ? (
            <button className="x-lumno-read-later__link" data-remove="true" disabled={draft.busy} onClick={handlers.onRemove} type="button">
              {t('shortcuts_remove', 'Remove')}
            </button>
          ) : null}
          <button className="x-lumno-read-later__button" onClick={handlers.onClose} type="button">{t('confirm_cancel', 'Cancel')}</button>
          <button className="x-lumno-read-later__button" data-primary="true" disabled={draft.busy || !draft.folderId} type="submit">
            {t('newtab_shortcuts_save', 'Save')}
          </button>
        </div>
      </form>
    </dialog>
  );
}
