import { Storage } from '../lib/storage';
import { Phase, type CrawlerUiState } from '../lib/types';

const updateBadge = async (state: CrawlerUiState | null) => {
  if (!browser.action) return;

  if (!state || (!state.running && state.phase === Phase.IDLE)) {
    await browser.action.setBadgeText({ text: '' });
    return;
  }

  if (state.phase === Phase.SCANNING) {
    const text =
      state.summary.queueSize > 0 ? `${state.summary.queueSize}` : 'SCAN';
    await browser.action.setBadgeText({ text });
    await browser.action.setBadgeBackgroundColor({ color: '#1a73e8' });
    return;
  }

  if (state.phase === Phase.COOLDOWN) {
    await browser.action.setBadgeText({
      text: state.remainingSec > 0 ? `${state.remainingSec}s` : 'WAIT',
    });
    await browser.action.setBadgeBackgroundColor({ color: '#f9ab00' });
    return;
  }

  if (state.phase === Phase.HALTED) {
    await browser.action.setBadgeText({ text: 'DONE' });
    await browser.action.setBadgeBackgroundColor({ color: '#1e8e3e' });
  }
};

export default defineBackground(() => {
  if (browser.sidePanel?.setPanelBehavior) {
    browser.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch((err: unknown) => {
        console.warn('Failed to set sidePanel behavior:', err);
      });
  }

  void Storage.loadUiState().then(updateBadge);
  Storage.watchUiState((state) => {
    void updateBadge(state);
  });
});
