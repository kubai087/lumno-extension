// The read later list as the side panel draws it: the header, the pages by
// group, and a bar for the page in front.
import { useCallback, useState, type MouseEvent, type ReactNode } from 'react';
import { EmptyStateArt } from '../../shared/react/empty-state-art';
import { RemixIcon } from '../../shared/react/remix-icon';
import type { RemixIconName } from '../../shared/ui/remix-icon';
import type { FormatMessage, ReadLaterGroupModel, ReadLaterModel, ReadLaterRowModel } from '../model';
import type { BookmarkDraft } from '../bookmark-editor';
import { BookmarkDialog, type BookmarkDialogHandlers } from './bookmark-dialog';
import { RowMenu, type RowMenuItem, type RowMenuPosition } from './row-menu';

export interface ReadLaterHandlers {
  onOpen(url: string, inBackground: boolean): void;
  onOpenAll(): void;
  onFinish(url: string): void;
  onFinishAndNext(url: string, tabId: number): void;
  onMarkUnread(url: string): void;
  onClearOpened(): void;
  onUndo(): void;
  onSaveTab(tabId: number): void;
  onAddBookmark(url: string): void;
  onAddShortcut(url: string): void;
  bookmark: BookmarkDialogHandlers;
  onShowTooltip(target: HTMLElement, text: string): void;
  onHideTooltip(): void;
}

interface ViewProps {
  handlers: ReadLaterHandlers;
  t: FormatMessage;
}

const TOOLTIP_HOST_CLASS = '_x_extension_tooltip_host_2026_unique_';

function tooltipProps(text: string, handlers: ReadLaterHandlers) {
  const show = (event: { currentTarget: HTMLElement }): void => handlers.onShowTooltip(event.currentTarget, text);
  return {
    onBlur: handlers.onHideTooltip,
    onFocus: show,
    onMouseEnter: show,
    onMouseLeave: handlers.onHideTooltip
  };
}

function IconButton({ label, iconName, onClick, handlers }: {
  label: string;
  iconName: RemixIconName;
  onClick(event: MouseEvent<HTMLButtonElement>): void;
  handlers: ReadLaterHandlers;
}) {
  return (
    <button
      aria-label={label}
      className={`x-lumno-read-later__icon-button ${TOOLTIP_HOST_CLASS}`}
      {...tooltipProps(label, handlers)}
      onClick={(event) => {
        handlers.onHideTooltip();
        onClick(event);
      }}
      type="button"
    >
      <RemixIcon name={iconName} />
    </button>
  );
}

function PageIcon({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span aria-hidden="true" className="x-lumno-read-later__icon">
      {src && !failed
        ? <img alt="" draggable={false} height={16} onError={() => setFailed(true)} src={src} width={16} />
        : <RemixIcon name="ri-global-line" />}
    </span>
  );
}

function PageRow({ row, iconUrl, onMenu, handlers, t }: ViewProps & {
  row: ReadLaterRowModel;
  iconUrl: string;
  onMenu(row: ReadLaterRowModel, position: RowMenuPosition): void;
}) {
  return (
    <li
      className="x-lumno-read-later__row"
      data-current={row.current ? 'true' : 'false'}
      data-opened={row.opened ? 'true' : 'false'}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu(row, { x: event.clientX, y: event.clientY });
      }}
    >
      <button
        aria-current={row.current ? 'page' : undefined}
        className="x-lumno-read-later__page"
        onAuxClick={(event) => {
          if (event.button === 1) handlers.onOpen(row.url, true);
        }}
        onClick={(event) => handlers.onOpen(row.url, event.metaKey || event.ctrlKey)}
        title={row.title}
        type="button"
      >
        <PageIcon src={iconUrl} />
        <span className="x-lumno-read-later__text">
          <span className="x-lumno-read-later__title">{row.title}</span>
          <span className="x-lumno-read-later__host">{row.host}</span>
        </span>
      </button>
      <span className="x-lumno-read-later__row-actions">
        <IconButton handlers={handlers} iconName="ri-check-line" label={t('read_later_done', 'Done, remove')} onClick={() => handlers.onFinish(row.url)} />
        <IconButton
          handlers={handlers}
          iconName="ri-more-line"
          label={t('read_later_more', 'More')}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            onMenu(row, { x: rect.left, y: rect.bottom + 4 });
          }}
        />
      </span>
    </li>
  );
}

function PageGroup({ group, children, handlers }: { group: ReadLaterGroupModel; children: ReactNode; handlers: ReadLaterHandlers }) {
  const labelId = `x-lumno-read-later-${group.id}`;
  return (
    <section aria-labelledby={labelId} className="x-lumno-read-later__group" data-group={group.id}>
      <header className="x-lumno-read-later__group-head">
        <h2 id={labelId}>{group.label}</h2>
        {group.hint ? <span className="x-lumno-read-later__hint">{group.hint}</span> : null}
        {group.clearLabel ? (
          <button className="x-lumno-read-later__link" onClick={handlers.onClearOpened} type="button">{group.clearLabel}</button>
        ) : null}
      </header>
      <ul>{children}</ul>
    </section>
  );
}

// The page in front: finish it and go on, or save it.
function CurrentPageBar({ model, handlers, t }: ViewProps & { model: ReadLaterModel }) {
  const { reading, savable } = model;
  if (reading) {
    return (
      <div className="x-lumno-read-later__bar">
        <span className="x-lumno-read-later__bar-text">
          <span className="x-lumno-read-later__host">{t('read_later_reading', 'Reading')}</span>
          <span className="x-lumno-read-later__title" title={reading.title}>{reading.title}</span>
        </span>
        <span className="x-lumno-read-later__bar-actions">
          <button className="x-lumno-read-later__button" onClick={() => handlers.onFinish(reading.url)} type="button">
            {t('read_later_done', 'Done, remove')}
          </button>
          {reading.hasNext ? (
            <button
              className="x-lumno-read-later__button"
              data-primary="true"
              onClick={() => handlers.onFinishAndNext(reading.url, reading.tabId)}
              type="button"
            >
              {t('read_later_done_next', 'Done, next page')}
            </button>
          ) : null}
        </span>
      </div>
    );
  }
  return savable ? (
    <div className="x-lumno-read-later__bar">
      <button className="x-lumno-read-later__button" onClick={() => handlers.onSaveTab(savable.tabId)} title={savable.title} type="button">
        <RemixIcon name="ri-add-line" />
        {t('read_later_save_current', 'Add this page')}
      </button>
    </div>
  ) : null;
}

function buildMenuItems(row: ReadLaterRowModel, { handlers, t }: ViewProps): RowMenuItem[] {
  return [
    ...(row.opened ? [{
      id: 'unread',
      label: t('read_later_mark_unread', 'Mark as unread'),
      iconName: 'ri-arrow-go-back-line' as const,
      onSelect: () => handlers.onMarkUnread(row.url)
    }] : []),
    {
      id: 'background',
      label: t('read_later_open_background', 'Open in background'),
      iconName: 'ri-external-link-line',
      onSelect: () => handlers.onOpen(row.url, true)
    },
    {
      id: 'bookmark',
      label: t('read_later_add_bookmark', 'Add to bookmarks'),
      iconName: 'ri-bookmark-line',
      onSelect: () => handlers.onAddBookmark(row.url)
    },
    {
      id: 'shortcut',
      label: t('popup_action_shortcut_tooltip', 'Add to your New Tab shortcuts'),
      iconName: 'ri-apps-2-add-line',
      onSelect: () => handlers.onAddShortcut(row.url)
    }
  ];
}

export function ReadLaterView({ model, bookmark, handlers, t, getIconUrl }: ViewProps & {
  model: ReadLaterModel;
  // The page being kept as a bookmark, in its dialog.
  bookmark: BookmarkDraft | null;
  // '' where the browser offers no page icons.
  getIconUrl(url: string): string;
}) {
  const [menu, setMenu] = useState<{ row: ReadLaterRowModel; position: RowMenuPosition } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  return (
    <div className="x-lumno-read-later">
      <header className="x-lumno-read-later__head">
        <h1>{model.title}</h1>
        {model.count ? <span className="x-lumno-read-later__count">{model.count}</span> : null}
        {model.openAll ? (
          <button
            className={`x-lumno-read-later__button ${TOOLTIP_HOST_CLASS}`}
            {...tooltipProps(model.openAll.tooltip, handlers)}
            onClick={handlers.onOpenAll}
            type="button"
          >
            {model.openAll.label}
          </button>
        ) : null}
      </header>
      <div className="x-lumno-read-later__list">
        {model.empty ? (
          <div className="x-lumno-read-later__empty">
            <EmptyStateArt name="emptyList" size={160} />
            <h2>{model.empty.title}</h2>
            <p>{model.empty.text}</p>
          </div>
        ) : null}
        {model.groups.map((group) => (
          <PageGroup group={group} handlers={handlers} key={group.id}>
            {group.rows.map((row) => (
              <PageRow
                handlers={handlers}
                iconUrl={getIconUrl(row.url)}
                key={row.url}
                onMenu={(target, position) => setMenu({ row: target, position })}
                row={row}
                t={t}
              />
            ))}
          </PageGroup>
        ))}
      </div>
      <footer className="x-lumno-read-later__foot">
        {model.undo ? (
          <div className="x-lumno-read-later__undo" role="status">
            <span className="x-lumno-read-later__title">{model.undo.label}</span>
            <button className="x-lumno-read-later__link" onClick={handlers.onUndo} type="button">{t('read_later_undo', 'Undo')}</button>
          </div>
        ) : null}
        <CurrentPageBar handlers={handlers} model={model} t={t} />
      </footer>
      {menu ? (
        <RowMenu
          items={buildMenuItems(menu.row, { handlers, t })}
          label={menu.row.title}
          onClose={closeMenu}
          position={menu.position}
        />
      ) : null}
      {bookmark ? <BookmarkDialog draft={bookmark} handlers={handlers.bookmark} key={bookmark.url} t={t} /> : null}
    </div>
  );
}
