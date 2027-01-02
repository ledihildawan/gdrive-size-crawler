<script lang="ts">
  import { FileCatalog } from '../../lib/file-catalog';
  import {
    DriveScope,
    FileCategory,
    type CatalogQueryResult,
    type FileSortKey,
    type SortDir,
    type SortOption,
  } from '../../lib/types';
  import {
    formatCategoryLabel,
    formatScopeLabel,
    SizeCodec,
  } from '../../lib/utils';
  import HugeIcon, { type HugeIconName } from './HugeIcon.svelte';
  import SortControl from './SortControl.svelte';

  const PAGE_SIZE = 50;
  const FILE_SORT_OPTIONS: readonly SortOption<FileSortKey>[] = [
    { value: 'size', label: 'Size' },
    { value: 'name', label: 'Name' },
    { value: 'ext', label: 'Ext' },
  ];

  let {
    accountKey,
    scopeFilter,
    refreshToken,
    onOpenUrl,
  }: {
    accountKey: string;
    scopeFilter: DriveScope | 'all';
    refreshToken: number;
    onOpenUrl?: (url: string) => void;
  } = $props();

  let selectedCategory = $state<FileCategory | 'all'>('all');
  let selectedExt = $state<string | 'all'>('all');
  let searchQuery = $state<string>('');
  let sortBy = $state<FileSortKey>('size');
  let sortDir = $state<SortDir>('desc');
  let fileLimit = $state<number>(PAGE_SIZE);
  let loading = $state<boolean>(false);
  let loadError = $state<string>('');
  let result = $state<CatalogQueryResult>({
    totalFiles: 0,
    totalBytes: 0,
    filteredFiles: 0,
    filteredBytes: 0,
    categories: [],
    topExtensions: [],
    files: [],
  });

  $effect(() => {
    void accountKey;
    void scopeFilter;
    void selectedCategory;
    void selectedExt;
    void searchQuery;
    void sortBy;
    void sortDir;
    void fileLimit;
    void refreshToken;

    let cancelled = false;
    loading = true;
    loadError = '';

    void FileCatalog.queryAccount(accountKey, {
      scope: scopeFilter,
      category: selectedCategory,
      ext: selectedExt,
      query: searchQuery,
      sortBy,
      sortDir,
      limit: fileLimit,
    })
      .then((res) => {
        if (!cancelled) {
          result = res;
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          loadError =
            err instanceof Error ? err.message : 'Failed to load file catalog.';
        }
      })
      .finally(() => {
        if (!cancelled) loading = false;
      });

    return () => {
      cancelled = true;
    };
  });

  const toggleCategory = (cat: FileCategory) => {
    selectedCategory = selectedCategory === cat ? 'all' : cat;
    selectedExt = 'all';
    fileLimit = PAGE_SIZE;
  };

  const toggleExt = (ext: string) => {
    selectedExt = selectedExt === ext ? 'all' : ext;
    fileLimit = PAGE_SIZE;
  };

  const fileUrl = (id: string) => {
    const idx = accountKey.match(/^u(\d+)$/)?.[1];
    return idx && idx !== '0'
      ? `https://drive.google.com/file/d/${id}/view?authuser=${idx}`
      : `https://drive.google.com/file/d/${id}/view`;
  };

  const pct = (bytes: number, total: number): number => {
    if (!total || total <= 0) return 0;
    return Math.min(100, Math.max(1, Math.round((bytes / total) * 100)));
  };

  const CATEGORY_COLOR_VARS: Record<FileCategory, string> = {
    [FileCategory.VIDEO]: '--h: 22; --c: 0.19;',
    [FileCategory.IMAGE]: '--h: 325; --c: 0.18;',
    [FileCategory.AUDIO]: '--h: 290; --c: 0.18;',
    [FileCategory.ARCHIVE]: '--h: 65; --c: 0.18;',
    [FileCategory.DOCUMENT]: '--h: 258; --c: 0.19;',
    [FileCategory.CODE]: '--h: 155; --c: 0.18;',
    [FileCategory.OTHER]: '--h: 240; --c: 0.04;',
  };

  const categoryStyle = (category: FileCategory): string =>
    CATEGORY_COLOR_VARS[category] ?? CATEGORY_COLOR_VARS[FileCategory.OTHER];

  const CATEGORY_ICON: Record<FileCategory, HugeIconName> = {
    [FileCategory.VIDEO]: 'file-video',
    [FileCategory.IMAGE]: 'file-image',
    [FileCategory.AUDIO]: 'file-audio',
    [FileCategory.ARCHIVE]: 'file-archive',
    [FileCategory.DOCUMENT]: 'file-document',
    [FileCategory.CODE]: 'file-code',
    [FileCategory.OTHER]: 'file-other',
  };

  const categoryIcon = (category: FileCategory): HugeIconName =>
    CATEGORY_ICON[category] ?? 'file-other';
</script>

<div class="files-panel">
  <div class="toolbar">
    <input
      type="search"
      placeholder="Filter files by name or ext..."
      bind:value={searchQuery}
    />
    <SortControl
      bind:value={sortBy}
      bind:dir={sortDir}
      options={FILE_SORT_OPTIONS}
      ariaLabel="Sort files"
    />
  </div>

  {#if loadError}
    <div class="empty">{loadError}</div>
  {:else if result.totalFiles === 0 && !loading}
    <div class="empty">
      No cataloged files yet. Run a scan to index files and extensions into
      IndexedDB.
    </div>
  {:else}
    {#if result.categories.length > 0}
      {#if result.totalBytes > 0}
        <div
          class="cat-bar"
          role="img"
          aria-label="Storage breakdown by file category"
        >
          {#each result.categories as cat (cat.category)}
            <button
              type="button"
              class={{
                'cat-seg': true,
                dimmed:
                  selectedCategory !== 'all' &&
                  selectedCategory !== cat.category,
              }}
              style={`flex-grow:${Math.max(1, cat.bytes)}; ${categoryStyle(cat.category)}`}
              onclick={() => toggleCategory(cat.category)}
              title={`${formatCategoryLabel(cat.category)}: ${SizeCodec.humanize(cat.bytes)} (${pct(cat.bytes, result.totalBytes)}%)`}
              aria-label={`Filter ${formatCategoryLabel(cat.category)}`}
              aria-pressed={selectedCategory === cat.category}
            ></button>
          {/each}
        </div>
      {/if}

      <div class="cat-breakdown" role="group" aria-label="File categories">
        {#each result.categories as cat (cat.category)}
          <button
            class={{
              'cat-row': true,
              active: selectedCategory === cat.category,
              dimmed:
                selectedCategory !== 'all' &&
                selectedCategory !== cat.category,
            }}
            onclick={() => toggleCategory(cat.category)}
            aria-pressed={selectedCategory === cat.category}
            title={`${cat.count} files · ${SizeCodec.humanize(cat.bytes)} (${pct(cat.bytes, result.totalBytes)}% of scanned)`}
          >
            <span class="cat-row-left">
              <span class="cat-dot" style={categoryStyle(cat.category)}></span>
              <span class="cat-name">{formatCategoryLabel(cat.category)}</span>
            </span>
            <span class="cat-row-right">
              <span class="cat-meta">
                {SizeCodec.humanize(cat.bytes)}
              </span>
              <HugeIcon name="chevron-right" size={12} />
            </span>
          </button>
        {/each}
      </div>
    {/if}

    {#if result.topExtensions.length > 0}
      <div class="ext-row" role="group" aria-label="Top extensions">
        {#each result.topExtensions as item (item.ext)}
          <button
            class={{ 'ext-chip': true, active: selectedExt === item.ext }}
            onclick={() => toggleExt(item.ext)}
            title={`${item.count} files · ${SizeCodec.humanize(item.bytes)}`}
          >
            <span>{item.ext === '(none)' ? 'no ext' : `.${item.ext}`}</span>
            <span class="ext-count">{item.count}</span>
          </button>
        {/each}
      </div>
    {/if}

    <div class="list-container">
      {#if result.files.length === 0}
        <div class="empty">No matching files found.</div>
      {:else}
        {#each result.files as file (file.id)}
          <div class="file-row">
            <span class="file-icon" style={categoryStyle(file.category)}>
              <HugeIcon name={categoryIcon(file.category)} size={15} />
            </span>
            <div class="file-main">
              <div class="file-name">
                <a
                  href={fileUrl(file.id)}
                  onclick={(e) => {
                    if (onOpenUrl) {
                      e.preventDefault();
                      onOpenUrl(fileUrl(file.id));
                    }
                  }}
                >
                  {file.name}
                </a>
              </div>
              <div class="file-meta">
                <span class="badge-ext">
                  {file.ext ? `.${file.ext}` : 'no ext'}
                </span>
                <span>{formatCategoryLabel(file.category)}</span>
                <span>·</span>
                <span>{formatScopeLabel(file.scope)}</span>
              </div>
            </div>
            <div class="file-size">{SizeCodec.humanize(file.bytes)}</div>
          </div>
        {/each}
        <div class="list-summary">
          <span>
            Showing {result.files.length} of {result.filteredFiles === 1 ? '1 file' : `${result.filteredFiles} files`} ({SizeCodec.humanize(result.filteredBytes)})
          </span>
          {#if result.filteredFiles > fileLimit}
            <button
              class="btn-link"
              onclick={() => (fileLimit += PAGE_SIZE)}
            >
              Show {Math.min(PAGE_SIZE, result.filteredFiles - fileLimit)} more
            </button>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .files-panel {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
    flex: 1;
  }

  .toolbar {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .toolbar input {
    flex: 1;
    min-width: 0;
    height: 30px;
    padding: 0 9px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    font-size: 12px;
  }

  .cat-bar {
    display: flex;
    gap: 2px;
    height: 10px;
    border-radius: 999px;
    overflow: hidden;
    background: var(--surface-alt);
  }

  .cat-seg {
    --l: 0.62;
    min-width: 6px;
    height: 100%;
    padding: 0;
    border: none;
    background: var(--evenlch);
    cursor: pointer;
    transition: opacity 0.15s ease, filter 0.15s ease;
  }

  .cat-seg:hover {
    filter: brightness(1.08);
  }

  .cat-seg.dimmed {
    opacity: 0.3;
  }

  .cat-dot {
    --l: 0.62;
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--evenlch);
    flex-shrink: 0;
  }

  .cat-breakdown {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px;
  }

  .cat-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 5px 8px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    font-size: var(--text-xs);
    cursor: pointer;
    transition:
      border-color 0.15s ease,
      background-color 0.15s ease,
      opacity 0.15s ease;
  }

  .cat-row:hover {
    background: var(--surface-hover);
  }

  .cat-row.active {
    border-color: var(--primary);
    background: var(--primary-soft);
    color: var(--primary);
  }

  .cat-row.dimmed {
    opacity: 0.55;
  }

  .cat-row-left,
  .cat-row-right {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  .cat-name {
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .ext-row {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .ext-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 8px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    font-size: var(--text-xs);
    cursor: pointer;
    transition:
      border-color 0.15s ease,
      background-color 0.15s ease;
  }

  .ext-chip.active {
    border-color: var(--primary);
    background: var(--primary-soft);
    color: var(--primary);
  }

  .cat-meta,
  .ext-count {
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }

  .file-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--border);
  }

  .file-icon {
    --l: 0.93;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: 8px;
    flex-shrink: 0;
    background: var(--evenlch);
    color: oklch(0.46 var(--c) var(--h));
  }

  @media (prefers-color-scheme: dark) {
    .file-icon {
      --l: 0.24;
      color: oklch(0.76 var(--c) var(--h));
    }
  }

  .file-row:last-child {
    border-bottom: none;
  }

  .file-main {
    min-width: 0;
    flex: 1;
  }

  .file-name {
    font-size: var(--text-sm);
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .file-name a {
    color: var(--text);
    text-decoration: none;
  }

  .file-name a:hover {
    text-decoration: underline;
    color: var(--primary);
  }

  .file-meta {
    display: flex;
    align-items: center;
    gap: 5px;
    margin-top: 2px;
    font-size: var(--text-xs);
    color: var(--text-muted);
  }

  .badge-ext {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--surface-alt);
    color: var(--text);
  }

  .file-size {
    flex-shrink: 0;
    font-size: var(--text-sm);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--text);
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

  .btn-link {
    background: none;
    border: none;
    padding: 0;
    color: var(--primary);
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .btn-link:hover {
    text-decoration: underline;
  }

  .empty {
    padding: 20px 12px;
    text-align: center;
    color: var(--text-muted);
    font-size: var(--text-sm);
    text-wrap: pretty;
  }
</style>
