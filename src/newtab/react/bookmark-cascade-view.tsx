// The bookmark folder menu: one React root on the menu host draws every open
// level from the controller's model. The controller keeps the state (open
// levels, active and hover-suppressed rows) and the work that measures or
// animates (placement, width lock, opening motion, drop marks).
import { memo, useCallback, useLayoutEffect, useRef } from 'react';
import { createViewHost } from '../dom/view-hosts';
import type {
  FocusEvent as ReactFocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent
} from 'react';
import { FaviconFallback } from '../../shared/react/favicon-fallback';
import { RemixIcon } from '../../shared/react/remix-icon';
import { FolderIcon } from './folder-icon';
import { getPagePortals } from '../app/portals';
import { useStore } from '../../shared/react/use-store';
import type { Store } from '../../shared/state/store';

// The menu levels size to their content within these bounds.
const LEVEL_MIN_WIDTH_PX = 210;
const LEVEL_MAX_WIDTH_PX = 260;

export interface CascadeRowModel {
  key: string;
  isFolder: boolean;
  title: string;
  bookmarkId: string;
  parentId: string;
  // The bookmark's place in its folder, or '' when unknown.
  bookmarkIndex: string;
  draggable: boolean;
  active: boolean;
  expanded: boolean;
  hoverSuppressed: boolean;
  // The row's context menu is open.
  contextMenuOpen: boolean;
  // Folders: what makes the folder glyph's ids unique. Sites: a chosen
  // icon, else ''.
  folderIconSuffix: string;
  iconUrl: string;
  iconMonochrome: boolean;
  iconAlt: string;
  copyLabel: string;
}

export interface CascadeLevelModel {
  // Changes whenever the level is drawn afresh, so it mounts and opens again.
  key: string;
  levelIndex: number;
  title: string;
  emptyLabel: string;
  rows: readonly CascadeRowModel[];
}

export interface CascadeMenuModel {
  levels: readonly CascadeLevelModel[];
}

// A row event: the level, the row's key, the native event and the row's button.
type RowHandler<E extends Event> = (levelIndex: number, key: string, event: E, button: HTMLButtonElement) => void;

export interface CascadeMenuHandlers {
  onLevelElement(levelKey: string, element: HTMLDivElement | null): void;
  onRowPointerEnter: RowHandler<PointerEvent>;
  onRowPointerLeave: RowHandler<PointerEvent>;
  onRowPointerDown: RowHandler<PointerEvent>;
  onRowFocus: RowHandler<FocusEvent>;
  onRowClick: RowHandler<MouseEvent>;
  onRowAuxClick: RowHandler<MouseEvent>;
  onRowKeyDown: RowHandler<KeyboardEvent>;
  onRowContextMenu: RowHandler<MouseEvent>;
  onCopyShow: RowHandler<Event>;
  onCopyHide(): void;
  onCopyClick: RowHandler<MouseEvent>;
  // A site row's icon without a chosen one loads its favicon through the fallbacks.
  onSiteIconMount(levelIndex: number, key: string, image: HTMLImageElement): void;
  // A site row shows its title in a tooltip that follows the cursor.
  onSiteButtonMount(button: HTMLButtonElement, getTitle: () => string): void;
  onFolderIconMount(icon: HTMLElement): void;
  onFolderIconOpenChange(icon: HTMLElement, open: boolean): void;
}

interface CascadeRowProps extends Omit<CascadeRowModel, 'key'> {
  handlers: CascadeMenuHandlers;
  index: number;
  levelIndex: number;
  observeSiteIcon(rowElement: HTMLDivElement, mount: () => void): () => void;
  rowKey: string;
}

const CascadeRow = memo(function CascadeRow(row: CascadeRowProps) {
  const { handlers, index, levelIndex, observeSiteIcon, rowKey } = row;
  const rowRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const folderIconRef = useRef<HTMLSpanElement>(null);
  const siteIconRef = useRef<HTMLImageElement>(null);
  const titleRef = useRef(row.title);
  titleRef.current = row.title;
  const open = row.active || row.expanded;
  const openRef = useRef(open);

  useLayoutEffect(() => {
    const button = buttonRef.current;
    const rowEl = rowRef.current;
    const siteIcon = siteIconRef.current;
    let cancelIconObserve: (() => void) | undefined;
    if (folderIconRef.current) {
      handlers.onFolderIconMount(folderIconRef.current);
    }
    if (siteIcon && !row.iconUrl) {
      let mountedNow = false;
      const mountIcon = () => {
        mountedNow = true;
        handlers.onSiteIconMount(levelIndex, rowKey, siteIcon);
      };
      if (rowEl) {
        cancelIconObserve = observeSiteIcon(rowEl, mountIcon);
      } else {
        mountIcon();
      }
      if (!mountedNow) {
        siteIcon.setAttribute('data-favicon-placeholder', 'true');
        const fallbackNode = siteIcon.nextElementSibling;
        if (fallbackNode?.classList.contains('_x_extension_favicon_fallback_2024_unique_')) {
          fallbackNode.setAttribute('data-visible', 'true');
        }
      }
    }
    if (button && !row.isFolder) {
      handlers.onSiteButtonMount(button, () => titleRef.current);
    }
    return () => {
      cancelIconObserve?.();
    };
    // Each row's icon and tooltip are set up once, when it mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (openRef.current === open) {
      return;
    }
    openRef.current = open;
    if (folderIconRef.current) {
      handlers.onFolderIconOpenChange(folderIconRef.current, open);
    }
  }, [handlers, open]);

  const rowEvent = <E extends Event>(handler: RowHandler<E>) =>
    (event: { nativeEvent: E; currentTarget: HTMLButtonElement }) =>
      handler(levelIndex, rowKey, event.nativeEvent, event.currentTarget);
  const onPointerEnter = rowEvent(handlers.onRowPointerEnter);
  const onPointerLeave = rowEvent(handlers.onRowPointerLeave);
  const onPointerDown = rowEvent(handlers.onRowPointerDown);
  const onFocus: (event: ReactFocusEvent<HTMLButtonElement>) => void = rowEvent(handlers.onRowFocus);
  const onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void = rowEvent(handlers.onRowClick);
  const onAuxClick: (event: ReactMouseEvent<HTMLButtonElement>) => void = rowEvent(handlers.onRowAuxClick);
  const onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => void = rowEvent(handlers.onRowKeyDown);
  const onContextMenu: (event: ReactMouseEvent<HTMLButtonElement>) => void = rowEvent(handlers.onRowContextMenu);
  const onCopyShow = (event: ReactPointerEvent<HTMLButtonElement> | ReactFocusEvent<HTMLButtonElement>) =>
    handlers.onCopyShow(levelIndex, rowKey, event.nativeEvent, event.currentTarget);

  return (
    <div
      className={row.isFolder ? 'x-nt-bookmark-cascade-row x-nt-bookmark-cascade-row--folder' : 'x-nt-bookmark-cascade-row'}
      ref={rowRef}
      role="none"
    >
      <button
        aria-expanded={row.isFolder ? row.expanded : undefined}
        aria-haspopup={row.isFolder ? 'menu' : undefined}
        aria-label={row.title}
        className={row.isFolder ? 'x-nt-bookmark-cascade-item x-nt-bookmark-cascade-item--folder' : 'x-nt-bookmark-cascade-item'}
        data-active={row.active ? 'true' : 'false'}
        data-bookmark-dragging="false"
        data-bookmark-context-menu-open={row.contextMenuOpen ? 'true' : undefined}
        data-bookmark-draggable={row.draggable ? 'true' : 'false'}
        data-bookmark-drop-folder-id={row.isFolder ? row.bookmarkId : undefined}
        data-bookmark-drop-folder-title={row.isFolder ? row.title : undefined}
        data-bookmark-id={row.bookmarkId}
        data-bookmark-index={row.bookmarkIndex}
        data-bookmark-parent-id={row.parentId}
        data-hover-suppressed={row.hoverSuppressed ? 'true' : undefined}
        data-level={levelIndex}
        data-type={row.isFolder ? 'folder' : 'bookmark'}
        draggable={false}
        onAuxClick={onAuxClick}
        onClick={onClick}
        onContextMenu={onContextMenu}
        onDragStart={(event) => event.preventDefault()}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        ref={buttonRef}
        role="menuitem"
        tabIndex={row.active ? 0 : -1}
        title={row.title}
        type="button"
      >
        {row.isFolder ? (
          <span
            aria-hidden="true"
            className="x-nt-bookmark-cascade-icon x-nt-bookmark-cascade-icon--folder"
            ref={folderIconRef}
          >
            <FolderIcon idSuffix={row.folderIconSuffix} folderId={row.bookmarkId} />
          </span>
        ) : (
          <img
            alt={row.iconAlt}
            className="x-nt-bookmark-cascade-icon"
            data-builtin-monochrome={row.iconMonochrome ? 'true' : undefined}
            data-fallback-size-fixed="true"
            draggable={false}
            loading={index < 4 ? 'eager' : 'lazy'}
            ref={siteIconRef}
            src={row.iconUrl || undefined}
          />
        )}
        {row.isFolder || row.iconUrl ? null : <FaviconFallback />}
        <span className="x-nt-bookmark-cascade-label">{row.title}</span>
        {row.isFolder ? (
          <span aria-hidden="true" className="x-nt-bookmark-cascade-arrow">
            <RemixIcon name="ri-arrow-right-s-line" size={16} />
          </span>
        ) : null}
      </button>
      {row.isFolder ? null : (
        <button
          aria-label={row.copyLabel}
          className="x-nt-bookmark-cascade-copy-trigger"
          data-tooltip={row.copyLabel}
          onBlur={() => handlers.onCopyHide()}
          onClick={(event) => handlers.onCopyClick(levelIndex, rowKey, event.nativeEvent, event.currentTarget)}
          onFocus={onCopyShow}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerEnter={onCopyShow}
          onPointerLeave={() => handlers.onCopyHide()}
          type="button"
        >
          <RemixIcon name="ri-file-copy-line" size={16} />
        </button>
      )}
    </div>
  );
});

// macOS hides overlay scrollbars until the list scrolls, so a level cut off
// between two rows looks complete. Marks the edges that hide rows; the styles
// fade them.
function useScrollEdges(content: { current: HTMLDivElement | null }, rowCount: number) {
  useLayoutEffect(() => {
    const element = content.current;
    if (!element) {
      return undefined;
    }
    const sync = () => {
      const { scrollTop, scrollHeight, clientHeight } = element;
      const before = scrollTop > 1;
      const after = clientHeight > 0 && scrollTop + clientHeight < scrollHeight - 1;
      if (element.dataset.overflowStart !== String(before)) {
        element.dataset.overflowStart = String(before);
      }
      if (element.dataset.overflowEnd !== String(after)) {
        element.dataset.overflowEnd = String(after);
      }
    };
    sync();
    element.addEventListener('scroll', sync, { passive: true });
    const view = element.ownerDocument.defaultView;
    const observer = view && typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(sync) : null;
    observer?.observe(element);
    return () => {
      element.removeEventListener('scroll', sync);
      observer?.disconnect();
    };
  }, [content, rowCount]);
}

function CascadeLevel({ handlers, level }: { handlers: CascadeMenuHandlers; level: CascadeLevelModel }) {
  const levelKey = level.key;
  const contentRef = useRef<HTMLDivElement>(null);
  const pendingIconsRef = useRef<Map<Element, () => void>>(new Map());
  const observerRef = useRef<IntersectionObserver | null>(null);
  useScrollEdges(contentRef, level.rows.length);

  useLayoutEffect(() => {
    const contentEl = contentRef.current;
    const view = contentEl?.ownerDocument.defaultView;
    const pending = pendingIconsRef.current;
    if (!contentEl || !view || typeof view.IntersectionObserver !== 'function') {
      return undefined;
    }
    const observer = new view.IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) {
            return;
          }
          const mount = pending.get(entry.target);
          if (!mount) {
            return;
          }
          pending.delete(entry.target);
          observer.unobserve(entry.target);
          if (entry.target.isConnected) {
            mount();
          }
        });
      },
      { root: contentEl, rootMargin: '200px 0px' }
    );
    observerRef.current = observer;
    pending.forEach((_mount, target) => observer.observe(target));
    return () => {
      observer.disconnect();
      observerRef.current = null;
      pending.clear();
    };
  }, []);

  const observeSiteIcon = useCallback((rowElement: HTMLDivElement, mount: () => void): (() => void) => {
    const view = rowElement.ownerDocument.defaultView;
    if (!view || typeof view.IntersectionObserver !== 'function') {
      mount();
      return () => {};
    }
    const pending = pendingIconsRef.current;
    pending.set(rowElement, mount);
    const observer = observerRef.current;
    if (observer) {
      observer.observe(rowElement);
    }
    return () => {
      pending.delete(rowElement);
      observerRef.current?.unobserve(rowElement);
    };
  }, []);

  const ref = useCallback(
    (element: HTMLDivElement | null) => handlers.onLevelElement(levelKey, element),
    [handlers, levelKey]
  );
  return (
    <div
      className={level.levelIndex > 0
        ? 'x-nt-bookmark-cascade-level x-nt-bookmark-cascade-submenu _x_extension_menu_surface_2024_unique_'
        : 'x-nt-bookmark-cascade-level _x_extension_menu_surface_2024_unique_'}
      data-level={level.levelIndex}
      data-menu-surface-width="content"
      ref={ref}
      role="menu"
      style={{
        '--x-extension-menu-surface-min-width': `${LEVEL_MIN_WIDTH_PX}px`,
        '--x-extension-menu-surface-max-width': `${LEVEL_MAX_WIDTH_PX}px`
      }}
    >
      <div className="x-nt-bookmark-cascade-content" ref={contentRef} role="none">
        {level.title ? (
          <div className="x-nt-bookmark-cascade-title" role="presentation" title={level.title}>
            {level.title}
          </div>
        ) : null}
        {level.rows.length === 0 ? <div className="x-nt-bookmark-cascade-empty">{level.emptyLabel}</div> : null}
        {level.rows.map(({ key, ...row }, index) => (
          <CascadeRow
            handlers={handlers}
            index={index}
            key={key}
            levelIndex={level.levelIndex}
            observeSiteIcon={observeSiteIcon}
            rowKey={key}
            {...row}
          />
        ))}
      </div>
    </div>
  );
}

export interface CascadeMenuView {
  element: HTMLDivElement;
  destroy(): void;
}

function CascadeLevels({ handlers, store }: { handlers: CascadeMenuHandlers; store: Store<CascadeMenuModel> }) {
  const { levels } = useStore(store);
  return <>{levels.map((level) => <CascadeLevel handlers={handlers} key={level.key} level={level} />)}</>;
}

// Draws the open levels its owner sets in `store`.
export function createCascadeMenu(documentObj: Document, handlers: CascadeMenuHandlers, store: Store<CascadeMenuModel>): CascadeMenuView {
  const element = createViewHost(documentObj, 'div', {
    className: 'x-nt-bookmark-cascade-menu',
    data: { reactIsland: 'newtab-bookmark-cascade' },
    attributes: { role: 'menu' }
  });
  let destroyed = false;
  getPagePortals().show(element, <CascadeLevels handlers={handlers} store={store} />);
  return {
    element,
    destroy() {
      if (destroyed) {
        return;
      }
      destroyed = true;
      getPagePortals().remove(element);
    }
  };
}
