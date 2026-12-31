import { FolderTree } from './folder-tree';
import {
  APP_VERSION,
  NodeSource,
  NodeStatus,
  SCHEMA_VERSION,
  Strategy,
  type CrawlerUiState,
  type DriveScope,
  type ScanSnapshot,
  type SerializedSnapshot,
  type SnapshotFolderSummary,
} from './types';
import { escapeCsv, hashText, SizeCodec } from './utils';

export interface ExportFolderRecord {
  id: string;
  name: string;
  parentId: string | null;
  children: string[];
  path: string;
  url: string;
  source: NodeSource;
  status: NodeStatus;
  scope: DriveScope;
  uniqueItems: number;
  directSize: string;
  subtreeSize: string;
  rawBytes: number;
  subtreeBytes: number;
}

export interface ExportPayload {
  appVersion: string;
  version: number;
  strategy: Strategy;
  folders: ExportFolderRecord[];
  pendingQueue: string[];
  summary: {
    totalFolders: number;
    completedFolders: number;
    totalUniqueItems: number;
    totalSize: string;
    rawBytes: number;
  };
}

export interface ExportOptions {
  includeAncestors?: boolean;
  scope?: DriveScope;
}

export interface FolderDiffRow {
  id: string;
  name: string;
  path: string;
  previousBytes: number;
  currentBytes: number;
  deltaBytes: number;
  changeType: 'increased' | 'decreased' | 'unchanged' | 'new' | 'removed';
}

export const buildExportPayload = ({
  tree,
  pendingQueue,
  strategy,
  totalUniqueItems,
  globalBytes,
  appVersion = APP_VERSION,
  version = SCHEMA_VERSION,
  options = {},
}: {
  tree: FolderTree;
  pendingQueue: string[];
  strategy: Strategy;
  totalUniqueItems: number;
  globalBytes: number;
  appVersion?: string;
  version?: number;
  options?: ExportOptions;
}): ExportPayload => {
  const { includeAncestors = false, scope } = options;
  const totals = tree.subtreeTotals();

  const entries = tree
    .values()
    .filter(
      (node) =>
        (!scope || node.scope === scope) &&
        (includeAncestors ||
          node.source !== NodeSource.BREADCRUMB ||
          node.itemCount > 0 ||
          node.items.size > 0),
    )
    .map((node) => ({
      node,
      path: tree.resolvePath(node.id),
      subtreeBytes: totals.get(node.id) ?? node.bytesTotal,
    }))
    .toSorted((a, b) => a.path.localeCompare(b.path));

  const folders: ExportFolderRecord[] = entries.map(
    ({ node, path, subtreeBytes }) => ({
      id: node.id,
      name: node.name,
      parentId: node.parentId,
      children: tree.childrenOf(node.id),
      path,
      url: node.url,
      source: node.source,
      status: node.status,
      scope: node.scope,
      uniqueItems: Math.max(node.itemCount, node.items.size),
      directSize: SizeCodec.humanize(node.bytesTotal),
      subtreeSize: SizeCodec.humanize(subtreeBytes),
      rawBytes: node.bytesTotal,
      subtreeBytes,
    }),
  );

  const scopedBytes = scope
    ? folders.reduce((sum, f) => sum + f.rawBytes, 0)
    : globalBytes;
  const scopedItems = scope
    ? folders.reduce((sum, f) => sum + f.uniqueItems, 0)
    : totalUniqueItems;

  return {
    appVersion,
    version,
    strategy,
    folders,
    pendingQueue,
    summary: {
      totalFolders: folders.length,
      completedFolders: folders.filter((f) => f.status === NodeStatus.DONE)
        .length,
      totalUniqueItems: scopedItems,
      totalSize: SizeCodec.humanize(scopedBytes),
      rawBytes: scopedBytes,
    },
  };
};

export const buildExportPayloadFromSnapshot = (
  snapshot: SerializedSnapshot,
  options: ExportOptions = {},
): ExportPayload => {
  const tree = new FolderTree();
  tree.load(snapshot.graph || []);

  return buildExportPayload({
    tree,
    pendingQueue: snapshot.queue || [],
    strategy:
      snapshot.strategy === Strategy.DFS ? Strategy.DFS : Strategy.BFS,
    totalUniqueItems: snapshot.globalItems?.length ?? 0,
    globalBytes: Number(snapshot.globalBytes) || 0,
    appVersion: snapshot.appVersion || APP_VERSION,
    version: snapshot.version || SCHEMA_VERSION,
    options,
  });
};

export const buildExportPayloadFromUiState = (
  uiState: CrawlerUiState,
  options: ExportOptions = {},
): ExportPayload => {
  const { scope } = options;
  const sourceFolders = scope
    ? uiState.folders.filter((f) => f.scope === scope)
    : uiState.folders;
  const folders: ExportFolderRecord[] = sourceFolders.map((f) => ({
    id: f.id,
    name: f.name,
    parentId: f.parentId,
    children: [],
    path: f.path,
    url: f.url,
    source: f.source,
    status: f.status,
    scope: f.scope,
    uniqueItems: f.itemsCount,
    directSize: f.directSize,
    subtreeSize: f.subtreeSize,
    rawBytes: f.rawBytes,
    subtreeBytes: f.subtreeBytes,
  }));

  const rawBytes = scope
    ? folders.reduce((sum, f) => sum + f.rawBytes, 0)
    : uiState.summary.totalBytes;
  const uniqueItems = scope
    ? folders.reduce((sum, f) => sum + f.uniqueItems, 0)
    : uiState.summary.totalUniqueItems;

  return {
    appVersion: APP_VERSION,
    version: SCHEMA_VERSION,
    strategy: uiState.strategy,
    folders,
    pendingQueue: uiState.queue.map((q) => q.id),
    summary: {
      totalFolders: folders.length,
      completedFolders: folders.filter((f) => f.status === NodeStatus.DONE)
        .length,
      totalUniqueItems: uniqueItems,
      totalSize: SizeCodec.humanize(rawBytes),
      rawBytes,
    },
  };
};

export const formatExportJSON = (payload: ExportPayload): string =>
  JSON.stringify(payload, null, 2);

export const formatExportCSV = (payload: ExportPayload): string => {
  if (payload.folders.length === 0) return '';

  const headers = [
    'path',
    'name',
    'id',
    'parentId',
    'source',
    'status',
    'scope',
    'uniqueItems',
    'rawBytes',
    'directSize',
    'subtreeBytes',
    'subtreeSize',
    'url',
  ] as const;

  return [
    headers.join(','),
    ...payload.folders.map((row) =>
      headers.map((h) => escapeCsv(row[h])).join(','),
    ),
  ].join('\n');
};

export const createScanSnapshotFromUiState = (
  uiState: CrawlerUiState,
  customLabel?: string,
): ScanSnapshot => {
  const now = Date.now();
  const rootFolderId = uiState.activeFolder?.id ?? 'root';
  const rootFolderName = uiState.activeFolder?.name ?? 'Google Drive';

  return {
    id: `${now}-${hashText(`${uiState.accountKey}|${rootFolderId}|${uiState.summary.totalBytes}|${uiState.folders.length}`)}`,
    accountKey: uiState.accountKey,
    createdAt: now,
    label: customLabel?.trim() || rootFolderName,
    rootFolderId,
    rootFolderName,
    strategy: uiState.strategy,
    totalFolders: uiState.summary.totalFolders,
    completedFolders: uiState.summary.completedFolders,
    totalUniqueItems: uiState.summary.totalUniqueItems,
    totalBytes: uiState.summary.totalBytes,
    folders: uiState.folders.map((f) => ({
      id: f.id,
      name: f.name,
      path: f.path,
      rawBytes: f.rawBytes,
      subtreeBytes: f.subtreeBytes,
      itemsCount: f.itemsCount,
      status: f.status,
    })),
  };
};

export const compareSnapshots = (
  baseline: ScanSnapshot,
  currentFolders: SnapshotFolderSummary[],
): FolderDiffRow[] => {
  const prevMap = new Map<string, SnapshotFolderSummary>();
  for (const f of baseline.folders) {
    prevMap.set(f.id, f);
  }

  const currMap = new Map<string, SnapshotFolderSummary>();
  for (const f of currentFolders) {
    currMap.set(f.id, f);
  }

  const diffs: FolderDiffRow[] = [];

  for (const [id, curr] of currMap) {
    const prev = prevMap.get(id);
    if (!prev) {
      diffs.push({
        id,
        name: curr.name,
        path: curr.path,
        previousBytes: 0,
        currentBytes: curr.subtreeBytes,
        deltaBytes: curr.subtreeBytes,
        changeType: 'new',
      });
      continue;
    }

    const delta = curr.subtreeBytes - prev.subtreeBytes;
    diffs.push({
      id,
      name: curr.name,
      path: curr.path,
      previousBytes: prev.subtreeBytes,
      currentBytes: curr.subtreeBytes,
      deltaBytes: delta,
      changeType:
        delta > 0 ? 'increased' : delta < 0 ? 'decreased' : 'unchanged',
    });
  }

  for (const [id, prev] of prevMap) {
    if (!currMap.has(id)) {
      diffs.push({
        id,
        name: prev.name,
        path: prev.path,
        previousBytes: prev.subtreeBytes,
        currentBytes: 0,
        deltaBytes: -prev.subtreeBytes,
        changeType: 'removed',
      });
    }
  }

  return diffs.toSorted((a, b) => Math.abs(b.deltaBytes) - Math.abs(a.deltaBytes));
};

export const formatDeltaBytes = (deltaBytes: number): string => {
  if (deltaBytes === 0) return '0 B';
  const sign = deltaBytes > 0 ? '+' : '-';
  return `${sign}${SizeCodec.humanize(Math.abs(deltaBytes))}`;
};
