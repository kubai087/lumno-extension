// The read later list as the side panel draws it: the header, which can save
// the page in front, and the pages by group.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { isBackgroundOpenEvent, isMiddleClick } from '../../domain/navigation-disposition';
import { queryHtmlTag } from '../../shared/dom-lookup';
import { HoverMotionIcon } from '../../shared/react/hover-motion-icon';
import { RemixIcon } from '../../shared/react/remix-icon';
import type { SelectMenuOption } from '../../shared/react/select-menu/menu-options';
import type { SettingSource } from '../../shared/react/use-setting';
import type { RemixIconName } from '../../shared/ui/remix-icon';
import type { FormatMessage, ReadLaterGroupModel, ReadLaterModel, ReadLaterRowModel } from '../model';
import type { BookmarkDraft } from '../bookmark-editor';
import { BookmarkDialogPresence, type BookmarkDialogHandlers } from './bookmark-dialog';
import { EmptyList } from './empty-list';
import { PageMenu, type PageMenuAnchor } from './page-menu';

export interface ReadLaterHandlers {
  onOpen(url: string, inBackground: boolean): void;
  onOpenAll(): void;
  onFinish(url: string): void;
  onMarkUnread(url: string): void;
  onSaveTab(tabId: number): void;
  onAddBookmark(url: string): void;
  onAddShortcut(url: string): void;
  onOpenSettings(): void;
  bookmark: BookmarkDialogHandlers;
}

// How a removed page's row leaves: loads the effect, and plays it on a canvas
// in the row, returning what stops it.
export interface RowExitEffect {
  prepare(): void;
  play(canvas: HTMLCanvasElement): (() => void) | undefined;
}

interface ViewProps {
  handlers: ReadLaterHandlers;
  t: FormatMessage;
}

const SECONDARY_BUTTON_CLASS = 'x-lumno-action-button x-lumno-action-button--secondary x-lumno-read-later__button';
const PRIMARY_BUTTON_CLASS = 'x-lumno-action-button x-lumno-action-button--primary x-lumno-read-later__button';

function IconButton({ action, label, iconName, menuOpen, onClick }: {
  action: 'done' | 'more';
  label: string;
  iconName: RemixIconName;
  // For a button that opens a menu: whether it is open.
  menuOpen?: boolean;
  onClick(event: MouseEvent<HTMLButtonElement>): void;
}) {
  return (
    <button
      aria-expanded={menuOpen}
      aria-haspopup={menuOpen === undefined ? undefined : 'menu'}
      aria-label={label}
      className="x-lumno-read-later__icon-button"
      data-action={action}
      onClick={onClick}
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

// Lies over a leaving row for as long as it is in the list.
function ExitCanvas({ play }: { play: RowExitEffect['play'] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => (canvasRef.current ? play(canvasRef.current) : undefined), [play]);
  return <canvas aria-hidden="true" className="x-lumno-read-later__exit" ref={canvasRef} />;
}

type OpenMenu = (row: ReadLaterRowModel, anchor: PageMenuAnchor) => void;

function PageRow({ row, exit, iconUrl, menuOpen, onMenu, handlers, t }: ViewProps & {
  row: ReadLaterRowModel;
  exit: RowExitEffect | null;
  iconUrl: string;
  menuOpen: boolean;
  onMenu: OpenMenu;
}) {
  const open = (inBackground: boolean): void => handlers.onOpen(row.url, inBackground);
  return (
    <li
      className="x-lumno-read-later__row"
      data-current={row.current ? 'true' : 'false'}
      data-leaving={row.leaving ? 'true' : 'false'}
      data-menu-open={menuOpen ? 'true' : 'false'}
      data-opened={row.opened ? 'true' : 'false'}
      inert={row.leaving}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu(row, {
          kind: 'pointer',
          left: event.clientX,
          top: event.clientY,
          width: 1,
          height: 1,
          source: queryHtmlTag(event.currentTarget, 'button', 'button')
        });
      }}
    >
      <button
        aria-current={row.current ? 'page' : undefined}
        className="x-lumno-read-later__page"
        onAuxClick={(event) => {
          if (isMiddleClick(event)) open(true);
        }}
        onClick={(event) => open(isBackgroundOpenEvent(event))}
        type="button"
      >
        <PageIcon src={iconUrl} />
        <span className="x-lumno-read-later__text">
          <span className="x-lumno-read-later__title">{row.title}</span>
          <span className="x-lumno-read-later__meta">
            <span className="x-lumno-read-later__host">{row.host}</span>
            <span className="x-lumno-read-later__saved">{row.saved}</span>
          </span>
        </span>
      </button>
      <span className="x-lumno-read-later__row-actions">
        <IconButton
          action="done"
          iconName="ri-check-line"
          label={t('read_later_done', 'Done, remove')}
          onClick={() => handlers.onFinish(row.url)}
        />
        <IconButton
          action="more"
          iconName="ri-more-line"
          label={t('read_later_more', 'More')}
          menuOpen={menuOpen}
          onClick={(event) => {
            const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
            onMenu(row, { kind: 'button', left, top, width, height, source: event.currentTarget });
          }}
        />
      </span>
      {row.leaving && exit ? <ExitCanvas play={exit.play} /> : null}
    </li>
  );
}

function PageGroup({ group, children }: { group: ReadLaterGroupModel; children: ReactNode }) {
  const labelId = `x-lumno-read-later-${group.id}`;
  return (
    <section aria-labelledby={labelId} className="x-lumno-read-later__group" data-group={group.id}>
      <h2 className="x-lumno-read-later__group-label" id={labelId}>{group.label}</h2>
      <ul>{children}</ul>
    </section>
  );
}

// Opens every waiting page, and saves the page in front. A button stays in its
// place, turned off, while there is nothing to open, or while the page in
// front is saved already or cannot be.
function HeadActions({ model, handlers, settings, t }: ViewProps & { model: ReadLaterModel; settings: SettingSource }) {
  const { openAll, savable } = model;
  return (
    <span className="x-lumno-read-later__head-actions">
      <button
        className={SECONDARY_BUTTON_CLASS}
        data-action="open-all"
        disabled={!openAll.enabled}
        onClick={handlers.onOpenAll}
        type="button"
      >
        {openAll.label}
      </button>
      <button
        className={PRIMARY_BUTTON_CLASS}
        data-action="save-current"
        disabled={!savable}
        onClick={() => {
          if (savable) handlers.onSaveTab(savable.tabId);
        }}
        type="button"
      >
        <HoverMotionIcon name="ri-add-line" settings={settings} />
        {t('read_later_save_current', 'Add this page')}
      </button>
    </span>
  );
}

// Whether the first list has been painted: pages after it come in with a
// motion, the ones the panel opens with do not.
function useFirstListPainted(): boolean {
  const [painted, setPainted] = useState(false);
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setPainted(true));
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return painted;
}

// Loads the exit's effect in a quiet moment after the list is there, so that
// it is ready for the first page removed.
function usePreparedExit(exit: RowExitEffect | null, listed: boolean): void {
  useEffect(() => {
    if (!exit || !listed) return undefined;
    const idle = requestIdleCallback(() => exit.prepare(), { timeout: 1000 });
    return () => cancelIdleCallback(idle);
  }, [exit, listed]);
}

type MenuAction = 'unread' | 'background' | 'bookmark' | 'shortcut';

function buildMenuOptions(row: ReadLaterRowModel | null, t: FormatMessage): SelectMenuOption[] {
  const option = (action: MenuAction, label: string): SelectMenuOption => ({ action, value: action, label });
  return [
    ...(row?.opened ? [option('unread', t('read_later_mark_unread', 'Mark as unread'))] : []),
    option('background', t('read_later_open_background', 'Open in background')),
    option('bookmark', t('read_later_add_bookmark', 'Add to bookmarks')),
    option('shortcut', t('recent_add_to_shortcuts', 'Add to shortcuts'))
  ];
}

function runMenuAction(action: string, url: string, handlers: ReadLaterHandlers): void {
  if (action === 'unread') handlers.onMarkUnread(url);
  else if (action === 'background') handlers.onOpen(url, true);
  else if (action === 'bookmark') handlers.onAddBookmark(url);
  else if (action === 'shortcut') handlers.onAddShortcut(url);
}

export function ReadLaterView({ model, bookmark, exit, handlers, settings, t, getIconUrl }: ViewProps & {
  model: ReadLaterModel;
  // The icon style and motion the add button's icon follows.
  settings: SettingSource;
  // The page being kept as a bookmark, in its dialog.
  bookmark: BookmarkDraft | null;
  // Null with motion effects turned off: a removed page only fades, and an
  // added one is there at once.
  exit: RowExitEffect | null;
  // '' where the browser offers no page icons.
  getIconUrl(url: string): string;
}) {
  // A closing menu keeps its page, so its items stay while it fades.
  const [menu, setMenu] = useState<{ row: ReadLaterRowModel; anchor: PageMenuAnchor; open: boolean } | null>(null);
  const openMenu: OpenMenu = (row, anchor) => setMenu({ row, anchor, open: true });
  const painted = useFirstListPainted();
  usePreparedExit(exit, painted && model.groups.length > 0);
  const closeMenu = useCallback(() => setMenu((current) => (current?.open ? { ...current, open: false } : current)), []);
  return (
    <div className="x-lumno-read-later">
      <header className="x-lumno-read-later__head">
        <h1>{model.title}</h1>
        {model.count ? <span className="x-lumno-read-later__count">{model.count}</span> : null}
        <HeadActions handlers={handlers} model={model} settings={settings} t={t} />
      </header>
      <div
        className="x-lumno-read-later__list"
        data-entrances={painted && exit ? 'true' : 'false'}
        onFocus={exit?.prepare}
        onPointerEnter={exit?.prepare}
        onScroll={closeMenu}
      >
        {model.empty ? <EmptyList {...model.empty} motion={exit !== null} /> : null}
        {model.groups.map((group) => (
          <PageGroup group={group} key={group.id}>
            {group.rows.map((row) => (
              <PageRow
                exit={exit}
                handlers={handlers}
                iconUrl={getIconUrl(row.url)}
                key={row.url}
                menuOpen={Boolean(menu?.open) && menu?.row.url === row.url}
                onMenu={openMenu}
                row={row}
                t={t}
              />
            ))}
          </PageGroup>
        ))}
      </div>
      <button
        aria-label={t('popup_link_settings', 'Settings')}
        className="x-lumno-action-button x-lumno-action-button--secondary x-lumno-read-later__settings"
        data-action="settings"
        onClick={handlers.onOpenSettings}
        type="button"
      >
        <HoverMotionIcon name="ri-settings-line" settings={settings} />
      </button>
      <PageMenu
        anchor={menu ? menu.anchor : null}
        label={menu ? menu.row.title : t('read_later_more', 'More')}
        onAction={(action) => {
          if (menu) runMenuAction(action, menu.row.url, handlers);
        }}
        onClose={closeMenu}
        open={Boolean(menu?.open)}
        options={buildMenuOptions(menu ? menu.row : null, t)}
      />
      <BookmarkDialogPresence draft={bookmark} handlers={handlers.bookmark} t={t} />
    </div>
  );
}
