// The overlay's startup order once its panel is in the page: the input the
// opening carried goes back in once the settings are read and the chosen
// search engine's tag is in place (with nothing to put back, the open tabs
// show once the language is in too), and the panel is revealed once its
// stylesheets, its settings and that tag are applied. A step that fails
// holds back neither chain.

// What the style gate answered; null when it failed.
interface StyleGateAnswer {
  ok: boolean;
}

interface OverlayStartupPlan {
  settingsLoaded: Promise<unknown>;
  languageReady: Promise<unknown>;
  styleGate: Promise<StyleGateAnswer>;
  settingsApplied: Promise<unknown>;
  // Puts the chosen search engine's tag in the field, when one is chosen.
  prefillSearchEngine(): Promise<unknown>;
  // Puts the opening's input in the field: 'placed', 'empty' with none to
  // put, or 'closed' when the panel has gone.
  placeInitialInput(): 'placed' | 'empty' | 'closed';
  showOpenTabs(): void;
  reveal(styleGate: StyleGateAnswer | null): void;
}

function runOverlayStartup(plan: OverlayStartupPlan): Promise<void> {
  const prefilled = plan.settingsLoaded.then(() => plan.prefillSearchEngine()).catch(() => {});
  const input = prefilled.then(() => {
    if (plan.placeInitialInput() !== 'empty') {
      return undefined;
    }
    return plan.languageReady.catch(() => {}).then(() => plan.showOpenTabs());
  }).catch(() => {});
  const shown = Promise.all([
    plan.styleGate.catch(() => null),
    plan.settingsApplied.catch(() => {}),
    prefilled
  ]).then(([styleGate]) => plan.reveal(styleGate));
  return Promise.all([input, shown]).then(() => {});
}

export { runOverlayStartup };
export type { OverlayStartupPlan, StyleGateAnswer };
