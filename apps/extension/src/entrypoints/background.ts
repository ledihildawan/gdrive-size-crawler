import { FileCatalog } from '../lib/file-catalog';
import { Storage } from '../lib/storage';
import { Phase, type CatalogMessage, type CrawlerUiState } from '../lib/types';
import { formatAccountLabel } from '../lib/utils';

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
  const accountLabel = formatAccountLabel(state.accountKey);
  await browser.notifications.create(COMPLETION_NOTIFICATION_ID, {
    type: 'basic',
    iconUrl: browser.runtime.getURL('/icon/128.png'),
    title: `Google Drive Scan Complete (${accountLabel})`,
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

  if (browser.runtime?.onMessage) {
    browser.runtime.onMessage.addListener((msg: unknown) => {
      const m = msg as CatalogMessage | undefined;
      if (!m || typeof m !== 'object') return false;
      if (m.type === 'CATALOG_UPSERT' && Array.isArray(m.files)) {
        void FileCatalog.upsertBatch(m.accountKey, m.files).catch((err: unknown) => {
          console.warn('FileCatalog upsert failed:', err);
        });
        return false;
      }
      if (m.type === 'CATALOG_CLEAR' && typeof m.accountKey === 'string') {
        void FileCatalog.clearAccount(m.accountKey).catch((err: unknown) => {
          console.warn('FileCatalog clear failed:', err);
        });
        return false;
      }
      return false;
    });
  }

  const prevRunningByAccount = new Map<string, boolean>();

  void Storage.getKnownAccounts().then(async (accounts) => {
    const states = await Promise.all(
      accounts.map(async (acc) => [acc, await Storage.loadUiState(acc)] as const),
    );
    for (const [acc, initial] of states) {
      prevRunningByAccount.set(acc, Boolean(initial?.running));
      if (acc === 'u0') void updateBadge(initial);
    }
  });

  Storage.watchAnyUiState((state, accountKey) => {
    void updateBadge(state);

    const prevRunning = prevRunningByAccount.get(accountKey) ?? false;
    const justCompleted =
      prevRunning &&
      state !== null &&
      state.phase === Phase.HALTED &&
      !state.running &&
      state.notice !== 'Paused by user.';

    prevRunningByAccount.set(accountKey, Boolean(state?.running));

    if (justCompleted) {
      void notifyScanComplete(state);
    }
  });
});
