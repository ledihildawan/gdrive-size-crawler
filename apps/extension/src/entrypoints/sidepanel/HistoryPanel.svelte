<script lang="ts">
  import {
    compareSnapshots,
    createScanSnapshotFromUiState,
    formatDeltaBytes,
    formatExportCSV,
    formatExportJSON,
    type ExportPayload,
  } from '../../lib/export';
  import { Storage } from '../../lib/storage';
  import {
    APP_VERSION,
    SCHEMA_VERSION,
    type CrawlerUiState,
    type ScanSnapshot,
  } from '../../lib/types';
  import { downloadFile, inferScopeFromPath, SizeCodec } from '../../lib/utils';
  import HugeIcon from './HugeIcon.svelte';

  let {
    accountKey,
    history,
    currentUiState,
  }: {
    accountKey: string;
    history: ScanSnapshot[];
    currentUiState: CrawlerUiState | null;
  } = $props();

  const DIFF_PAGE_SIZE = 30;
  let selectedBaselineId = $state<string | null>(null);
  let snapshotLabel = $state<string>('');
  let showUnchanged = $state<boolean>(false);
  let diffLimit = $state<number>(DIFF_PAGE_SIZE);

  $effect(() => {
    void selectedBaselineId;
    void showUnchanged;
    diffLimit = DIFF_PAGE_SIZE;
  });

  const selectedBaseline = $derived(
    history.find((s) => s.id === selectedBaselineId) ?? null,
  );

  const currentFoldersForCompare = $derived.by(() => {
    if (!currentUiState) return [];
    return currentUiState.folders.map((f) => ({
      id: f.id,
      name: f.name,
      path: f.path,
      rawBytes: f.rawBytes,
      subtreeBytes: f.subtreeBytes,
      itemsCount: f.itemsCount,
      status: f.status,
    }));
  });

  const diffRows = $derived.by(() => {
    if (!selectedBaseline) return [];
    const all = compareSnapshots(selectedBaseline, currentFoldersForCompare);
    return showUnchanged
      ? all
      : all.filter((row) => row.changeType !== 'unchanged');
  });

  const visibleDiffRows = $derived(diffRows.slice(0, diffLimit));
  const hasMoreDiffs = $derived(diffRows.length > diffLimit);

  const totalGrowthBytes = $derived.by(() => {
    if (!selectedBaseline || !currentUiState) return 0;
    return currentUiState.summary.totalBytes - selectedBaseline.totalBytes;
  });

  const historyWithDeltas = $derived(
    history.map((snap, idx) => {
      const prev = history[idx + 1];
      return {
        snap,
        delta: prev ? snap.totalBytes - prev.totalBytes : null,
      };
    }),
  );

  const handleSaveSnapshot = async () => {
    if (!currentUiState || currentUiState.folders.length === 0) return;
    const snap = createScanSnapshotFromUiState(currentUiState, snapshotLabel);
    await Storage.saveHistorySnapshot(snap, accountKey);
    snapshotLabel = '';
  };

  const handleDeleteSnapshot = async (id: string) => {
    if (selectedBaselineId === id) selectedBaselineId = null;
    await Storage.deleteHistorySnapshot(id, accountKey);
  };

  const handleClearHistory = async () => {
    selectedBaselineId = null;
    await Storage.clearHistory(accountKey);
  };

  const exportSnapshot = (snap: ScanSnapshot, format: 'csv' | 'json') => {
    const payload: ExportPayload = {
      appVersion: APP_VERSION,
      version: SCHEMA_VERSION,
      strategy: snap.strategy,
      folders: snap.folders.map((f) => ({
        id: f.id,
        name: f.name,
        parentId: null,
        children: [],
        path: f.path,
        url: '',
        source: 'scan',
        status: f.status,
        scope: inferScopeFromPath(f.path),
        uniqueItems: f.itemsCount,
        directSize: SizeCodec.humanize(f.rawBytes),
        subtreeSize: SizeCodec.humanize(f.subtreeBytes),
        rawBytes: f.rawBytes,
        subtreeBytes: f.subtreeBytes,
      })),
      pendingQueue: [],
      summary: {
        totalFolders: snap.totalFolders,
        completedFolders: snap.completedFolders,
        totalUniqueItems: snap.totalUniqueItems,
        totalSize: SizeCodec.humanize(snap.totalBytes),
        rawBytes: snap.totalBytes,
      },
    };

    const dateTag = new Date(snap.createdAt).toISOString().slice(0, 10);
    if (format === 'csv') {
      const csv = formatExportCSV(payload);
      if (csv) {
        downloadFile(
          csv,
          'text/csv;charset=utf-8;',
          `drive-snapshot-${accountKey}-${dateTag}.csv`,
        );
      }
    } else {
      downloadFile(
        formatExportJSON(payload),
        'application/json;charset=utf-8;',
        `drive-snapshot-${accountKey}-${dateTag}.json`,
      );
    }
  };
</script>

<div class="history-wrap">
  <div class="snapshot-bar">
    <input
      type="text"
      placeholder="Snapshot label (optional)..."
      bind:value={snapshotLabel}
      disabled={!currentUiState || currentUiState.folders.length === 0}
    />
    <button
      class="btn-action"
      disabled={!currentUiState || currentUiState.folders.length === 0}
      onclick={handleSaveSnapshot}
    >
      Save Snapshot
    </button>
    {#if history.length > 0}
      <button class="btn-ghost" onclick={handleClearHistory} title="Clear all snapshots">
        Clear
      </button>
    {/if}
  </div>

  {#if selectedBaseline}
    <div class="compare-box">
      <div class="compare-header">
        <div>
          <strong>Comparing vs:</strong> {selectedBaseline.label}
          <span class="compare-date">
            ({new Date(selectedBaseline.createdAt).toLocaleString()})
          </span>
        </div>
        <button class="btn-mini" onclick={() => (selectedBaselineId = null)}>
          Close
        </button>
      </div>

      {#if currentUiState}
        <div class="compare-summary">
          <span>Total Growth:</span>
          <strong
            class={[
              'delta',
              {
                up: totalGrowthBytes > 0,
                down: totalGrowthBytes < 0,
              },
            ]}
          >
            {formatDeltaBytes(totalGrowthBytes)}
          </strong>
        </div>
      {/if}

      <label class="unchanged-toggle">
        <input type="checkbox" bind:checked={showUnchanged} />
        Show unchanged folders
      </label>

      <div class="diff-list">
        {#if diffRows.length === 0}
          <div class="empty">No folder size differences detected.</div>
        {:else}
          {#each visibleDiffRows as row (row.id)}
            <div class="diff-row">
              <div class="diff-info">
                <div class="diff-name" title={row.path}>{row.name}</div>
                <div class="diff-path" title={row.path}>{row.path}</div>
              </div>
              <div class="diff-metrics">
                <span
                  class={[
                    'delta',
                    {
                      up: row.deltaBytes > 0,
                      down: row.deltaBytes < 0,
                    },
                  ]}
                >
                  {formatDeltaBytes(row.deltaBytes)}
                </span>
                <span class="diff-sub">
                  {SizeCodec.humanize(row.previousBytes)} → {SizeCodec.humanize(row.currentBytes)}
                </span>
              </div>
            </div>
          {/each}
          {#if diffRows.length > 0}
            <div class="diff-summary">
              <span>Showing {visibleDiffRows.length} of {diffRows.length} folders</span>
              {#if hasMoreDiffs}
                <button
                  class="btn-link"
                  onclick={() => (diffLimit += DIFF_PAGE_SIZE)}
                >
                  Show more
                </button>
              {/if}
            </div>
          {/if}
        {/if}
      </div>
    </div>
  {/if}

  <div class="list-container">
    {#if history.length === 0}
      <div class="empty">
        No snapshots yet. Snapshots save automatically when a scan finishes, or click Save Snapshot.
      </div>
    {:else}
      {#each historyWithDeltas as { snap, delta } (snap.id)}
        <div class="snap-item">
          <div class="snap-main">
            <div class="snap-title">
              <span>{snap.label}</span>
              {#if delta !== null}
                <span
                  class={[
                    'delta-pill',
                    {
                      up: delta > 0,
                      down: delta < 0,
                    },
                  ]}
                >
                  {formatDeltaBytes(delta)}
                </span>
              {/if}
            </div>
            <div class="snap-meta">
              {new Date(snap.createdAt).toLocaleString()} ·
              {snap.completedFolders}/{snap.totalFolders} folders ·
              {snap.totalUniqueItems} items
            </div>
          </div>
          <div class="snap-right">
            <div class="snap-size">{SizeCodec.humanize(snap.totalBytes)}</div>
            <div class="snap-actions">
              <button
                class="btn-mini"
                disabled={!currentUiState || currentUiState.folders.length === 0}
                onclick={() =>
                  (selectedBaselineId =
                    selectedBaselineId === snap.id ? null : snap.id)}
              >
                {selectedBaselineId === snap.id ? 'Comparing' : 'Compare'}
              </button>
              <button
                class="btn-mini"
                onclick={() => exportSnapshot(snap, 'csv')}
                title="Export snapshot CSV"
              >
                CSV
              </button>
              <button
                class="btn-mini"
                onclick={() => exportSnapshot(snap, 'json')}
                title="Export snapshot JSON"
              >
                JSON
              </button>
              <button
                class="btn-mini"
                onclick={() => handleDeleteSnapshot(snap.id)}
                title="Delete snapshot"
                aria-label="Delete snapshot"
              >
                <HugeIcon name="cancel" size={14} />
              </button>
            </div>
          </div>
        </div>
      {/each}
    {/if}
  </div>
</div>

<style>
  .history-wrap {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .snapshot-bar {
    display: flex;
    gap: 6px;
  }

  .snapshot-bar input {
    flex: 1;
    min-width: 0;
    height: 30px;
    padding: 0 9px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    font-size: 12px;
  }

  .btn-action,
  .btn-ghost,
  .btn-mini {
    border: 1px solid var(--border-strong);
    background: var(--surface);
    border-radius: var(--radius-sm);
    padding: 4px 9px;
    font-size: 12px;
    font-weight: 600;
    color: var(--text-secondary);
    cursor: pointer;
  }
  .btn-action:hover:not(:disabled),
  .btn-ghost:hover:not(:disabled),
  .btn-mini:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--text);
  }

  .btn-action:disabled,
  .btn-mini:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .btn-mini {
    min-height: 24px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--radius-sm);
    padding: 2px 7px;
    font-size: var(--text-xs);
    font-weight: 500;
  }

  .compare-box {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .compare-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 12px;
  }

  .compare-date {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .compare-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
  }

  .unchanged-toggle {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: var(--text-xs);
    color: var(--text-muted);
    cursor: pointer;
  }

  .diff-list {
    max-height: 180px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    border-top: 1px solid var(--border);
    padding-top: 4px;
  }

  .diff-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 5px 0;
    border-bottom: 1px solid var(--border);
  }
  .diff-row:last-child {
    border-bottom: none;
  }

  .diff-info {
    min-width: 0;
    flex: 1;
  }
  .diff-name {
    font-weight: 600;
    font-size: var(--text-sm);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .diff-path {
    font-size: var(--text-xs);
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .diff-metrics {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    flex-shrink: 0;
  }
  .diff-sub {
    font-size: var(--text-xs);
    color: var(--text-muted);
  }

  .diff-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 0 2px;
    font-size: var(--text-xs);
    color: var(--text-muted);
  }

  .btn-link {
    background: none;
    border: none;
    padding: 0;
    color: var(--primary);
    font-size: var(--text-xs);
    cursor: pointer;
  }
  .btn-link:hover {
    text-decoration: underline;
  }

  .delta,
  .delta-pill {
    font-weight: 700;
    font-size: var(--text-xs);
    color: var(--text-muted);
  }
  .delta.up,
  .delta-pill.up {
    color: var(--warning);
  }
  .delta.down,
  .delta-pill.down {
    color: var(--success);
  }

  .delta-pill {
    background: var(--surface-alt);
    padding: 1px 6px;
    border-radius: 999px;
    font-size: var(--text-xs);
  }

  .list-container {
    max-height: clamp(260px, 44vh, 480px);
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }

  .empty {
    padding: 16px 10px;
    text-align: center;
    color: var(--text-muted);
    font-size: var(--text-sm);
    text-wrap: pretty;
  }

  .snap-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--border);
  }
  .snap-item:last-child {
    border-bottom: none;
  }

  .snap-main {
    min-width: 0;
    flex: 1;
  }

  .snap-title {
    display: flex;
    align-items: center;
    gap: 6px;
    font-weight: 600;
    font-size: var(--text-base);
  }

  .snap-meta {
    font-size: var(--text-xs);
    color: var(--text-muted);
    margin-top: 2px;
  }

  .snap-right {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
    flex-shrink: 0;
  }

  .snap-size {
    font-weight: 700;
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }

  .snap-actions {
    display: flex;
    gap: 4px;
  }

  @container panel (width <= 340px) {
    .snapshot-bar {
      flex-wrap: wrap;
    }
    .snapshot-bar input {
      flex-basis: 100%;
    }
  }

  @container panel (width >= 480px) {
    .snap-right {
      flex-direction: row;
      align-items: center;
      gap: 10px;
    }
  }
</style>
