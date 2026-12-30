import { Storage } from '../lib/storage';
import { Phase, type CrawlerUiState } from '../lib/types';

const COMPLETION_NOTIFICATION_ID = 'gdrive-scan-complete';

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

const notifyScanComplete = async (state: CrawlerUiState) => {
  if (!browser.notifications) return;
  const enabled = await Storage.getNotificationsEnabled();
  if (!enabled) return;

  const { completedFolders, totalUniqueItems, totalSize } = state.summary;
  await browser.notifications.create(COMPLETION_NOTIFICATION_ID, {
    type: 'basic',
    iconUrl: browser.runtime.getURL('/icon/128.png'),
    title: 'Google Drive Scan Complete',
    message: `${completedFolders} folders · ${totalUniqueItems} unique items · ${totalSize}`,
  });
};

export default defineBackground(() => {
  if (browser.sidePanel?.setPanelBehavior) {
    browser.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch((err: unknown) => {
        console.warn('Failed to set sidePanel behavior:', err);
      });
  }

  if (browser.notifications?.onClicked) {
    browser.notifications.onClicked.addListener((notificationId) => {
      if (notificationId !== COMPLETION_NOTIFICATION_ID) return;
      void browser.notifications.clear(notificationId);
      void browser.tabs
        .query({ url: 'https://drive.google.com/*' })
        .then((tabs) => {
          const tab = tabs[0];
          if (tab?.id) {
            void browser.tabs.update(tab.id, { active: true });
            if (tab.windowId) {
              void browser.windows.update(tab.windowId, { focused: true });
            }
          }
        });
    });
  }

  let prevRunning = false;

  void Storage.loadUiState().then((initial) => {
    prevRunning = Boolean(initial?.running);
    void updateBadge(initial);
  });

  Storage.watchUiState((state) => {
    void updateBadge(state);

    const justCompleted =
      prevRunning &&
      state !== null &&
      state.phase === Phase.HALTED &&
      !state.running &&
      state.notice !== 'Paused by user.';

    prevRunning = Boolean(state?.running);

    if (justCompleted) {
      void notifyScanComplete(state);
    }
  });
});
