// Sets <html data-lumno-icons="remix|kubai-line"> from the stored icon style
// and keeps it current. assets/kubai-icons/line.css draws the Kubai line
// icons in place of the Remix glyphs under "kubai-line".
import { getContextSettingsStore } from '../platform/settings-store';
import { ICON_STYLE_ATTRIBUTE, iconStyle } from '../domain/settings/appearance';

(function() {
  const root = document.documentElement;
  const settingsStore = getContextSettingsStore(chrome);

  function applyIconStyle(): void {
    root.setAttribute(ICON_STYLE_ATTRIBUTE, settingsStore.get(iconStyle));
  }

  // The default until storage answers, so the first paint is in its style.
  applyIconStyle();
  void settingsStore.include(iconStyle).then(applyIconStyle);
  settingsStore.subscribe(iconStyle, applyIconStyle);
})();
