export const APP_VERSION =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';
export const STORAGE_KEY = 'gdrive-crawler-state';
export const UI_STATE_KEY = 'gdrive-crawler-ui-state';
export const NOTIFICATIONS_KEY = 'gdrive-crawler-notifications';
export const HISTORY_KEY = 'gdrive-crawler-history';
export const KNOWN_ACCOUNTS_KEY = 'gdrive-crawler-accounts';
export const DEFAULT_ACCOUNT_KEY = 'u0';
export const MAX_SNAPSHOTS = 20;
export const SCHEMA_VERSION = 1;
export const SAVE_INTERVAL_MS = 15_000;

export const Phase = {
  IDLE: 'IDLE',
  SCANNING: 'SCANNING',
  COOLDOWN: 'COOLDOWN',
  HALTED: 'HALTED',
} as const;
export type Phase = (typeof Phase)[keyof typeof Phase];

export const NodeStatus = {
  PENDING: 'PENDING',
  SCANNING: 'SCANNING',
  DONE: 'DONE',
} as const;
export type NodeStatus = (typeof NodeStatus)[keyof typeof NodeStatus];

export const NodeSource = {
  BREADCRUMB: 'breadcrumb',
  SCAN: 'scan',
  VISITED: 'visited',
} as const;
export type NodeSource = (typeof NodeSource)[keyof typeof NodeSource];

export const SOURCE_RANK: Record<NodeSource, number> = {
  [NodeSource.BREADCRUMB]: 0,
  [NodeSource.SCAN]: 1,
  [NodeSource.VISITED]: 2,
};

export const Strategy = {
  BFS: 'BFS',
  DFS: 'DFS',
} as const;
export type Strategy = (typeof Strategy)[keyof typeof Strategy];

export type SortDir = 'asc' | 'desc';
export type FolderSortKey = 'subtree' | 'direct' | 'name' | 'status';
export type FileSortKey = 'size' | 'name' | 'ext';

export interface SortOption<K extends string = string> {
  value: K;
  label: string;
}

export const DriveScope = {
  MY_DRIVE: 'my-drive',
  SHARED_WITH_ME: 'shared-with-me',
  SHARED_DRIVES: 'shared-drives',
  OTHER: 'other',
} as const;
export type DriveScope = (typeof DriveScope)[keyof typeof DriveScope];

export const DEFAULTS = {
  MIN_DELAY_SEC: 1,
  MAX_DELAY_SEC: 3,
  IDLE_LIMIT_TICKS: 2,
  TICK_INTERVAL_MS: 1000,
  COMPACT_THRESHOLD: 64,
  POST_NAVIGATE_MS: 800,
  BREADCRUMB_WAIT_MS: 200,
} as const;

export interface FolderNode {
  id: string;
  name: string;
  url: string;
  parentId: string | null;
  fallbackPath: string;
  items: Map<string, number>;
  itemCount: number;
  bytesTotal: number;
  status: NodeStatus;
  source: NodeSource;
  scope: DriveScope;
}

export interface SerializedNode {
  id: string;
  name: string;
  parentId: string | null;
  fallbackPath: string;
  url: string;
  status: NodeStatus;
  source: NodeSource;
  scope?: DriveScope;
  items: [string, number][];
  itemCount?: number;
  bytesTotal: number;
}

export interface DriveQuota {
  usedBytes: number;
  totalBytes: number;
  usedText: string;
  totalText: string;
}

export interface SerializedSnapshot {
  version: number;
  appVersion: string;
  strategy: Strategy;
  graph: SerializedNode[];
  queue: string[];
  visited: string[];
  globalItems: string[] | [string, number][];
  globalBytes: number;
  quota?: DriveQuota | null;
  savedAt: number;
  compacted?: boolean;
}

export interface UiFolderRow {
  id: string;
  name: string;
  parentId: string | null;
  path: string;
  url: string;
  status: NodeStatus;
  source: NodeSource;
  scope: DriveScope;
  displayStatus: string;
  itemsCount: number;
  rawBytes: number;
  directSize: string;
  subtreeBytes: number;
  subtreeSize: string;
  queuePos: number | null;
}

export interface UiQueueItem {
  rank: number;
  id: string;
  name: string;
  path: string;
  url: string;
}

export interface CrawlerUiState {
  accountKey: string;
  running: boolean;
  phase: Phase;
  strategy: Strategy;
  autoScroll: boolean;
  autoCrawl: boolean;
  memoryLight: boolean;
  minDelaySec: number;
  maxDelaySec: number;
  idleLimit: number;
  remainingSec: number;
  notice: string;
  activeFolder: {
    id: string;
    name: string;
    path: string;
    url: string;
  } | null;
  summary: {
    totalFolders: number;
    completedFolders: number;
    queueSize: number;
    totalUniqueItems: number;
    totalBytes: number;
    totalSize: string;
    totalSizeRaw: string;
  };
  quota?: DriveQuota | null;
  folders: UiFolderRow[];
  queue: UiQueueItem[];
  updatedAt: number;
}

export interface SnapshotFolderSummary {
  id: string;
  name: string;
  path: string;
  rawBytes: number;
  subtreeBytes: number;
  itemsCount: number;
  status: NodeStatus;
}

export interface ScanSnapshot {
  id: string;
  accountKey: string;
  createdAt: number;
  label: string;
  rootFolderId: string;
  rootFolderName: string;
  strategy: Strategy;
  totalFolders: number;
  completedFolders: number;
  totalUniqueItems: number;
  totalBytes: number;
  folders: SnapshotFolderSummary[];
}

export type CrawlerCommand =
  | { type: 'GET_STATE' }
  | { type: 'START' }
  | { type: 'STOP' }
  | { type: 'SKIP' }
  | { type: 'RESET' }
  | { type: 'RESCAN'; urlOrId: string }
  | { type: 'SET_STRATEGY'; strategy: Strategy }
  | { type: 'SET_SCROLL'; enabled: boolean }
  | { type: 'SET_CRAWL'; enabled: boolean }
  | { type: 'SET_MEMORY_LIGHT'; enabled: boolean }
  | { type: 'SET_DELAY'; minSec: number; maxSec: number }
  | { type: 'SET_IDLE_LIMIT'; seconds: number }
  | { type: 'QUEUE_REMOVE'; id: string }
  | { type: 'QUEUE_PRIORITIZE'; id: string }
  | { type: 'NAVIGATE'; url: string }
  | { type: 'EXPORT_CSV'; includeAncestors?: boolean; scope?: DriveScope }
  | { type: 'EXPORT_JSON'; includeAncestors?: boolean; scope?: DriveScope };

export interface CommandResponse {
  ok: boolean;
  error?: string;
  state?: CrawlerUiState;
  exportData?: {
    filename: string;
    mime: string;
    content: string;
  };
}

export const FileCategory = {
  VIDEO: 'video',
  IMAGE: 'image',
  AUDIO: 'audio',
  ARCHIVE: 'archive',
  DOCUMENT: 'document',
  CODE: 'code',
  OTHER: 'other',
} as const;
export type FileCategory = (typeof FileCategory)[keyof typeof FileCategory];

export interface FileRecord {
  key?: string;
  id: string;
  accountKey: string;
  folderId: string;
  name: string;
  ext: string;
  category: FileCategory;
  bytes: number;
  scope: DriveScope;
  updatedAt: number;
}

export interface CategoryStat {
  category: FileCategory;
  count: number;
  bytes: number;
}

export interface ExtensionStat {
  ext: string;
  category: FileCategory;
  count: number;
  bytes: number;
}

export interface CatalogQueryResult {
  totalFiles: number;
  totalBytes: number;
  filteredFiles: number;
  filteredBytes: number;
  categories: CategoryStat[];
  topExtensions: ExtensionStat[];
  files: FileRecord[];
}

export type CatalogMessage =
  | {
      type: 'CATALOG_UPSERT';
      accountKey: string;
      files: FileRecord[];
    }
  | {
      type: 'CATALOG_CLEAR';
      accountKey: string;
    };
