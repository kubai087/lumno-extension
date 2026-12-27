import { describe, expect } from 'vitest';
import { isRecord } from './driver/cdp';
import { defineFlows, delay } from './flow';

const flow = defineFlows();

// The start of the page's script: names what still plays towards an end. The
// search box's answer to the press, the hints that open once the entry is
// over and controls taking the wallpaper's colors are not part of it.
const READ_ENTRY_MOTION = `const readEntryMotion = () => document.getAnimations()
  .filter((animation) => animation.playState === 'running' &&
    Number.isFinite(Number(animation.effect.getComputedTiming().endTime)))
  .filter((animation) => !animation.effect.target.closest('.x-lumno-feature-hint'))
  .map((animation) => (animation.animationName || animation.transitionProperty || 'script') +
    ' ' + (animation.effect.target.className || animation.effect.target.id))
  .filter((name) => !/^_x_nt_search_focus_press|^box-shadow x-lumno-search-entry|^(background-|border-[a-z]+-)?color /.test(name));`;

function readNames(value: unknown, key: string): string[] {
  const names = isRecord(value) ? value[key] : null;
  return Array.isArray(names) ? names.map(String) : [];
}

describe('the New Tab entry', () => {
  flow('ends at one click, with everything in place from then on', async ({ browser }) => {
    const page = await browser.openPage(browser.extensionUrl('manifest.json'));
    await browser.cdp.send('Page.bringToFront', {}, page.sessionId);
    // Holds the page in its entry (its 260 ms timers and its animations), so
    // that the click always lands in it, and notes what plays before the
    // click and in the frames after it.
    await browser.cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => {
        ${READ_ENTRY_MOTION}
        const startTimer = window.setTimeout.bind(window);
        window.setTimeout = (run, delay, ...args) => startTimer(run, delay === 260 ? 10000 : delay, ...args);
        const watch = () => {
          if (document.body?.dataset.ntEnter !== 'run') {
            requestAnimationFrame(watch);
            return;
          }
          const held = document.getAnimations();
          held.forEach((animation) => { animation.playbackRate = 0.01; });
          window.__entry = { before: readEntryMotion(), after: [], frames: 0 };
          window.addEventListener('pointerdown', () => {
            held.forEach((animation) => { animation.playbackRate = 1; });
          }, { capture: true, once: true });
          window.addEventListener('pointerdown', () => {
            window.__entry.enter = document.body.dataset.ntEnter;
            const note = () => {
              window.__entry.after.push(...readEntryMotion());
              window.__entry.frames += 1;
              if (window.__entry.frames < 20) requestAnimationFrame(note);
            };
            note();
          }, { once: true });
        };
        requestAnimationFrame(watch);
      })();`
    }, page.sessionId);
    await browser.cdp.send('Page.navigate', { url: browser.extensionUrl('newtab.html') }, page.sessionId);
    await delay(200);
    await page.waitFor('Boolean(window.__entry)', { message: 'the entry did not run' });
    await page.click(8, 300);

    const entry = await page.waitFor('window.__entry.frames >= 20 && window.__entry', { message: 'the click was not seen' });
    expect(readNames(entry, 'before')).toEqual(expect.arrayContaining([expect.stringContaining('_x_lumno_search_entry')]));
    expect(entry).toMatchObject({ enter: 'done' });
    expect([...new Set(readNames(entry, 'after'))].join(', ')).toBe('');
  });
});
