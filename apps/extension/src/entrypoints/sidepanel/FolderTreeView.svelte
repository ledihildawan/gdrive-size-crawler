<script lang="ts">
  import { NodeStatus, type UiFolderRow } from '../../lib/types';
  import { buildDriveFolderUrl, formatScopeLabel } from '../../lib/utils';
  import HugeIcon from './HugeIcon.svelte';

  type SortKey = 'subtree' | 'direct' | 'name' | 'status';

  interface TreeRow {
    folder: UiFolderRow;
    depth: number;
    hasChildren: boolean;
    expanded: boolean;
  }

  let {
    accountKey = 'u0',
    folders,
    searchQuery,
    sortBy,
    showScopeBadge = false,
    isDriveConnected,
    onRescan,
    onOpenUrl,
  }: {
    accountKey?: string;
    folders: UiFolderRow[];
    searchQuery: string;
    sortBy: SortKey;
    showScopeBadge?: boolean;
    isDriveConnected: boolean;
    onRescan: (id: string) => void;
    onOpenUrl?: (url: string) => void;
  } = $props();

  const PAGE_SIZE = 50;
  let expandedIds = $state<Set<string>>(new Set());
  let renderLimit = $state<number>(PAGE_SIZE);

  $effect(() => {
    void searchQuery;
    void sortBy;
    renderLimit = PAGE_SIZE;
  });

  const compareRows = (a: UiFolderRow, b: UiFolderRow): number => {
    if (sortBy === 'subtree') return b.subtreeBytes - a.subtreeBytes;
    if (sortBy === 'direct') return b.rawBytes - a.rawBytes;
    if (sortBy === 'status') return a.displayStatus.localeCompare(b.displayStatus);
    return a.name.localeCompare(b.name);
  };

  const treeData = $derived.by(() => {
    const byId = new Map<string, UiFolderRow>();
    for (const f of folders) byId.set(f.id, f);

    const childrenMap = new Map<string, UiFolderRow[]>();
    const roots: UiFolderRow[] = [];

    for (const f of folders) {
      if (f.parentId && f.parentId !== f.id && byId.has(f.parentId)) {
        const list = childrenMap.get(f.parentId);
        if (list) list.push(f);
        else childrenMap.set(f.parentId, [f]);
      } else {
        roots.push(f);
      }
    }

    roots.sort(compareRows);
    for (const list of childrenMap.values()) list.sort(compareRows);

    const q = searchQuery.trim().toLowerCase();
    let visibleIds: Set<string> | null = null;
    if (q) {
      visibleIds = new Set<string>();
      for (const f of folders) {
        const matches =
          f.name.toLowerCase().includes(q) ||
          f.path.toLowerCase().includes(q) ||
          f.id.toLowerCase().includes(q);
        if (!matches) continue;

        let cursor: UiFolderRow | undefined = f;
        const guard = new Set<string>();
        while (cursor && !guard.has(cursor.id)) {
          guard.add(cursor.id);
          visibleIds.add(cursor.id);
          cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
        }
      }
    }

    const rows: TreeRow[] = [];
    const visited = new Set<string>();

    const walk = (node: UiFolderRow, depth: number) => {
      if (visited.has(node.id)) return;
      if (visibleIds && !visibleIds.has(node.id)) return;
      visited.add(node.id);

      const rawChildren = childrenMap.get(node.id) ?? [];
      const kids = visibleIds
        ? rawChildren.filter((c) => visibleIds.has(c.id))
        : rawChildren;
      const hasChildren = kids.length > 0;
      const expanded = hasChildren && (Boolean(q) || expandedIds.has(node.id));

      rows.push({ folder: node, depth, hasChildren, expanded });

      if (expanded) {
        for (const kid of kids) walk(kid, depth + 1);
      }
    };

    for (const root of roots) walk(root, 0);

    return { rows, parentIds: Array.from(childrenMap.keys()) };
  });

  const visibleRows = $derived(treeData.rows.slice(0, renderLimit));
  const hasMore = $derived(treeData.rows.length > renderLimit);

  const toggleExpand = (id: string) => {
    const next = new Set(expandedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    expandedIds = next;
  };

  const expandAll = () => {
    expandedIds = new Set(treeData.parentIds);
  };

  const collapseAll = () => {
    expandedIds = new Set();
  };
</script>

{#if treeData.parentIds.length > 0 && !searchQuery.trim()}
  <div class="tree-controls">
    <button class="btn-link" onclick={expandAll}>Expand all</button>
    <span class="sep">·</span>
    <button class="btn-link" onclick={collapseAll}>Collapse all</button>
  </div>
{/if}

<div class="list-container">
  {#if treeData.rows.length === 0}
    <div class="empty">No folders scanned yet. Click Start Scan on a Drive folder.</div>
  {:else}
    {#each visibleRows as row (row.folder.id)}
      <div class="tree-item" style={`padding-left: ${10 + row.depth * 14}px`}>
        {#if row.hasChildren}
          <button
            class="chevron"
            onclick={() => toggleExpand(row.folder.id)}
            aria-label={row.expanded ? 'Collapse folder' : 'Expand folder'}
            aria-expanded={row.expanded}
          >
            <HugeIcon
              name={row.expanded ? 'chevron-down' : 'chevron-right'}
              size={14}
            />
          </button>
        {:else}
          <span class="chevron-spacer">
            <HugeIcon name="folder" size={14} />
          </span>
        {/if}

        <div class="folder-main">
          <div class="folder-name" title={row.folder.path}>
            <a
              href={buildDriveFolderUrl(row.folder.id, accountKey)}
              onclick={(e) => {
                if (onOpenUrl) {
                  e.preventDefault();
                  onOpenUrl(buildDriveFolderUrl(row.folder.id, accountKey));
                }
              }}
            >
              {row.folder.name}
            </a>
          </div>
          <div class="folder-meta-line">
            {row.folder.itemsCount === 1 ? '1 item' : `${row.folder.itemsCount} items`} · direct {row.folder.directSize}
            {#if showScopeBadge}
              · {formatScopeLabel(row.folder.scope)}
            {/if}
          </div>
        </div>

        <div class="folder-meta">
          <div class="folder-size" title={`Subtree: ${row.folder.subtreeSize}`}>
            {row.folder.subtreeSize}
          </div>
          <div class="folder-actions">
            <span
              class={[
                'status-pill',
                {
                  done: row.folder.status === NodeStatus.DONE,
                  scanning: row.folder.status === NodeStatus.SCANNING,
                },
              ]}
            >
              {row.folder.displayStatus}
            </span>
            <button
              class="btn-mini"
              disabled={!isDriveConnected}
              onclick={() => onRescan(row.folder.id)}
              title="Rescan this folder"
              aria-label="Rescan this folder"
            >
              <HugeIcon name="refresh" size={14} />
            </button>
          </div>
        </div>
      </div>
    {/each}
    {#if treeData.rows.length > 0}
      <div class="list-summary">
        <span>Showing {visibleRows.length} of {treeData.rows.length} folders</span>
        {#if hasMore}
          <div class="summary-actions">
            <button
              class="btn-link"
              onclick={() => (renderLimit += PAGE_SIZE)}
            >
              Show {Math.min(PAGE_SIZE, treeData.rows.length - renderLimit)} more
            </button>
            <span class="sep">·</span>
            <button
              class="btn-link"
              onclick={() => (renderLimit = treeData.rows.length)}
            >
              Show all
            </button>
          </div>
        {/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .tree-controls {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: var(--text-xs);
    color: var(--text-muted);
  }

  .btn-link {
    background: none;
    border: none;
    padding: 0;
    color: var(--primary);
    cursor: pointer;
    font-size: var(--text-xs);
  }
  .btn-link:hover {
    text-decoration: underline;
  }

  .sep {
    color: var(--border);
  }

  .list-container {
    flex: 1;
    min-height: 120px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }

  .list-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    font-size: var(--text-xs);
    color: var(--text-muted);
    background: var(--surface-alt);
    border-top: 1px solid var(--border);
  }

  .summary-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .empty {
    padding: 28px 14px;
    text-align: center;
    color: var(--text-muted);
    font-size: var(--text-sm);
    text-wrap: pretty;
  }

  .tree-item {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 7px 10px;
    border-bottom: 1px solid var(--border);
    transition: background 0.12s;
  }
  .tree-item:hover {
    background: var(--surface-hover);
  }
  .tree-item:last-child {
    border-bottom: none;
  }

  .chevron,
  .chevron-spacer {
    width: 18px;
    height: 18px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-muted);
  }

  .chevron {
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
    color: var(--text-secondary);
  }
  .chevron:hover {
    color: var(--text);
  }

  .folder-main {
    min-width: 0;
    flex: 1;
  }

  .folder-name {
    font-size: var(--text-base);
    line-height: var(--leading-tight);
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .folder-name a {
    color: inherit;
    text-decoration: none;
  }
  .folder-name a:hover {
    text-decoration: underline;
    color: var(--primary);
  }

  .folder-meta-line {
    font-size: var(--text-xs);
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
    margin-top: 2px;
  }

  .folder-meta {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
    flex-shrink: 0;
  }

  .folder-size {
    font-weight: 700;
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }

  .folder-actions {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .status-pill {
    font-size: var(--text-xs);
    font-weight: 600;
    padding: 1px 7px;
    border-radius: 999px;
    background: var(--surface-alt);
    color: var(--text-muted);
  }
  .status-pill.done {
    background: var(--success-soft);
    color: var(--success);
  }
  .status-pill.scanning {
    background: var(--primary-soft);
    color: var(--primary);
  }

  .btn-mini {
    width: 24px;
    height: 24px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--border);
    background: var(--bg);
    border-radius: var(--radius-sm);
    padding: 0;
    font-size: var(--text-xs);
    cursor: pointer;
    color: var(--text-secondary);
  }
  .btn-mini:hover:not(:disabled) {
    background: var(--surface-alt);
    color: var(--text);
  }
  .btn-mini:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  @container panel (width >= 480px) {
    .folder-meta {
      flex-direction: row;
      align-items: center;
      gap: 10px;
    }
  }
</style>
