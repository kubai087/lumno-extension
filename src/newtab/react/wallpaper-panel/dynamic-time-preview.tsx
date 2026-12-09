import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';
import { isElementNode, isHtmlElement, isNode } from '../../../shared/dom-guards';
import { RangeSlider } from '../../../shared/react/range-slider';
import { RemixIcon } from '../../../shared/react/remix-icon';
import { followViewport } from '../../../shared/react/select-menu/hooks';
import { MINUTES_PER_DAY } from '../../wallpaper/dynamic-wallpapers';
import type { DynamicTileState, DynamicTimePreviewModel, WallpaperPanelActions } from './panel-model';
import { ref } from './panel-primitives';

export function DynamicWallpaperTile({ actions, preview, tile }: {
  actions: Pick<WallpaperPanelActions, 'selectWallpaper' | 'setDynamicPreviewMinute' | 'setDynamicPreviewOpen'>;
  preview: DynamicTimePreviewModel;
  tile: DynamicTileState;
}) {
  const [open, setOpen] = useState(false);
  const thumbnail = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const previewId = `x-nt-wallpaper-preview-${tile.id}`;
  const restoreFocus = () => trigger.current?.focus({ preventScroll: true });
  return (
    <div className="x-nt-dynamic-wallpaper-tile">
      <div className="x-nt-dynamic-thumbnail" ref={thumbnail}>
        <button
          aria-label={tile.label}
          aria-pressed={tile.selected}
          className="x-nt-wallpaper-tile x-nt-dynamic-select"
          data-selected={tile.selected}
          data-wallpaper-id={tile.id}
          onClick={() => {
            setOpen(false);
            actions.selectWallpaper(tile.id);
          }}
          type="button"
        >
          <span aria-hidden="true" className="x-nt-wallpaper-thumb">
            <img alt="" decoding="async" draggable={false} loading="lazy" src={tile.thumbnailUrl} />
            <span className="x-nt-wallpaper-check"><RemixIcon name="ri-check-line" size={16} /></span>
          </span>
          <span aria-hidden="true" className="x-nt-dynamic-tile-name">{tile.name}</span>
        </button>
        <button
          aria-controls={previewId}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={tile.previewLabel}
          className="x-nt-dynamic-preview-trigger"
          data-wallpaper-action="preview"
          onClick={() => {
            if (open) restoreFocus();
            setOpen(!open);
          }}
          onPointerDown={(event) => {
            // Keep focus inside until a click on the opener toggles the preview off.
            if (open) event.preventDefault();
          }}
          ref={trigger}
          title={tile.previewLabel}
          type="button"
        >
          <RemixIcon name="ri-eye-line" size={14} />
        </button>
      </div>
      <DynamicTimePreview
        anchor={thumbnail}
        id={previewId}
        onOpenChange={actions.setDynamicPreviewOpen}
        onPreview={actions.setDynamicPreviewMinute}
        open={open}
        opener={trigger}
        restoreFocus={restoreFocus}
        setOpen={setOpen}
        state={preview}
        wallpaperId={tile.id}
      />
    </div>
  );
}

type DynamicTimePreviewProps = {
  anchor: RefObject<HTMLDivElement | null>;
  id: string;
  onOpenChange(wallpaperId: string, open: boolean): void;
  onPreview(minute: number): void;
  open: boolean;
  opener: RefObject<HTMLButtonElement | null>;
  restoreFocus(): void;
  setOpen(open: boolean): void;
  state: DynamicTimePreviewModel;
  wallpaperId: string;
};

function DynamicTimePreview({ anchor, id, onOpenChange, onPreview, open, opener, restoreFocus, setOpen, state, wallpaperId }:
  DynamicTimePreviewProps) {
  const popover = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const clock = useSyncExternalStore(state.time.subscribe, state.time.getSnapshot);
  const hours = String(Math.floor(clock.minute / 60)).padStart(2, '0');
  const minutes = String(clock.minute % 60).padStart(2, '0');
  const time = `${hours}:${minutes}`;
  const period = state.periods.find(([end]) => clock.minute < end)?.[1];
  const sliderId = `${id}-time`;

  useLayoutEffect(() => {
    const node = popover.current;
    const thumbnail = anchor.current;
    if (!open || !node || !thumbnail) return;
    const document = node.ownerDocument;
    const closeOnOutsidePress = ({ target }: PointerEvent) => {
      if (isNode(target) && !node.contains(target) && !opener.current?.contains(target)) setOpen(false);
    };
    node.showPopover();
    const stopFollowing = followTimePreviewPosition(node, thumbnail, () => setOpen(false));
    if (!stopFollowing) {
      node.hidePopover();
      setOpen(false);
      return;
    }
    onOpenChange(wallpaperId, true);
    slider.current?.focus({ preventScroll: true });
    document.addEventListener('pointerdown', closeOnOutsidePress, true);
    return () => {
      stopFollowing();
      document.removeEventListener('pointerdown', closeOnOutsidePress, true);
      if (node.matches(':popover-open')) node.hidePopover();
      onOpenChange(wallpaperId, false);
    };
  }, [anchor, onOpenChange, open, opener, setOpen, wallpaperId]);

  return (
    <div
      {...ref('dynamicPreviewPopover')}
      aria-label={state.panelLabel}
      className="x-nt-dynamic-time-preview"
      id={id}
      inert={!open}
      onBlur={({ currentTarget, relatedTarget }) => {
        if (isNode(relatedTarget) && currentTarget.contains(relatedTarget)) return;
        if (relatedTarget) {
          setOpen(false);
          return;
        }
        // A browser may omit the next target. Read focus once its move has finished.
        queueMicrotask(() => {
          if (currentTarget.matches(':popover-open') && !currentTarget.contains(currentTarget.ownerDocument.activeElement)) {
            setOpen(false);
          }
        });
      }}
      onPointerDown={(event) => {
        // Pressing blank space in the toolbar keeps the current control focused.
        const { target } = event;
        if (isElementNode(target) && !target.closest('button, input, label')) event.preventDefault();
      }}
      popover="manual"
      ref={popover}
      role="dialog"
    >
      <div className="x-nt-dynamic-time-controls">
        <output aria-label={clock.previewing ? state.previewLabel : state.localLabel} aria-live="off" htmlFor={sliderId}>
          {time}
          <span>{period}</span>
        </output>
        <div className="x-nt-range-slider-row">
          <RangeSlider
            aria-label={state.previewLabel}
            aria-valuetext={period ? `${time} · ${period}` : time}
            id={sliderId}
            max={MINUTES_PER_DAY - 1}
            min={0}
            onChange={(event) => onPreview(event.currentTarget.valueAsNumber)}
            ref={slider}
            style={{ '--x-range-slider-percent': `${clock.minute / (MINUTES_PER_DAY - 1) * 100}%` }}
            value={clock.minute}
          />
        </div>
        <button
          {...ref('dynamicPreviewClose')}
          aria-label={state.closeLabel}
          className="x-nt-panel-icon-button"
          onClick={() => {
            setOpen(false);
            restoreFocus();
          }}
          title={state.closeLabel}
          type="button"
        >
          <RemixIcon name="ri-close-line" size={16} />
        </button>
      </div>
    </div>
  );
}

function followTimePreviewPosition(node: HTMLElement, thumbnail: HTMLElement, close: () => void) {
  const win = node.ownerDocument.defaultView;
  if (!win) return;
  const panel = thumbnail.closest('.x-nt-wallpaper-panel');
  const scrollHost = thumbnail.closest('.x-nt-wallpaper-panel-scroll');
  const place = (reveal: boolean) => positionTimePreview(node, thumbnail, panel, scrollHost, win, reveal);
  if (!place(true)) return;
  return followViewport(win, [thumbnail, panel, scrollHost, node], () => {
    if (!place(false)) close();
  });
}

const PREVIEW_GAP = 8;

function getPreviewViewport(win: Window) {
  const viewport = win.visualViewport;
  const x = viewport?.offsetLeft ?? 0;
  const y = viewport?.offsetTop ?? 0;
  const width = viewport?.width ?? win.innerWidth;
  const height = viewport?.height ?? win.innerHeight;
  return { left: x + PREVIEW_GAP, top: y + PREVIEW_GAP, right: x + width - PREVIEW_GAP, bottom: y + height - PREVIEW_GAP };
}

function positionTimePreview(node: HTMLElement, thumbnail: HTMLElement, panel: Element | null,
  scrollHost: Element | null, win: Window, reveal: boolean): boolean {
  const viewport = getPreviewViewport(win);
  const { left, top, right, bottom } = viewport;
  const tile = thumbnail.getBoundingClientRect();
  const clip = scrollHost?.getBoundingClientRect() ?? viewport;
  // Opening the preview must not fail silently: a tile the panel scrolled out of view is brought
  // back first, and the preview is placed against where it ends up.
  if (reveal && scrollHost && (tile.top < clip.top || tile.bottom > clip.bottom)) {
    revealTimePreviewAnchor(thumbnail, scrollHost);
    return positionTimePreview(node, thumbnail, panel, scrollHost, win, false);
  }
  if (tile.bottom <= Math.max(top, clip.top) || tile.top >= Math.min(bottom, clip.bottom) ||
      tile.right <= Math.max(left, clip.left) || tile.left >= Math.min(right, clip.right)) {
    return false;
  }

  const barWidth = Math.min(272, right - left);
  node.style.width = `${barWidth}px`;
  const barHeight = node.offsetHeight;
  const below = tile.bottom + PREVIEW_GAP;
  const above = tile.top - PREVIEW_GAP - barHeight;
  if (below + barHeight > bottom && above < top) return false;

  const panelRect = panel?.getBoundingClientRect() ?? viewport;
  const panelLeft = Math.max(left, panelRect.left + PREVIEW_GAP);
  const panelRight = Math.min(right, panelRect.right - PREVIEW_GAP);
  const fitsPanel = panelRight - panelLeft >= barWidth;
  const minX = fitsPanel ? panelLeft : left;
  const maxX = (fitsPanel ? panelRight : right) - barWidth;
  const opensBelow = below + barHeight <= bottom;
  node.style.left = `${Math.max(minX, Math.min(maxX, tile.left + (tile.width - barWidth) / 2))}px`;
  node.style.top = `${opensBelow ? below : above}px`;
  node.dataset.placement = opensBelow ? 'below' : 'above';
  return true;
}

// Scrolls the panel just far enough to show the whole tile, leaving the preview's gap below it.
function revealTimePreviewAnchor(thumbnail: HTMLElement, scrollHost: Element): void {
  if (!isHtmlElement(scrollHost)) {
    return;
  }
  const tile = thumbnail.getBoundingClientRect();
  const clip = scrollHost.getBoundingClientRect();
  if (tile.top < clip.top) {
    scrollHost.scrollTop -= clip.top - tile.top + PREVIEW_GAP;
  } else if (tile.bottom > clip.bottom) {
    scrollHost.scrollTop += tile.bottom - clip.bottom + PREVIEW_GAP;
  }
}
