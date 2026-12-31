import {
  DEFAULT_ACCOUNT_KEY,
  HISTORY_KEY,
  KNOWN_ACCOUNTS_KEY,
  MAX_SNAPSHOTS,
  NOTIFICATIONS_KEY,
  SCHEMA_VERSION,
  STORAGE_KEY,
  UI_STATE_KEY,
  type CrawlerUiState,
  type ScanSnapshot,
  type SerializedSnapshot,
} from './types';

const keyFor = (base: string, accountKey: string): string =>
  `${base}:${accountKey || DEFAULT_ACCOUNT_KEY}`;

let migrationPromise: Promise<void> | null = null;

const migrateLegacyKeys = async (): Promise<void> => {
  if (migrationPromise) return migrationPromise;
  migrationPromise = (async () => {
    try {
      const legacy = await browser.storage.local.get([
        STORAGE_KEY,
        UI_STATE_KEY,
        HISTORY_KEY,
      ]);
      const updates: Record<string, unknown> = {};
      const toRemove: string[] = [];

      if (legacy[STORAGE_KEY]) {
        const targetKey = keyFor(STORAGE_KEY, DEFAULT_ACCOUNT_KEY);
        const existing = await browser.storage.local.get(targetKey);
        if (!existing[targetKey]) updates[targetKey] = legacy[STORAGE_KEY];
        toRemove.push(STORAGE_KEY);
      }

      if (legacy[UI_STATE_KEY]) {
        const targetKey = keyFor(UI_STATE_KEY, DEFAULT_ACCOUNT_KEY);
        const existing = await browser.storage.local.get(targetKey);
        if (!existing[targetKey]) {
          updates[targetKey] = {
            ...(legacy[UI_STATE_KEY] as CrawlerUiState),
            accountKey: DEFAULT_ACCOUNT_KEY,
          };
        }
        toRemove.push(UI_STATE_KEY);
      }

      if (legacy[HISTORY_KEY]) {
        const targetKey = keyFor(HISTORY_KEY, DEFAULT_ACCOUNT_KEY);
        const existing = await browser.storage.local.get(targetKey);
        if (!existing[targetKey] && Array.isArray(legacy[HISTORY_KEY])) {
          const migrated: ScanSnapshot[] = [];
          for (const snap of legacy[HISTORY_KEY] as ScanSnapshot[]) {
            migrated.push(
              Object.assign({}, snap, {
                accountKey: snap.accountKey || DEFAULT_ACCOUNT_KEY,
              }),
            );
          }
          updates[targetKey] = migrated;
        }
        toRemove.push(HISTORY_KEY);
      }

      if (Object.keys(updates).length > 0) {
        await browser.storage.local.set(updates);
      }
      if (toRemove.length > 0) {
        await browser.storage.local.remove(toRemove);
      }
    } catch {
      // ignore migration errors
    }
  })();
  return migrationPromise;
};

export const Storage = {
  async getKnownAccounts(): Promise<string[]> {
    await migrateLegacyKeys();
    try {
      const result = await browser.storage.local.get(KNOWN_ACCOUNTS_KEY);
      const list = result[KNOWN_ACCOUNTS_KEY];
      if (!Array.isArray(list) || list.length === 0) {
        return [DEFAULT_ACCOUNT_KEY];
      }
      return Array.from(new Set([DEFAULT_ACCOUNT_KEY, ...(list as string[])]));
    } catch {
      return [DEFAULT_ACCOUNT_KEY];
    }
  },

  async registerAccount(accountKey: string): Promise<string[]> {
    const key = accountKey || DEFAULT_ACCOUNT_KEY;
    const existing = await Storage.getKnownAccounts();
    if (existing.includes(key)) return existing;
    const next = [...existing, key].toSorted();
    await browser.storage.local.set({ [KNOWN_ACCOUNTS_KEY]: next });
    return next;
  },

  async saveSnapshot(
    snapshot: SerializedSnapshot,
    accountKey = DEFAULT_ACCOUNT_KEY,
  ): Promise<boolean> {
    const storageKey = keyFor(STORAGE_KEY, accountKey);
    try {
      await browser.storage.local.set({ [storageKey]: snapshot });
      return true;
    } catch (err) {
      try {
        const compact: SerializedSnapshot = {
          ...snapshot,
          compacted: true,
          graph: snapshot.graph.map((n) => ({ ...n, items: [] })),
          globalItems: [],
        };
        await browser.storage.local.set({ [storageKey]: compact });
        console.warn('Storage limit reached; saved summary only.', err);
        return true;
      } catch (nestedErr) {
        console.warn('Could not save progress:', nestedErr);
        return false;
      }
    }
  },

  async loadSnapshot(
    accountKey = DEFAULT_ACCOUNT_KEY,
  ): Promise<SerializedSnapshot | null> {
    await migrateLegacyKeys();
    try {
      const storageKey = keyFor(STORAGE_KEY, accountKey);
      const result = await browser.storage.local.get(storageKey);
      const data = result[storageKey] as SerializedSnapshot | undefined;
      return data && data.version === SCHEMA_VERSION ? data : null;
    } catch (err) {
      console.warn('Could not restore saved progress:', err);
      return null;
    }
  },

  async clearAll(accountKey = DEFAULT_ACCOUNT_KEY): Promise<void> {
    await browser.storage.local.remove([
      keyFor(STORAGE_KEY, accountKey),
      keyFor(UI_STATE_KEY, accountKey),
    ]);
  },

  async saveUiState(
    state: CrawlerUiState,
    accountKey = state.accountKey || DEFAULT_ACCOUNT_KEY,
  ): Promise<void> {
    try {
      await browser.storage.local.set({
        [keyFor(UI_STATE_KEY, accountKey)]: state,
      });
    } catch {
      // ignore transient UI state write errors
    }
  },

  async loadUiState(
    accountKey = DEFAULT_ACCOUNT_KEY,
  ): Promise<CrawlerUiState | null> {
    await migrateLegacyKeys();
    try {
      const storageKey = keyFor(UI_STATE_KEY, accountKey);
      const result = await browser.storage.local.get(storageKey);
      return (result[storageKey] as CrawlerUiState | undefined) ?? null;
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

  async getHistory(
    accountKey = DEFAULT_ACCOUNT_KEY,
  ): Promise<ScanSnapshot[]> {
    await migrateLegacyKeys();
    try {
      const storageKey = keyFor(HISTORY_KEY, accountKey);
      const result = await browser.storage.local.get(storageKey);
      const list = result[storageKey];
      return Array.isArray(list) ? (list as ScanSnapshot[]) : [];
    } catch {
      return [];
    }
  },

  async saveHistorySnapshot(
    snapshot: ScanSnapshot,
    accountKey = snapshot.accountKey || DEFAULT_ACCOUNT_KEY,
  ): Promise<ScanSnapshot[]> {
    const existing = await Storage.getHistory(accountKey);
    const next = [snapshot, ...existing.filter((s) => s.id !== snapshot.id)].slice(
      0,
      MAX_SNAPSHOTS,
    );
    await browser.storage.local.set({
      [keyFor(HISTORY_KEY, accountKey)]: next,
    });
    return next;
  },

  async deleteHistorySnapshot(
    id: string,
    accountKey = DEFAULT_ACCOUNT_KEY,
  ): Promise<ScanSnapshot[]> {
    const existing = await Storage.getHistory(accountKey);
    const next = existing.filter((s) => s.id !== id);
    await browser.storage.local.set({
      [keyFor(HISTORY_KEY, accountKey)]: next,
    });
    return next;
  },

  async clearHistory(accountKey = DEFAULT_ACCOUNT_KEY): Promise<void> {
    await browser.storage.local.remove(keyFor(HISTORY_KEY, accountKey));
  },

  watchHistory(
    accountKey: string,
    callback: (history: ScanSnapshot[]) => void,
  ): () => void {
    const targetKey = keyFor(HISTORY_KEY, accountKey);
    const listener = (
      changes: Record<string, { newValue?: unknown }>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return;
      if (targetKey in changes) {
        const val = changes[targetKey]?.newValue;
        callback(Array.isArray(val) ? (val as ScanSnapshot[]) : []);
      }
    };
    browser.storage.onChanged.addListener(listener);
    return () => browser.storage.onChanged.removeListener(listener);
  },

  watchUiState(
    accountKey: string,
    callback: (state: CrawlerUiState | null) => void,
  ): () => void {
    const targetKey = keyFor(UI_STATE_KEY, accountKey);
    const listener = (
      changes: Record<string, { newValue?: unknown }>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return;
      if (targetKey in changes) {
        callback(
          (changes[targetKey]?.newValue as CrawlerUiState | undefined) ?? null,
        );
      }
    };
    browser.storage.onChanged.addListener(listener);
    return () => browser.storage.onChanged.removeListener(listener);
  },

  watchAnyUiState(
    callback: (state: CrawlerUiState | null, accountKey: string) => void,
  ): () => void {
    const prefix = `${UI_STATE_KEY}:`;
    const listener = (
      changes: Record<string, { newValue?: unknown }>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return;
      for (const [key, change] of Object.entries(changes)) {
        if (!key.startsWith(prefix)) continue;
        const accountKey = key.slice(prefix.length) || DEFAULT_ACCOUNT_KEY;
        callback(
          (change.newValue as CrawlerUiState | undefined) ?? null,
          accountKey,
        );
      }
    };
    browser.storage.onChanged.addListener(listener);
    return () => browser.storage.onChanged.removeListener(listener);
  },
};
