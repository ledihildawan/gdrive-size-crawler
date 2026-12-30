import {
  NOTIFICATIONS_KEY,
  SCHEMA_VERSION,
  STORAGE_KEY,
  UI_STATE_KEY,
  type CrawlerUiState,
  type SerializedSnapshot,
} from './types';

export const Storage = {
  async saveSnapshot(snapshot: SerializedSnapshot): Promise<boolean> {
    try {
      await browser.storage.local.set({ [STORAGE_KEY]: snapshot });
      return true;
    } catch (err) {
      try {
        const compact: SerializedSnapshot = {
          ...snapshot,
          compacted: true,
          graph: snapshot.graph.map((n) => ({ ...n, items: [] })),
          globalItems: [],
        };
        await browser.storage.local.set({ [STORAGE_KEY]: compact });
        console.warn('Storage limit reached; saved summary only.', err);
        return true;
      } catch (nestedErr) {
        console.warn('Could not save progress:', nestedErr);
        return false;
      }
    }
  },

  async loadSnapshot(): Promise<SerializedSnapshot | null> {
    try {
      const result = await browser.storage.local.get(STORAGE_KEY);
      const data = result[STORAGE_KEY] as SerializedSnapshot | undefined;
      return data && data.version === SCHEMA_VERSION ? data : null;
    } catch (err) {
      console.warn('Could not restore saved progress:', err);
      return null;
    }
  },

  async clearAll(): Promise<void> {
    await browser.storage.local.remove([STORAGE_KEY, UI_STATE_KEY]);
  },

  async saveUiState(state: CrawlerUiState): Promise<void> {
    try {
      await browser.storage.local.set({ [UI_STATE_KEY]: state });
    } catch {
      // ignore transient UI state write errors
    }
  },

  async loadUiState(): Promise<CrawlerUiState | null> {
    try {
      const result = await browser.storage.local.get(UI_STATE_KEY);
      return (result[UI_STATE_KEY] as CrawlerUiState | undefined) ?? null;
    } catch {
      return null;
    }
  },

  async getNotificationsEnabled(): Promise<boolean> {
    try {
      const result = await browser.storage.local.get(NOTIFICATIONS_KEY);
      return result[NOTIFICATIONS_KEY] !== false;
    } catch {
      return true;
    }
  },

  async setNotificationsEnabled(enabled: boolean): Promise<void> {
    await browser.storage.local.set({ [NOTIFICATIONS_KEY]: Boolean(enabled) });
  },

  watchUiState(callback: (state: CrawlerUiState | null) => void): () => void {
    const listener = (
      changes: Record<string, { newValue?: unknown }>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return;
      if (UI_STATE_KEY in changes) {
        callback((changes[UI_STATE_KEY].newValue as CrawlerUiState | undefined) ?? null);
      }
    };
    browser.storage.onChanged.addListener(listener);
    return () => browser.storage.onChanged.removeListener(listener);
  },
};
