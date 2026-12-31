import { DriveDOM } from './drive-dom';
import {
  buildExportPayload,
  createScanSnapshotFromUiState,
  formatExportCSV,
  formatExportJSON,
  type ExportOptions,
} from './export';
import { FolderQueue } from './folder-queue';
import { FolderTree } from './folder-tree';
import { Storage } from './storage';
import {
  APP_VERSION,
  DEFAULTS,
  FileCategory,
  NodeSource,
  NodeStatus,
  Phase,
  SAVE_INTERVAL_MS,
  SCHEMA_VERSION,
  Strategy,
  type CrawlerUiState,
  type DriveQuota,
  type DriveScope,
  type FileRecord,
  type FolderNode,
  type UiFolderRow,
  type UiQueueItem,
} from './types';
import {
  classifyFileCategory,
  extractFileExtension,
  extractFolderId,
  hashText,
  SizeCodec,
} from './utils';

export type StateChangeListener = (state: CrawlerUiState) => void;

export class DriveCrawler {
  #accountKey = DriveDOM.getAccountKey();
  #tree = new FolderTree();
  #queue = new FolderQueue();
  #visitedIds = new Set<string>();
  #globalItems = new Set<string>();
  #globalBytes = 0;
  #quota: DriveQuota | null = null;
  #pendingCatalog = new Map<string, FileRecord>();

  #phase: Phase = Phase.IDLE;
  #strategy: Strategy = Strategy.BFS;
  #timer: ReturnType<typeof setInterval> | null = null;
  #saveTimer: ReturnType<typeof setInterval> | null = null;
  #autoScroll = true;
  #autoCrawl = true;
  #memoryLight = true;
  #minDelaySec: number = DEFAULTS.MIN_DELAY_SEC;
  #maxDelaySec: number = DEFAULTS.MAX_DELAY_SEC;
  #idleLimit: number = DEFAULTS.IDLE_LIMIT_TICKS;
  #tickMs: number = DEFAULTS.TICK_INTERVAL_MS;

  #lastFolderId = '';
  #lastScrollHeight = 0;
  #lastFileCount = 0;
  #lastFolderBytes = 0;
  #idleTicks = 0;
  #nextFolderId: string | null = null;
  #transitionAt = 0;
  #lastDigest = '';
  #waitUntil = 0;
  #dirty = false;
  #bound = false;
  #lastNotice = '';
  #lastRemainingSec = 0;
  #listeners = new Set<StateChangeListener>();

  #onUnload = () => {
    void this.#save();
  };

  #onVisibility = () => {
    if (document.visibilityState === 'hidden') void this.#save();
  };

  #onPopState = () => {
    DriveDOM.clearScrollCache();
    if (this.#timer) this.tick(true);
  };

  onStateChange(listener: StateChangeListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #attach(): void {
    if (this.#bound) return;
    window.addEventListener('beforeunload', this.#onUnload);
    window.addEventListener('pagehide', this.#onUnload);
    window.addEventListener('popstate', this.#onPopState);
    document.addEventListener('visibilitychange', this.#onVisibility);
    this.#bound = true;
  }

  #detach(): void {
    if (!this.#bound) return;
    window.removeEventListener('beforeunload', this.#onUnload);
    window.removeEventListener('pagehide', this.#onUnload);
    window.removeEventListener('popstate', this.#onPopState);
    document.removeEventListener('visibilitychange', this.#onVisibility);
    this.#bound = false;
  }

  #pickDelaySec(): number {
    const min = Math.max(0, Math.min(this.#minDelaySec, this.#maxDelaySec));
    const max = Math.max(min, this.#maxDelaySec);
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  #ensureBreadcrumbOpen(): void {
    const menu = document.querySelector<HTMLElement>(
      '[data-target="collapsedFolderDropdown"]',
    );
    const open =
      menu &&
      menu.style.display !== 'none' &&
      menu.offsetParent !== null &&
      menu.querySelector('[role="menuitem"]');
    if (!open) DriveDOM.openBreadcrumbMenu();
  }

  #enqueue(
    id: string,
    name: string,
    parentId: string,
    path: string,
    scope: DriveScope,
  ): boolean {
    const url = DriveDOM.buildUrl(id);
    this.#tree.upsert({
      id,
      name,
      parentId,
      path,
      url,
      source: NodeSource.SCAN,
      scope,
    });
    if (id === parentId || this.#visitedIds.has(id) || this.#nextFolderId === id) {
      return false;
    }
    return this.#queue.enqueue(id);
  }

  #dequeue(): string | null {
    while (this.#queue.size > 0) {
      const id = this.#queue.dequeue(this.#strategy);
      if (id && !this.#visitedIds.has(id)) return id;
    }
    return null;
  }

  #scheduleNext(id: string, prefix: string): string {
    const delay = this.#pickDelaySec();
    this.#nextFolderId = id;
    this.#transitionAt = Date.now() + delay * 1000;
    this.#phase = Phase.COOLDOWN;
    const target = this.#tree.get(id);
    return `${prefix} Next: "${target?.name || id}" in ${delay}s (${this.#queue.size} left)`;
  }

  #flushCatalog(): void {
    if (this.#pendingCatalog.size === 0) return;
    const files = Array.from(this.#pendingCatalog.values());
    this.#pendingCatalog.clear();
    void browser.runtime
      .sendMessage({
        type: 'CATALOG_UPSERT',
        accountKey: this.#accountKey,
        files,
      })
      .catch(() => {});
  }

  async #save(): Promise<boolean> {
    this.#flushCatalog();
    if (!this.#dirty) return false;
    const ok = await Storage.saveSnapshot(
      {
        version: SCHEMA_VERSION,
        appVersion: APP_VERSION,
        strategy: this.#strategy,
        graph: this.#tree.serialize(!this.#memoryLight),
        queue: this.#queue.toArray(),
        visited: Array.from(this.#visitedIds),
        globalItems: Array.from(this.#globalItems),
        globalBytes: this.#globalBytes,
        quota: this.#quota,
        savedAt: Date.now(),
      },
      this.#accountKey,
    );
    if (ok) this.#dirty = false;
    return ok;
  }

  async init(): Promise<this> {
    this.#attach();
    this.#accountKey = DriveDOM.getAccountKey();
    await Storage.registerAccount(this.#accountKey);
    const data = await Storage.loadSnapshot(this.#accountKey);
    if (data) {
      this.#tree.load(data.graph || []);
      this.#queue.load(data.queue || []);
      this.#visitedIds = new Set(data.visited || []);
      const restoredItems = new Set<string>();
      for (const entry of data.globalItems || []) {
        const id = Array.isArray(entry) ? entry[0] : entry;
        if (typeof id === 'string' && id) restoredItems.add(id);
      }
      this.#globalItems = restoredItems;
      this.#globalBytes = Number(data.globalBytes) || 0;
      this.#quota = data.quota ?? null;
      if (data.strategy === Strategy.DFS || data.strategy === Strategy.BFS) {
        this.#strategy = data.strategy;
      }
      this.#dirty = false;
      this.#lastNotice = `Restored ${this.#tree.size} folders (${new Date(data.savedAt).toLocaleTimeString()})`;
    } else {
      this.#lastNotice = 'Ready to scan Google Drive.';
    }
    this.#emitState();
    return this;
  }

  #rows(includeAncestors = false) {
    const positions = this.#queue.positionMap(this.#strategy);
    const totals = this.#tree.subtreeTotals();

    return this.#tree
      .values()
      .filter(
        (node) =>
          includeAncestors ||
          node.source !== NodeSource.BREADCRUMB ||
          node.itemCount > 0 ||
          node.items.size > 0,
      )
      .map((node) => ({
        node,
        path: this.#tree.resolvePath(node.id),
        subtreeBytes: totals.get(node.id) ?? node.bytesTotal,
        pos: positions.get(node.id) ?? null,
      }))
      .toSorted((a, b) => a.path.localeCompare(b.path));
  }

  getUiState(): CrawlerUiState {
    const entries = this.#rows(false);
    let completedFolders = 0;

    const folders: UiFolderRow[] = entries.map(
      ({ node, path, subtreeBytes, pos }) => {
        let displayStatus = 'Pending';
        if (node.status === NodeStatus.DONE) {
          displayStatus = 'Done';
          completedFolders++;
        } else if (node.id === this.#nextFolderId) {
          displayStatus = 'Next';
        } else if (node.status === NodeStatus.SCANNING) {
          displayStatus = 'Scanning';
        } else if (pos !== null) {
          displayStatus = `Queue #${pos}`;
        }

        return {
          id: node.id,
          name: node.name,
          parentId: node.parentId,
          path,
          url: node.url,
          status: node.status,
          source: node.source,
          scope: node.scope,
          displayStatus,
          itemsCount: Math.max(node.itemCount, node.items.size),
          rawBytes: node.bytesTotal,
          directSize: SizeCodec.humanize(node.bytesTotal),
          subtreeBytes,
          subtreeSize: SizeCodec.humanize(subtreeBytes),
          queuePos: pos,
        };
      },
    );

    const orderedQueueIds =
      this.#strategy === Strategy.DFS
        ? this.#queue.toArray().toReversed()
        : this.#queue.toArray();

    const queue: UiQueueItem[] = orderedQueueIds.map((id, idx) => {
      const node = this.#tree.get(id);
      return {
        rank: idx + 1,
        id,
        name: node?.name || id,
        path: this.#tree.resolvePath(id),
        url: DriveDOM.buildUrl(id),
      };
    });

    const { id: locId, url: locUrl } = DriveDOM.parseLocation();
    const activeNode: FolderNode | null = this.#tree.get(locId);

    return {
      accountKey: this.#accountKey,
      running: this.#timer !== null,
      phase: this.#phase,
      strategy: this.#strategy,
      autoScroll: this.#autoScroll,
      autoCrawl: this.#autoCrawl,
      memoryLight: this.#memoryLight,
      minDelaySec: this.#minDelaySec,
      maxDelaySec: this.#maxDelaySec,
      idleLimit: this.#idleLimit,
      remainingSec: this.#lastRemainingSec,
      notice: this.#lastNotice,
      activeFolder: activeNode
        ? {
            id: activeNode.id,
            name: activeNode.name,
            path: this.#tree.resolvePath(activeNode.id),
            url: activeNode.url,
          }
        : {
            id: locId,
            name: DriveDOM.readBreadcrumb().current,
            path: DriveDOM.readBreadcrumb().path,
            url: locUrl,
          },
      summary: {
        totalFolders: entries.length,
        completedFolders,
        queueSize: this.#queue.size,
        totalUniqueItems: this.#globalItems.size,
        totalBytes: this.#globalBytes,
        totalSize: SizeCodec.humanize(this.#globalBytes),
        totalSizeRaw: SizeCodec.formatRaw(this.#globalBytes),
      },
      quota: this.#quota,
      folders,
      queue,
      updatedAt: Date.now(),
    };
  }

  #emitState(): void {
    const state = this.getUiState();
    void Storage.saveUiState(state, this.#accountKey);
    for (const listener of this.#listeners) {
      listener(state);
    }
  }

  tick(force = false): void {
    if (!DriveDOM.isDriveFolderView()) {
      return;
    }

    const quota = DriveDOM.readQuota();
    if (
      quota &&
      (quota.usedBytes !== this.#quota?.usedBytes ||
        quota.totalBytes !== this.#quota?.totalBytes)
    ) {
      this.#quota = quota;
      this.#dirty = true;
    }

    const { id: folderId, url: cleanUrl } = DriveDOM.parseLocation();
    const {
      current: titleName,
      path: domPath,
      segments,
    } = DriveDOM.readBreadcrumb();
    const detectedScope = DriveDOM.detectScope(cleanUrl, segments);

    this.#tree.ingestBreadcrumb(segments, folderId, detectedScope);
    const node = this.#tree.upsert({
      id: folderId,
      name: titleName,
      path: domPath,
      url: cleanUrl,
      source: NodeSource.VISITED,
      scope: detectedScope,
    });

    let notice = '';

    if (Date.now() < this.#waitUntil) {
      if (force) {
        this.#lastNotice = 'Waiting for folder to finish loading...';
        this.#lastRemainingSec = 0;
        this.#emitState();
      }
      return;
    }

    if (folderId !== this.#lastFolderId) {
      this.#lastFolderId = folderId;
      this.#idleTicks = 0;
      this.#lastScrollHeight = 0;
      this.#lastFileCount = 0;
      this.#lastFolderBytes = 0;
      this.#nextFolderId = null;
      this.#transitionAt = 0;
      this.#queue.remove(folderId);
      DriveDOM.clearScrollCache();

      this.#ensureBreadcrumbOpen();
      this.#waitUntil = Date.now() + DEFAULTS.BREADCRUMB_WAIT_MS;

      if (this.#visitedIds.has(folderId)) {
        this.#autoScroll = false;
        this.#phase = Phase.IDLE;
        node.status = NodeStatus.DONE;
        notice = 'Already scanned earlier. Skipped.';
      } else {
        this.#autoScroll = true;
        this.#phase = Phase.SCANNING;
        node.status = NodeStatus.SCANNING;
        notice = `Scanning: ${titleName}`;
      }
    }

    let addedFolders = 0;

    if (node.status !== NodeStatus.DONE && !this.#visitedIds.has(folderId)) {
      const { folders, files } = DriveDOM.scanRows();

      for (const folder of folders) {
        if (
          this.#enqueue(
            folder.id,
            folder.name,
            folderId,
            `${domPath} > ${folder.name}`,
            node.scope,
          )
        ) {
          addedFolders++;
          this.#dirty = true;
        }
      }

      for (const file of files) {
        const recorded = this.#tree.recordFile(folderId, file.id, file.bytes);
        if (recorded) {
          this.#dirty = true;
        }
        const isNewGlobal = !this.#globalItems.has(file.id);
        if (isNewGlobal) {
          this.#globalItems.add(file.id);
          this.#globalBytes += file.bytes;
          this.#dirty = true;
        }
        if (recorded || isNewGlobal) {
          const ext = extractFileExtension(file.name) || file.extHint || '';
          const extCategory = classifyFileCategory(ext);
          const category =
            extCategory !== FileCategory.OTHER
              ? extCategory
              : file.categoryHint ?? FileCategory.OTHER;
          this.#pendingCatalog.set(file.id, {
            id: file.id,
            accountKey: this.#accountKey,
            folderId,
            name: file.name,
            ext,
            category,
            bytes: file.bytes,
            scope: node.scope,
            updatedAt: Date.now(),
          });
        }
      }
      if (this.#pendingCatalog.size >= 50) {
        this.#flushCatalog();
      }
    }

    if (addedFolders > 0) {
      notice = `Added ${addedFolders} subfolder(s) to queue (${this.#queue.size} queued).`;
    }

    let remainingSec = 0;

    if (
      this.#phase === Phase.COOLDOWN &&
      this.#autoCrawl &&
      this.#nextFolderId
    ) {
      remainingSec = Math.ceil((this.#transitionAt - Date.now()) / 1000);
      if (remainingSec <= 0) {
        const targetId = this.#nextFolderId;
        this.#nextFolderId = null;
        this.#transitionAt = 0;
        this.#waitUntil = Date.now() + DEFAULTS.POST_NAVIGATE_MS;
        const target = this.#tree.get(targetId);
        this.#lastNotice = `Opening: ${target?.name || targetId}`;
        this.#lastRemainingSec = 0;
        this.#emitState();
        DriveDOM.navigate(targetId);
        return;
      }
      const target = this.#tree.get(this.#nextFolderId);
      notice = `Opening "${target?.name || this.#nextFolderId}" in ${remainingSec}s`;
    } else if (this.#autoScroll) {
      this.#phase = Phase.SCANNING;
      const height = DriveDOM.scrollToBottom();
      const changed =
        node.items.size !== this.#lastFileCount ||
        node.bytesTotal !== this.#lastFolderBytes ||
        height !== this.#lastScrollHeight ||
        addedFolders > 0;

      if (changed) {
        this.#idleTicks = 0;
        this.#lastFileCount = node.items.size;
        this.#lastFolderBytes = node.bytesTotal;
        this.#lastScrollHeight = height;
      } else if (++this.#idleTicks >= this.#idleLimit) {
        this.#autoScroll = false;
        this.#visitedIds.add(folderId);
        node.status = NodeStatus.DONE;
        if (this.#memoryLight) {
          this.#tree.compactNode(folderId);
        }
        this.#dirty = true;

        if (this.#autoCrawl) {
          const nextId = this.#dequeue();
          if (nextId) {
            notice = this.#scheduleNext(nextId, 'Done here.');
          } else {
            this.#phase = Phase.HALTED;
            notice = 'All folders scanned. Stopped.';
            this.stop(true);
            this.#saveCompletionSnapshot();
          }
        } else {
          this.#phase = Phase.IDLE;
          notice = `Scroll finished (no changes for ${this.#idleLimit}s).`;
        }
      }
    } else if (
      node.status === NodeStatus.DONE &&
      this.#autoCrawl &&
      !this.#nextFolderId
    ) {
      const nextId = this.#dequeue();
      if (nextId) {
        notice = this.#scheduleNext(nextId, 'Done here.');
      } else {
        this.#phase = Phase.HALTED;
        notice = 'Queue is empty. Stopped.';
        this.stop(true);
        this.#saveCompletionSnapshot();
      }
    }

    const digest = hashText(
      `${folderId}|${this.#phase}|${this.#strategy}|${node.status}|${node.items.size}|${node.bytesTotal}|${this.#globalItems.size}|${this.#globalBytes}|${this.#quota?.usedBytes ?? 0}|${this.#quota?.totalBytes ?? 0}|${this.#visitedIds.size}|${this.#queue.size}|${this.#nextFolderId}|${remainingSec}|${notice}|${this.#timer !== null}`,
    );
    if (!force && this.#phase !== Phase.HALTED && digest === this.#lastDigest) {
      return;
    }
    this.#lastDigest = digest;
    this.#lastNotice = notice;
    this.#lastRemainingSec = remainingSec;
    this.#emitState();
  }

  start(): this {
    this.stop(true);
    this.#attach();
    this.#ensureBreadcrumbOpen();
    this.#timer = setInterval(() => this.tick(), this.#tickMs);
    this.#saveTimer = setInterval(() => {
      void this.#save();
    }, SAVE_INTERVAL_MS);
    this.tick(true);
    return this;
  }

  stop(silent = false): this {
    if (this.#timer) {
      clearInterval(this.#timer);
      this.#timer = null;
    }
    if (this.#saveTimer) {
      clearInterval(this.#saveTimer);
      this.#saveTimer = null;
    }
    void this.#save();
    if (!silent) {
      this.#phase = Phase.HALTED;
      this.#lastNotice = 'Paused by user.';
      this.#lastRemainingSec = 0;
      this.#emitState();
    }
    return this;
  }

  dispose(): void {
    this.stop(true);
    this.#detach();
    this.#listeners.clear();
    DriveDOM.clearScrollCache();
  }

  setStrategy(strategy: Strategy): this {
    if (strategy !== Strategy.BFS && strategy !== Strategy.DFS) return this;
    this.#strategy = strategy;
    this.#dirty = true;
    this.tick(true);
    return this;
  }

  setScroll(enabled: boolean): this {
    const { id } = DriveDOM.parseLocation();
    this.#autoScroll = Boolean(enabled);
    this.#idleTicks = 0;
    if (this.#autoScroll) {
      this.#nextFolderId = null;
      this.#transitionAt = 0;
      this.#visitedIds.delete(id);
      this.#phase = Phase.SCANNING;
      const node = this.#tree.get(id);
      if (node) {
        node.status = NodeStatus.SCANNING;
        node.source = NodeSource.VISITED;
      }
    }
    this.tick(true);
    return this;
  }

  setCrawl(enabled: boolean): this {
    this.#autoCrawl = Boolean(enabled);
    if (!this.#autoCrawl) {
      this.#nextFolderId = null;
      this.#transitionAt = 0;
      if (this.#phase === Phase.COOLDOWN) this.#phase = Phase.IDLE;
    }
    this.tick(true);
    return this;
  }

  setMemoryLight(enabled: boolean): this {
    this.#memoryLight = Boolean(enabled);
    if (this.#memoryLight) {
      for (const node of this.#tree.values()) {
        if (node.status === NodeStatus.DONE) {
          this.#tree.compactNode(node.id);
        }
      }
    }
    this.#emitState();
    return this;
  }

  setDelay(minSec: number, maxSec = minSec): this {
    this.#minDelaySec = Math.max(0, Number(minSec) || 0);
    this.#maxDelaySec = Math.max(
      this.#minDelaySec,
      Number(maxSec) || this.#minDelaySec,
    );
    this.#emitState();
    return this;
  }

  setIdleLimit(seconds: number): this {
    this.#idleLimit = Math.max(1, Number(seconds) || 2);
    this.#emitState();
    return this;
  }

  skip(): this {
    if (this.#nextFolderId) {
      this.#transitionAt = Date.now();
      this.tick(true);
    }
    return this;
  }

  rescan(urlOrId: string): boolean {
    const id = extractFolderId(urlOrId);
    if (!id) return false;

    const existing = this.#tree.get(id);
    if (existing) {
      for (const targetId of this.#tree.descendantsOf(id)) {
        this.#visitedIds.delete(targetId);
        this.#queue.remove(targetId);
        const targetNode = this.#tree.get(targetId);
        if (targetNode) {
          targetNode.status = NodeStatus.PENDING;
          targetNode.items.clear();
          targetNode.itemCount = 0;
          targetNode.bytesTotal = 0;
        }
      }
    } else {
      this.#visitedIds.delete(id);
      this.#queue.remove(id);
      this.#tree.upsert({
        id,
        name: id,
        url: DriveDOM.buildUrl(id),
        status: NodeStatus.PENDING,
        source: NodeSource.SCAN,
      });
    }

    const node = this.#tree.get(id);
    this.#queue.enqueue(id);
    this.#dirty = true;
    this.#nextFolderId = null;
    this.#transitionAt = 0;
    this.#lastNotice = `Queued for rescan: ${node?.name || id}`;

    if (this.#phase === Phase.IDLE || this.#phase === Phase.HALTED) {
      const { id: currentId } = DriveDOM.parseLocation();
      this.#queue.remove(id);
      this.#lastFolderId = '';
      this.#nextFolderId = null;
      this.#transitionAt = 0;

      if (currentId !== id) {
        this.#phase = Phase.SCANNING;
        this.#waitUntil = Date.now() + DEFAULTS.POST_NAVIGATE_MS;
        this.#lastNotice = `Opening: ${node?.name || id}`;
        DriveDOM.navigate(id);
      } else {
        this.#autoScroll = true;
        this.#phase = Phase.SCANNING;
        if (node) node.status = NodeStatus.SCANNING;
      }

      if (!this.#timer) {
        this.start();
        return true;
      }
      this.tick(true);
    } else {
      this.#emitState();
    }

    return true;
  }

  removeFromQueue(id: string): boolean {
    const removed = this.#queue.remove(id);
    if (!removed) return false;
    this.#dirty = true;
    const node = this.#tree.get(id);
    this.#lastNotice = `Removed from queue: ${node?.name || id}`;
    this.#emitState();
    return true;
  }

  prioritizeInQueue(id: string): boolean {
    const prioritized = this.#queue.prioritize(id, this.#strategy);
    if (!prioritized) return false;
    this.#dirty = true;
    const node = this.#tree.get(id);
    this.#lastNotice = `Moved to top of queue: ${node?.name || id}`;
    this.#emitState();
    return true;
  }

  async reset(): Promise<this> {
    this.stop(true);
    this.#tree.clear();
    this.#queue.clear();
    this.#visitedIds.clear();
    this.#globalItems.clear();
    this.#globalBytes = 0;
    this.#quota = null;
    this.#pendingCatalog.clear();
    this.#lastFolderId = '';
    this.#lastDigest = '';
    this.#idleTicks = 0;
    this.#nextFolderId = null;
    this.#transitionAt = 0;
    this.#lastScrollHeight = 0;
    this.#lastFileCount = 0;
    this.#lastFolderBytes = 0;
    this.#autoScroll = true;
    this.#autoCrawl = true;
    this.#phase = Phase.IDLE;
    this.#dirty = false;
    this.#lastNotice = 'Cleared saved progress.';
    this.#lastRemainingSec = 0;
    await Storage.clearAll(this.#accountKey);
    void browser.runtime
      .sendMessage({
        type: 'CATALOG_CLEAR',
        accountKey: this.#accountKey,
      })
      .catch(() => {});
    this.#emitState();
    return this;
  }

  #saveCompletionSnapshot(): void {
    const uiState = this.getUiState();
    if (uiState.folders.length === 0) return;
    const snapshot = createScanSnapshotFromUiState(uiState);
    void Storage.saveHistorySnapshot(snapshot, this.#accountKey);
  }

  buildExport(options: ExportOptions = {}) {
    return buildExportPayload({
      tree: this.#tree,
      pendingQueue: this.#queue.toArray(),
      strategy: this.#strategy,
      totalUniqueItems: this.#globalItems.size,
      globalBytes: this.#globalBytes,
      options,
    });
  }

  exportJSONString(options: ExportOptions = {}): string {
    return formatExportJSON(this.buildExport(options));
  }

  exportCSVString(options: ExportOptions = {}): string {
    return formatExportCSV(this.buildExport(options));
  }
}
