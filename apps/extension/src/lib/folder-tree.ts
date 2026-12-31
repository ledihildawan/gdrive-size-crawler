import { DriveDOM, type BreadcrumbSegment } from './drive-dom';
import {
  DriveScope,
  NodeSource,
  NodeStatus,
  SOURCE_RANK,
  type FolderNode,
  type SerializedNode,
} from './types';
import { inferScopeFromPath } from './utils';

export interface UpsertNodeInput {
  id: string;
  name?: string;
  parentId?: string | null;
  path?: string | null;
  url?: string | null;
  status?: NodeStatus | null;
  source?: NodeSource | null;
  scope?: DriveScope | null;
}

export class FolderTree {
  #nodes = new Map<string, FolderNode>();
  #children = new Map<string, Set<string>>();

  get size(): number {
    return this.#nodes.size;
  }

  get(id: string): FolderNode | null {
    return this.#nodes.get(id) ?? null;
  }

  upsert({
    id,
    name,
    parentId = null,
    path = null,
    url = null,
    status = null,
    source = null,
    scope = null,
  }: UpsertNodeInput): FolderNode {
    const resolvedUrl = url || DriveDOM.buildUrl(id);
    const parentNode = parentId ? this.#nodes.get(parentId) : undefined;
    const resolvedScope =
      scope && scope !== DriveScope.OTHER
        ? scope
        : parentNode && parentNode.scope !== DriveScope.OTHER
          ? parentNode.scope
          : inferScopeFromPath(path);
    let node = this.#nodes.get(id);

    if (!node) {
      node = {
        id,
        name: name || id,
        url: resolvedUrl,
        parentId,
        fallbackPath: path || `/ > ${name || id}`,
        items: new Map(),
        itemCount: 0,
        bytesTotal: 0,
        status: status || NodeStatus.PENDING,
        source: source || NodeSource.BREADCRUMB,
        scope: resolvedScope,
      };
      this.#nodes.set(id, node);
    } else {
      if (name && (node.name === node.id || !node.name)) node.name = name;
      if (parentId && parentId !== id && !node.parentId) node.parentId = parentId;
      if (path) node.fallbackPath = path;
      node.url = resolvedUrl;
      if (status) node.status = status;
      if (resolvedScope !== DriveScope.OTHER) {
        node.scope = resolvedScope;
      }
      if (
        source &&
        (SOURCE_RANK[source] ?? 0) > (SOURCE_RANK[node.source] ?? 0)
      ) {
        node.source = source;
      }
    }

    if (parentId && parentId !== id) {
      let edges = this.#children.get(parentId);
      if (!edges) {
        edges = new Set();
        this.#children.set(parentId, edges);
      }
      edges.add(id);
    }
    return node;
  }

  ingestBreadcrumb(
    segments: BreadcrumbSegment[],
    activeId: string,
    scope: DriveScope = DriveScope.OTHER,
  ): void {
    if (!Array.isArray(segments) || segments.length === 0) return;
    let prevId: string | null = null;
    const names: string[] = [];

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg) continue;
      const isLast = i === segments.length - 1;
      const id = seg.id || (isLast ? activeId : '');
      if (seg.name) names.push(seg.name);
      if (!id) continue;

      this.upsert({
        id,
        name: seg.name,
        parentId: prevId && prevId !== id ? prevId : null,
        path: `/ > ${names.join(' > ')}`,
        url: DriveDOM.buildUrl(id),
        source: isLast ? NodeSource.VISITED : NodeSource.BREADCRUMB,
        scope,
      });
      prevId = id;
    }
  }

  recordFile(folderId: string, fileId: string, bytes: number): boolean {
    const node = this.#nodes.get(folderId);
    if (!node || node.items.has(fileId)) return false;
    node.items.set(fileId, bytes);
    node.itemCount = Math.max(node.itemCount, node.items.size);
    node.bytesTotal += bytes;
    return true;
  }

  compactNode(id: string): void {
    const node = this.#nodes.get(id);
    if (!node || node.items.size === 0) return;
    node.itemCount = Math.max(node.itemCount, node.items.size);
    node.items.clear();
  }

  resolvePath(id: string): string {
    const start = this.#nodes.get(id);
    if (!start) return `/ > ${id}`;
    if (!start.parentId) return start.fallbackPath;

    const chain: string[] = [];
    const seen = new Set<string>();
    let cursor: FolderNode | null = start;

    while (cursor && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      chain.push(cursor.name);
      cursor = cursor.parentId ? this.#nodes.get(cursor.parentId) ?? null : null;
    }

    return `/ > ${chain.toReversed().join(' > ')}`;
  }

  childrenOf(id: string): string[] {
    return Array.from(this.#children.get(id) ?? []);
  }

  descendantsOf(id: string): string[] {
    const result: string[] = [];
    const seen = new Set<string>();
    const queue: string[] = [id];

    while (queue.length > 0) {
      const curr = queue.shift();
      if (!curr || seen.has(curr)) continue;
      seen.add(curr);
      result.push(curr);
      const kids = this.#children.get(curr);
      if (kids) {
        for (const kid of kids) {
          if (!seen.has(kid)) queue.push(kid);
        }
      }
    }

    return result;
  }

  subtreeTotals(): Map<string, number> {
    const memo = new Map<string, number>();
    const visiting = new Set<string>();

    const sum = (id: string): number => {
      if (memo.has(id)) return memo.get(id)!;
      if (visiting.has(id)) return 0;
      const node = this.#nodes.get(id);
      if (!node) return 0;

      visiting.add(id);
      let total = node.bytesTotal;
      const kids = this.#children.get(id);
      if (kids) {
        for (const childId of kids) total += sum(childId);
      }
      visiting.delete(id);
      memo.set(id, total);
      return total;
    };

    for (const id of this.#nodes.keys()) sum(id);
    return memo;
  }

  values(): FolderNode[] {
    return Array.from(this.#nodes.values());
  }

  clear(): void {
    this.#nodes.clear();
    this.#children.clear();
  }

  serialize(includeItems = true): SerializedNode[] {
    return this.values().map((n) => ({
      id: n.id,
      name: n.name,
      parentId: n.parentId,
      fallbackPath: n.fallbackPath,
      url: n.url,
      status: n.status,
      source: n.source,
      scope: n.scope,
      items:
        includeItems || n.status !== NodeStatus.DONE
          ? Array.from(n.items.entries())
          : [],
      itemCount: Math.max(n.itemCount, n.items.size),
      bytesTotal: n.bytesTotal,
    }));
  }

  load(data: SerializedNode[]): void {
    this.clear();
    if (!Array.isArray(data)) return;
    for (const raw of data) {
      const items = new Map(Array.isArray(raw.items) ? raw.items : []);
      const fallbackPath = raw.fallbackPath || `/ > ${raw.name || raw.id}`;
      const node: FolderNode = {
        id: raw.id,
        name: raw.name,
        parentId: raw.parentId || null,
        fallbackPath,
        url: raw.url || DriveDOM.buildUrl(raw.id),
        status: raw.status || NodeStatus.PENDING,
        source: raw.source || NodeSource.BREADCRUMB,
        scope: raw.scope ?? inferScopeFromPath(fallbackPath),
        items,
        itemCount: raw.itemCount ?? items.size,
        bytesTotal: Number(raw.bytesTotal) || 0,
      };
      this.#nodes.set(node.id, node);
      if (node.parentId && node.parentId !== node.id) {
        let edges = this.#children.get(node.parentId);
        if (!edges) {
          edges = new Set();
          this.#children.set(node.parentId, edges);
        }
        edges.add(node.id);
      }
    }
  }
}
