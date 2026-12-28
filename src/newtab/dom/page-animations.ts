// The page's running animations and transitions, and bringing them to their
// end at once.

// Those that end on their own; endless ones, such as the wallpaper scenes',
// are left out.
function getEndingAnimations(): Animation[] {
  if (typeof document.getAnimations !== 'function') {
    return [];
  }
  return document.getAnimations().filter((animation) => (
    animation.playState === 'running' &&
    animation.effect !== null &&
    Number.isFinite(Number(animation.effect.getComputedTiming().endTime))
  ));
}

function finishAnimations(animations: readonly Animation[]): void {
  animations.forEach((animation) => {
    // One that ended or was cancelled since would play again.
    if (animation.playState === 'running') {
      animation.finish();
    }
  });
}

export { finishAnimations, getEndingAnimations };
