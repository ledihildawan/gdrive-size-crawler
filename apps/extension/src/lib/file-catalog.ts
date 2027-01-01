import type {
  CatalogQueryResult,
  CategoryStat,
  DriveScope,
  ExtensionStat,
  FileCategory,
  FileRecord,
  FileSortKey,
  SortDir,
} from './types';
import { compareFileRecords } from './utils';

const DB_NAME = 'gdrive-size-crawler-catalog';
const DB_VERSION = 1;
const STORE_NAME = 'files';
const INDEX_ACCOUNT = 'by_account';
const INDEX_ACCOUNT_BYTES = 'by_account_bytes';

let dbPromise: Promise<IDBDatabase> | null = null;

const openCatalogDb = (): Promise<IDBDatabase> => {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is not available.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.addEventListener('upgradeneeded', () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        store.createIndex(INDEX_ACCOUNT, 'accountKey', { unique: false });
        store.createIndex(INDEX_ACCOUNT_BYTES, ['accountKey', 'bytes'], {
          unique: false,
        });
      }
    });

    req.addEventListener('success', () => {
      const db = req.result;
      db.addEventListener('versionchange', () => {
        db.close();
        dbPromise = null;
      });
      resolve(db);
    });

    req.addEventListener('error', () => {
      dbPromise = null;
      reject(req.error ?? new Error('Failed to open IndexedDB.'));
    });
  });

  return dbPromise;
};

export interface CatalogQueryOptions {
  scope?: DriveScope | 'all';
  category?: FileCategory | 'all';
  ext?: string | 'all';
  query?: string;
  limit?: number;
  sortBy?: FileSortKey;
  sortDir?: SortDir;
}

export const FileCatalog = {
  async upsertBatch(
    accountKey: string,
    records: FileRecord[],
  ): Promise<void> {
    if (records.length === 0) return;
    const db = await openCatalogDb();

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);

      for (const rec of records) {
        const entry: FileRecord = {
          ...rec,
          accountKey,
          key: `${accountKey}:${rec.id}`,
        };
        store.put(entry);
      }

      tx.addEventListener('complete', () => resolve());
      tx.addEventListener('error', () =>
        reject(tx.error ?? new Error('IndexedDB upsertBatch failed.')),
      );
    });
  },

  async clearAccount(accountKey: string): Promise<void> {
    const db = await openCatalogDb();

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index(INDEX_ACCOUNT);
      const req = index.openCursor(IDBKeyRange.only(accountKey));

      req.addEventListener('success', () => {
        const cursor = req.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      });

      tx.addEventListener('complete', () => resolve());
      tx.addEventListener('error', () =>
        reject(tx.error ?? new Error('IndexedDB clearAccount failed.')),
      );
    });
  },

  async queryAccount(
    accountKey: string,
    options: CatalogQueryOptions = {},
  ): Promise<CatalogQueryResult> {
    const scopeFilter = options.scope ?? 'all';
    const categoryFilter = options.category ?? 'all';
    const extFilter = options.ext ?? 'all';
    const query = (options.query ?? '').trim().toLowerCase();
    const limit = Math.max(1, options.limit ?? 50);
    const sortBy = options.sortBy ?? 'size';
    const sortDir = options.sortDir ?? 'desc';
    const useIndexOrder = sortBy === 'size' && sortDir === 'desc';

    const db = await openCatalogDb();

    return new Promise<CatalogQueryResult>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const index = tx.objectStore(STORE_NAME).index(INDEX_ACCOUNT_BYTES);
      const range = IDBKeyRange.bound(
        [accountKey, 0],
        [accountKey, Number.MAX_SAFE_INTEGER],
      );
      const req = index.openCursor(range, 'prev');

      let totalFiles = 0;
      let totalBytes = 0;
      let filteredFiles = 0;
      let filteredBytes = 0;

      const categoryMap = new Map<FileCategory, CategoryStat>();
      const extMap = new Map<string, ExtensionStat>();
      const files: FileRecord[] = [];

      req.addEventListener('success', () => {
        const cursor = req.result;
        if (!cursor) return;

        const rec = cursor.value as FileRecord;
        if (scopeFilter !== 'all' && rec.scope !== scopeFilter) {
          cursor.continue();
          return;
        }

        totalFiles++;
        totalBytes += rec.bytes;

        const catStat = categoryMap.get(rec.category) ?? {
          category: rec.category,
          count: 0,
          bytes: 0,
        };
        catStat.count++;
        catStat.bytes += rec.bytes;
        categoryMap.set(rec.category, catStat);

        const extKey = rec.ext || '(none)';
        const extStat = extMap.get(extKey) ?? {
          ext: extKey,
          category: rec.category,
          count: 0,
          bytes: 0,
        };
        extStat.count++;
        extStat.bytes += rec.bytes;
        extMap.set(extKey, extStat);

        const matchesCategory =
          categoryFilter === 'all' || rec.category === categoryFilter;
        const matchesExt =
          extFilter === 'all' || (rec.ext || '(none)') === extFilter;
        const matchesQuery =
          !query ||
          rec.name.toLowerCase().includes(query) ||
          rec.ext.toLowerCase().includes(query);

        if (matchesCategory && matchesExt && matchesQuery) {
          filteredFiles++;
          filteredBytes += rec.bytes;
          if (!useIndexOrder || files.length < limit) {
            files.push(rec);
          }
        }

        cursor.continue();
      });

      tx.addEventListener('complete', () => {
        const categories = Array.from(categoryMap.values()).toSorted(
          (a, b) => b.bytes - a.bytes,
        );
        const topExtensions = Array.from(extMap.values())
          .toSorted((a, b) => b.bytes - a.bytes)
          .slice(0, 12);

        const sortedFiles = useIndexOrder
          ? files
          : files
              .toSorted((a, b) => compareFileRecords(a, b, sortBy, sortDir))
              .slice(0, limit);

        resolve({
          totalFiles,
          totalBytes,
          filteredFiles,
          filteredBytes,
          categories,
          topExtensions,
          files: sortedFiles,
        });
      });

      tx.addEventListener('error', () =>
        reject(tx.error ?? new Error('IndexedDB queryAccount failed.')),
      );
    });
  },
};
