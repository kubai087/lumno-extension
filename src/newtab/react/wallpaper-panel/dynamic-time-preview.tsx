import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';
import { RangeSlider } from '../../../shared/react/range-slider';
import { RemixIcon } from '../../../shared/react/remix-icon';
import { MINUTES_PER_DAY } from '../../wallpaper/dynamic-wallpapers';
import type { DynamicTileState, DynamicTimePreviewModel, WallpaperPanelActions } from './panel-model';
import { ref, Switch } from './panel-primitives';

type DynamicPreviewActions = Pick<WallpaperPanelActions, 'selectWallpaper' | 'setDynamicPreviewMinute'>;

const PREVIEW_ID = 'x-nt-wallpaper-time-preview';

// The dynamic tiles, and below them a time row that unfolds while one of them is the chosen
// wallpaper. A time set there carries over between dynamic wallpapers; once the row folds away
// or the panel closes, the wallpaper returns to the clock.
export function DynamicWallpaperTiles({ actions, preview, tiles }: {
  actions: DynamicPreviewActions;
  preview: DynamicTimePreviewModel;
  tiles: DynamicTileState[];
}) {
  const open = tiles.some((tile) => tile.selected);
  const clearPreview = useRef(actions.setDynamicPreviewMinute);
  clearPreview.current = actions.setDynamicPreviewMinute;
  useEffect(() => {
    if (!open) return undefined;
    return () => clearPreview.current(null);
  }, [open]);

  return (
    <>
      {tiles.map((tile) => (
        <button
          aria-label={tile.label}
          aria-pressed={tile.selected}
          className="x-nt-wallpaper-tile x-nt-dynamic-select"
          data-selected={tile.selected}
          data-wallpaper-id={tile.id}
          key={tile.id}
          onClick={() => actions.selectWallpaper(tile.id)}
          type="button"
        >
          <span aria-hidden="true" className="x-nt-wallpaper-thumb">
            <img alt="" decoding="async" draggable={false} loading="lazy" src={tile.thumbnailUrl} />
            <span className="x-nt-wallpaper-check"><RemixIcon name="ri-check-line" size={16} /></span>
          </span>
          <span aria-hidden="true" className="x-nt-dynamic-tile-name">{tile.name}</span>
        </button>
      ))}
      <DynamicTimeRow onPreview={actions.setDynamicPreviewMinute} open={open} state={preview} />
    </>
  );
}

// Once the row unfolds, bring all of it into view.
function useRevealOnOpen(row: RefObject<HTMLDivElement | null>, open: boolean) {
  const wasOpen = useRef(open);
  useEffect(() => {
    const node = row.current;
    const opening = open && !wasOpen.current;
    wasOpen.current = open;
    if (!opening || !node) return undefined;
    const reveal = () => node.scrollIntoView({ block: 'nearest' });
    const view = node.ownerDocument.defaultView;
    const timer = view?.setTimeout(reveal, 320);
    node.addEventListener('transitionend', reveal, { once: true });
    return () => {
      if (timer) view?.clearTimeout(timer);
      node.removeEventListener('transitionend', reveal);
    };
  }, [open, row]);
}

function DynamicTimeRow({ onPreview, open, state }: {
  onPreview(minute: number | null): void;
  open: boolean;
  state: DynamicTimePreviewModel;
}) {
  const row = useRef<HTMLDivElement>(null);
  const clock = useSyncExternalStore(state.time.subscribe, state.time.getSnapshot);
  const hours = String(Math.floor(clock.minute / 60)).padStart(2, '0');
  const minutes = String(clock.minute % 60).padStart(2, '0');
  const time = `${hours}:${minutes}`;
  const period = state.periods.find(([end]) => clock.minute < end)?.[1];
  const periodNames = Array.from(new Set(state.periods.map(([, name]) => name)));
  const sliderId = `${PREVIEW_ID}-time`;
  useRevealOnOpen(row, open);

  return (
    <div
      {...ref('dynamicTimeRow')}
      aria-label={state.panelLabel}
      className="x-nt-dynamic-time-preview"
      data-open={open}
      id={PREVIEW_ID}
      inert={!open}
      ref={row}
      role="group"
    >
      <div className="x-nt-dynamic-time-fold">
        <div className="x-nt-dynamic-time-controls">
          <output aria-label={clock.previewing ? state.previewLabel : state.localLabel} aria-live="off" htmlFor={sliderId}>
            <span className="x-nt-dynamic-time-clock">{time}</span>
            {/* Every period is laid out in one cell, so the slider keeps its width as the name changes. */}
            <span className="x-nt-dynamic-time-period">
              {periodNames.map((name) => (
                <span aria-hidden={name !== period} data-current={name === period} key={name}>{name}</span>
              ))}
            </span>
          </output>
          <div className="x-nt-range-slider-row">
            <RangeSlider
              aria-label={state.previewLabel}
              aria-valuetext={period ? `${time} · ${period}` : time}
              id={sliderId}
              max={MINUTES_PER_DAY - 1}
              min={0}
              onChange={(event) => onPreview(event.currentTarget.valueAsNumber)}
              style={{ '--x-range-slider-percent': `${clock.minute / (MINUTES_PER_DAY - 1) * 100}%` }}
              value={clock.minute}
            />
          </div>
          <span className="x-nt-dynamic-time-auto">
            <span aria-hidden="true">{state.autoLabel}</span>
            <Switch
              name="dynamicPreviewAuto"
              // Turning it off holds the time on screen until the slider moves.
              onChange={(checked) => onPreview(checked ? null : clock.minute)}
              toggle={{ checked: !clock.previewing, label: state.autoLabel }}
            />
          </span>
        </div>
      </div>
    </div>
  );
}
