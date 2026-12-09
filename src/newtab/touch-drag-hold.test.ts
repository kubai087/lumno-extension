import { describe, expect, it } from 'vitest';
import {
  TOUCH_DRAG_HOLD_MS,
  TOUCH_DRAG_HOLD_SLOP_PX,
  TOUCH_DRAG_READY_ATTRIBUTE,
  createTouchDragHold
} from './touch-drag-hold';

// A touch press on a draggable item scrolls the page unless it holds still
// first; mouse and pen presses drag at once.
function setUp() {
  const target = new EventTarget();
  const timers = new Map<number, () => void>();
  let nextTimer = 1;
  const hold = createTouchDragHold({
    documentObj: { addEventListener: target.addEventListener.bind(target) },
    setTimer: (callback) => {
      const id = nextTimer++;
      timers.set(id, callback);
      return id;
    },
    clearTimer: (id) => {
      timers.delete(id);
    }
  });
  const element = document.createElement('div');
  const press = (pointerType: string, pointerId = 1) =>
    hold.press({ pointerId, pointerType, clientX: 100, clientY: 100 }, element);
  const at = (dx: number, dy: number, pointerId = 1) => ({ pointerId, clientX: 100 + dx, clientY: 100 + dy });
  // Runs the pending hold timer, as if the finger stayed down for the hold.
  const elapse = () => {
    const pending = Array.from(timers.values());
    timers.clear();
    pending.forEach((callback) => callback());
  };
  const touchMove = () => {
    const event = new Event('touchmove', { cancelable: true });
    target.dispatchEvent(event);
    return event;
  };
  return { hold, element, press, at, elapse, touchMove, timers };
}

describe('touch drag hold', () => {
  it('waits 350ms and allows 8px of drift', () => {
    expect(TOUCH_DRAG_HOLD_MS).toBe(350);
    expect(TOUCH_DRAG_HOLD_SLOP_PX).toBe(8);
  });

  it('lets a mouse or pen press drag at once', () => {
    const { hold, press, at, timers } = setUp();
    press('mouse');
    expect(timers.size).toBe(0);
    expect(hold.move(at(40, 0))).toBe('drag');
    press('pen');
    expect(hold.move(at(0, 40))).toBe('drag');
  });

  it('gives a touch that moves before its hold back to the page', () => {
    const { hold, press, at, touchMove } = setUp();
    press('touch');
    expect(hold.move(at(3, 4))).toBe('wait');
    expect(touchMove().defaultPrevented).toBe(false);
    expect(hold.move(at(0, 30))).toBe('release');
    // The press is over: a later move is no longer held back.
    expect(hold.move(at(0, 60))).toBe('drag');
    expect(touchMove().defaultPrevented).toBe(false);
  });

  it('lets a touch drag once it has held still, and stops the page scrolling', () => {
    const { hold, element, press, at, elapse, touchMove } = setUp();
    press('touch');
    elapse();
    expect(hold.isReady()).toBe(true);
    expect(element.getAttribute(TOUCH_DRAG_READY_ATTRIBUTE)).toBe('true');
    expect(touchMove().defaultPrevented).toBe(true);
    expect(hold.move(at(0, 60))).toBe('drag');

    hold.release(1);
    expect(hold.isReady()).toBe(false);
    expect(element.hasAttribute(TOUCH_DRAG_READY_ATTRIBUTE)).toBe(false);
    expect(touchMove().defaultPrevented).toBe(false);
  });

  it('cancels the hold timer when the press ends early', () => {
    const { hold, element, press, elapse, timers } = setUp();
    press('touch');
    hold.release(1);
    expect(timers.size).toBe(0);
    elapse();
    expect(hold.isReady()).toBe(false);
    expect(element.hasAttribute(TOUCH_DRAG_READY_ATTRIBUTE)).toBe(false);
  });

  it('ignores other pointers and a release of another pointer', () => {
    const { hold, press, at, elapse } = setUp();
    press('touch', 1);
    expect(hold.move(at(0, 60, 2))).toBe('drag');
    hold.release(2);
    elapse();
    expect(hold.isReady()).toBe(true);
  });
});
