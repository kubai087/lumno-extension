// On a touch screen a finger that lands on a shortcut, group title or
// bookmark is usually scrolling the page, not picking the item up. One
// policy for every drag on the page:
//
//   A touch press only becomes a drag after it holds still for
//   TOUCH_DRAG_HOLD_MS. Moving more than TOUCH_DRAG_HOLD_SLOP_PX before
//   that gives the gesture back to the browser, which scrolls. Once the
//   hold is ready the page stops scrolling for that touch, so the drag
//   gets every move. Mouse and pen presses never wait.
//
// The draggable items leave `touch-action` alone so the browser can
// scroll from them; holding the page still is done by cancelling the
// touch's moves here instead.
const TOUCH_DRAG_HOLD_MS = 350;
const TOUCH_DRAG_HOLD_SLOP_PX = 8;
// Set on the held item while it is ready to drag, for the lifted look.
const TOUCH_DRAG_READY_ATTRIBUTE = 'data-touch-drag-ready';

// What a move of the pressed pointer means for its drag:
// 'drag'    the drag may follow its own start threshold (a mouse or pen, or a ready hold);
// 'wait'    a touch still holding: ignore the move;
// 'release' a touch that moved before its hold was ready: drop the press and let the page scroll.
type TouchDragMove = 'drag' | 'wait' | 'release';

interface TouchDragHoldOptions {
  documentObj?: Pick<Document, 'addEventListener'> | null;
  holdMs?: number;
  slopPx?: number;
  setTimer?: (callback: () => void, ms: number) => number;
  clearTimer?: (timerId: number) => void;
}

interface TouchHold {
  pointerId: number;
  startX: number;
  startY: number;
  element: Element | null;
  ready: boolean;
  timerId: number;
}

function createTouchDragHold(options?: TouchDragHoldOptions) {
  const opts = options || {};
  const documentObj = opts.documentObj !== undefined
    ? opts.documentObj
    : (typeof document !== 'undefined' ? document : null);
  const holdMs = opts.holdMs !== undefined && Number.isFinite(opts.holdMs) ? opts.holdMs : TOUCH_DRAG_HOLD_MS;
  const slopPx = opts.slopPx !== undefined && Number.isFinite(opts.slopPx) ? opts.slopPx : TOUCH_DRAG_HOLD_SLOP_PX;
  const setTimer = opts.setTimer || ((callback: () => void, ms: number) => window.setTimeout(callback, ms));
  const clearTimer = opts.clearTimer || ((timerId: number) => window.clearTimeout(timerId));
  let hold: TouchHold | null = null;

  // Listening from the start, and not passively, is what lets a ready hold
  // cancel its touch's moves: the browser decides at touchstart whether the
  // page may cancel them.
  if (documentObj && typeof documentObj.addEventListener === 'function') {
    documentObj.addEventListener('touchmove', (event: Event) => {
      if (hold && hold.ready && event.cancelable) {
        event.preventDefault();
      }
    }, { passive: false, capture: true });
  }

  function clear(): void {
    if (!hold) {
      return;
    }
    if (hold.timerId) {
      clearTimer(hold.timerId);
    }
    if (hold.element) {
      hold.element.removeAttribute(TOUCH_DRAG_READY_ATTRIBUTE);
    }
    hold = null;
  }

  // A press that may become a drag of `element`. Only touch presses wait.
  function press(event: Pick<PointerEvent, 'pointerId' | 'pointerType' | 'clientX' | 'clientY'>, element?: Element | null): void {
    clear();
    if (event.pointerType !== 'touch') {
      return;
    }
    const next: TouchHold = {
      pointerId: event.pointerId,
      startX: Number(event.clientX),
      startY: Number(event.clientY),
      element: element || null,
      ready: false,
      timerId: 0
    };
    next.timerId = setTimer(() => {
      if (hold !== next) {
        return;
      }
      next.timerId = 0;
      next.ready = true;
      if (next.element) {
        next.element.setAttribute(TOUCH_DRAG_READY_ATTRIBUTE, 'true');
      }
    }, holdMs);
    hold = next;
  }

  function move(event: Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY'>): TouchDragMove {
    if (!hold || hold.pointerId !== event.pointerId || hold.ready) {
      return 'drag';
    }
    const distance = Math.hypot(Number(event.clientX) - hold.startX, Number(event.clientY) - hold.startY);
    if (distance <= slopPx) {
      return 'wait';
    }
    clear();
    return 'release';
  }

  // The press ended, as a drag or not.
  function release(pointerId?: number): void {
    if (hold && (pointerId === undefined || hold.pointerId === pointerId)) {
      clear();
    }
  }

  function isReady(): boolean {
    return Boolean(hold && hold.ready);
  }

  return {
    press,
    move,
    release,
    isReady
  };
}

type TouchDragHold = ReturnType<typeof createTouchDragHold>;

let sharedHold: TouchDragHold | null = null;
function getTouchDragHold(): TouchDragHold {
  if (!sharedHold) {
    sharedHold = createTouchDragHold();
  }
  return sharedHold;
}

export {
  TOUCH_DRAG_HOLD_MS,
  TOUCH_DRAG_HOLD_SLOP_PX,
  TOUCH_DRAG_READY_ATTRIBUTE,
  createTouchDragHold,
  getTouchDragHold
};
export type { TouchDragHold, TouchDragMove };
