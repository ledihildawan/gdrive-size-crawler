<script lang="ts">
  import {
    buildExportPayloadFromSnapshot,
    buildExportPayloadFromUiState,
    formatExportCSV,
    formatExportJSON,
  } from '../../lib/export';
  import { Storage } from '../../lib/storage';
  import {
    DEFAULT_ACCOUNT_KEY,
    DriveScope,
    NodeStatus,
    Phase,
    Strategy,
    type CommandResponse,
    type CrawlerCommand,
    type CrawlerUiState,
    type FolderSortKey,
    type ScanSnapshot,
    type SortDir,
    type SortOption,
  } from '../../lib/types';
  import {
    buildDriveFolderUrl,
    compareFolderRows,
    downloadFile,
    extractAccountKey,
    formatAccountLabel,
    formatScopeLabel,
    SizeCodec,
  } from '../../lib/utils';
  import FilesPanel from './FilesPanel.svelte';
  import FolderTreeView from './FolderTreeView.svelte';
  import HistoryPanel from './HistoryPanel.svelte';
  import HugeIcon from './HugeIcon.svelte';
  import SortControl from './SortControl.svelte';

  const FOLDER_SORT_OPTIONS: readonly SortOption<FolderSortKey>[] = [
    { value: 'subtree', label: 'Subtree Size' },
    { value: 'direct', label: 'Direct Size' },
    { value: 'name', label: 'Path' },
    { value: 'status', label: 'Status' },
  ];

  const LIST_PAGE_SIZE = 50;

  let selectedAccountKey = $state<string>(DEFAULT_ACCOUNT_KEY);
  let knownAccounts = $state<string[]>([DEFAULT_ACCOUNT_KEY]);
  let uiState = $state<CrawlerUiState | null>(null);
  let history = $state<ScanSnapshot[]>([]);
  let driveTabId = $state<number | null>(null);
  let backgroundDriveTabId = $state<number | null>(null);
  let driveTabUrl = $state<string>('');
  let errorMsg = $state<string>('');
  let busy = $state<boolean>(false);

  let activeTab = $state<'folders' | 'files' | 'queue' | 'history'>('folders');
  let viewMode = $state<'tree' | 'list'>('tree');
  let scopeFilter = $state<'all' | DriveScope>('all');
  let searchQuery = $state<string>('');
  let sortBy = $state<FolderSortKey>('subtree');
  let sortDir = $state<SortDir>('desc');
  let listLimit = $state<number>(LIST_PAGE_SIZE);
  let queueLimit = $state<number>(LIST_PAGE_SIZE);
  let rescanInput = $state<string>('');
  let showSettings = $state<boolean>(false);
  let includeAncestors = $state<boolean>(false);
  let resetDialog = $state<HTMLDialogElement | null>(null);

  $effect(() => {
    void searchQuery;
    void sortBy;
    void sortDir;
    void scopeFilter;
    listLimit = LIST_PAGE_SIZE;
  });

  let minDelayInput = $state<number>(1);
  let maxDelayInput = $state<number>(3);
  let idleLimitInput = $state<number>(2);
  let notificationsEnabled = $state<boolean>(true);

  const isDriveConnected = $derived(driveTabId !== null);

  const hasSharedDrives = $derived(
    (uiState?.folders ?? []).some(
      (f) => f.scope === DriveScope.SHARED_DRIVES,
    ),
  );

  const hasMixedScopes = $derived.by(() => {
    const scopes = new Set((uiState?.folders ?? []).map((f) => f.scope));
    return scopes.size > 1;
  });

  const scopedFolders = $derived.by(() => {
    const list = uiState?.folders ?? [];
    if (scopeFilter === 'all') return list;
    return list.filter((f) => f.scope === scopeFilter);
  });

  const scopedSummary = $derived.by(() => {
    if (!uiState) {
      return {
        totalSize: '0 B',
        totalUniqueItems: 0,
        completedFolders: 0,
        totalFolders: 0,
      };
    }
    if (scopeFilter === 'all') return uiState.summary;

    const totalBytes = scopedFolders.reduce((sum, f) => sum + f.rawBytes, 0);
    const totalUniqueItems = scopedFolders.reduce(
      (sum, f) => sum + f.itemsCount,
      0,
    );
    const completedFolders = scopedFolders.filter(
      (f) => f.status === NodeStatus.DONE,
    ).length;

    return {
      totalSize: SizeCodec.humanize(totalBytes),
      totalUniqueItems,
      completedFolders,
      totalFolders: scopedFolders.length,
    };
  });

  const filteredFolders = $derived.by(() => {
    const list = scopedFolders;
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? list.filter(
          (f) =>
            f.name.toLowerCase().includes(q) ||
            f.path.toLowerCase().includes(q) ||
            f.id.toLowerCase().includes(q),
        )
      : [...list];

    filtered.sort((a, b) =>
      compareFolderRows(a, b, sortBy, sortDir, 'path'),
    );

    return filtered;
  });

  const quotaInfo = $derived.by(() => {
    const q = uiState?.quota;
    if (!q || scopeFilter === DriveScope.SHARED_WITH_ME) return null;
    const pct =
      q.totalBytes > 0
        ? Math.min(100, Math.round((q.usedBytes / q.totalBytes) * 100))
        : 0;
    const scannedBytes = (uiState?.folders ?? [])
      .filter((f) => f.scope === DriveScope.MY_DRIVE)
      .reduce((sum, f) => sum + f.rawBytes, 0);
    const unscannedBytes = Math.max(0, q.usedBytes - scannedBytes);
    const freeBytes = Math.max(0, q.totalBytes - q.usedBytes);
    const usedTotalPct =
      q.totalBytes > 0 ? Math.min(100, (q.usedBytes / q.totalBytes) * 100) : 0;
    const scannedBarPct =
      q.totalBytes > 0 && scannedBytes > 0
        ? Math.min(
            usedTotalPct,
            Math.max(1.5, (scannedBytes / q.totalBytes) * 100),
          )
        : 0;
    const unscannedBarPct = Math.max(0, usedTotalPct - scannedBarPct);
    return {
      ...q,
      pct,
      scannedBarPct,
      unscannedBarPct,
      scannedText: SizeCodec.humanize(scannedBytes),
      unscannedText: SizeCodec.humanize(unscannedBytes),
      freeText: SizeCodec.humanize(freeBytes),
    };
  });

  const primaryAction = $derived.by(() => {
    if (uiState?.running) {
      return {
        kind: 'pause' as const,
        label: 'Pause',
        icon: 'pause' as const,
        btnClass: 'btn btn-warning flex-1',
      };
    }
    if ((uiState?.queue.length ?? 0) > 0) {
      return {
        kind: 'start' as const,
        label: 'Resume Scan',
        icon: 'play' as const,
        btnClass: 'btn btn-primary flex-1',
      };
    }
    const activeId = uiState?.activeFolder?.id;
    const isActiveDone =
      Boolean(activeId) &&
      (uiState?.folders ?? []).some(
        (f) => f.id === activeId && f.status === NodeStatus.DONE,
      );
    if (isActiveDone && activeId) {
      return {
        kind: 'rescan' as const,
        label: 'Rescan Folder',
        icon: 'refresh' as const,
        btnClass: 'btn btn-primary flex-1',
        folderId: activeId,
      };
    }
    return {
      kind: 'start' as const,
      label: 'Start Scan',
      icon: 'play' as const,
      btnClass: 'btn btn-primary flex-1',
    };
  });

  const visibleListFolders = $derived(filteredFolders.slice(0, listLimit));
  const visibleQueueItems = $derived((uiState?.queue ?? []).slice(0, queueLimit));

  const parentPathOf = (fullPath: string, name: string): string => {
    const suffix = ` > ${name}`;
    if (fullPath.endsWith(suffix)) {
      return fullPath.slice(0, fullPath.length - suffix.length) || '/';
    }
    return fullPath;
  };

  const syncDelayInputs = (state: CrawlerUiState | null) => {
    if (!state) return;
    minDelayInput = state.minDelaySec;
    maxDelayInput = state.maxDelaySec;
    idleLimitInput = state.idleLimit;
  };

  const refreshActiveDriveTab = async () => {
    try {
      const tabs = await browser.tabs.query({
        active: true,
        currentWindow: true,
      });
      const tab = tabs[0];
      if (tab?.id && tab.url?.startsWith('https://drive.google.com/')) {
        driveTabId = tab.id;
        backgroundDriveTabId = null;
        driveTabUrl = tab.url;
        const tabAcc = extractAccountKey(tab.url);
        selectedAccountKey = tabAcc;
        if (!knownAccounts.includes(tabAcc)) {
          knownAccounts = [...knownAccounts, tabAcc].toSorted();
        }
        const res = (await browser.tabs.sendMessage(tab.id, {
          type: 'GET_STATE',
        } satisfies CrawlerCommand)) as CommandResponse | undefined;
        if (res?.ok && res.state) {
          uiState = res.state;
          syncDelayInputs(res.state);
          errorMsg = '';
        }
      } else {
        driveTabId = null;
        driveTabUrl = tab?.url ?? '';
        const bgTabs = await browser.tabs.query({
          currentWindow: true,
          url: 'https://drive.google.com/*',
        });
        const bgMatch =
          bgTabs.find(
            (t) =>
              t.id &&
              extractAccountKey(t.url) === selectedAccountKey,
          ) ?? bgTabs[0];
        backgroundDriveTabId = bgMatch?.id ?? null;
      }
    } catch {
      driveTabId = null;
      backgroundDriveTabId = null;
    }
  };

  const sendCommand = async (cmd: CrawlerCommand): Promise<CommandResponse | null> => {
    if (!driveTabId) {
      errorMsg = 'Open a Google Drive tab first (https://drive.google.com).';
      return null;
    }
    busy = true;
    errorMsg = '';
    try {
      const res = (await browser.tabs.sendMessage(
        driveTabId,
        cmd,
      )) as CommandResponse;
      if (!res?.ok) {
        errorMsg = res?.error || 'Command failed.';
        return res;
      }
      if (res.state) {
        uiState = res.state;
        syncDelayInputs(res.state);
      }
      return res;
    } catch (err) {
      errorMsg =
        err instanceof Error
          ? err.message
          : 'Could not reach Google Drive tab. Try reloading the Drive tab.';
      return null;
    } finally {
      busy = false;
    }
  };

  const handleExport = async (format: 'csv' | 'json') => {
    const activeScope = scopeFilter === 'all' ? undefined : scopeFilter;
    if (isDriveConnected) {
      const res = await sendCommand({
        type: format === 'csv' ? 'EXPORT_CSV' : 'EXPORT_JSON',
        includeAncestors,
        scope: activeScope,
      });
      if (res?.ok && res.exportData) {
        downloadFile(
          res.exportData.content,
          res.exportData.mime,
          res.exportData.filename,
        );
      }
      return;
    }

    busy = true;
    errorMsg = '';
    try {
      const snapshot = await Storage.loadSnapshot(selectedAccountKey);
      const payload = snapshot
        ? buildExportPayloadFromSnapshot(snapshot, {
            includeAncestors,
            scope: activeScope,
          })
        : uiState
          ? buildExportPayloadFromUiState(uiState, { scope: activeScope })
          : null;

      if (!payload || payload.folders.length === 0) {
        errorMsg = 'No saved folder data available to export.';
        return;
      }

      const suffix = activeScope ? `-${activeScope}` : '';
      if (format === 'csv') {
        const csv = formatExportCSV(payload);
        if (!csv) {
          errorMsg = 'No folder data to export.';
          return;
        }
        downloadFile(
          csv,
          'text/csv;charset=utf-8;',
          `drive-folders${suffix}.csv`,
        );
      } else {
        downloadFile(
          formatExportJSON(payload),
          'application/json;charset=utf-8;',
          `drive-folders${suffix}.json`,
        );
      }
    } finally {
      busy = false;
    }
  };

  const handleRescanSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    const target = rescanInput.trim();
    if (!target) return;
    const res = await sendCommand({ type: 'RESCAN', urlOrId: target });
    if (res?.ok) rescanInput = '';
  };

  const applyTimingSettings = async () => {
    await sendCommand({
      type: 'SET_DELAY',
      minSec: minDelayInput,
      maxSec: maxDelayInput,
    });
    await sendCommand({
      type: 'SET_IDLE_LIMIT',
      seconds: idleLimitInput,
    });
  };

  const openDriveTab = async () => {
    await browser.tabs.create({ url: 'https://drive.google.com/drive/my-drive' });
  };

  const focusBackgroundDriveTab = async () => {
    if (!backgroundDriveTabId) return;
    await browser.tabs.update(backgroundDriveTabId, { active: true });
  };

  const isDriveSpaUrl = (url: string): boolean => {
    try {
      const parsed = new URL(url);
      return (
        parsed.origin === 'https://drive.google.com' &&
        parsed.pathname.startsWith('/drive/')
      );
    } catch {
      return false;
    }
  };

  const openInDriveTab = async (url: string, event?: MouseEvent) => {
    event?.preventDefault();
    const targetIsSpa = isDriveSpaUrl(url);
    const targetId = driveTabId ?? backgroundDriveTabId;
    if (targetId !== null) {
      let currentUrl = driveTabId !== null ? driveTabUrl : '';
      if (targetId === backgroundDriveTabId) {
        const bgTab = await browser.tabs.update(targetId, { active: true });
        currentUrl = bgTab?.url ?? '';
      }
      if (targetIsSpa && isDriveSpaUrl(currentUrl)) {
        try {
          const res = (await browser.tabs.sendMessage(targetId, {
            type: 'NAVIGATE',
            url,
          } satisfies CrawlerCommand)) as CommandResponse | undefined;
          if (res?.ok) {
            driveTabUrl = url;
            if (res.state) uiState = res.state;
            return;
          }
        } catch {
          // Fallback to tab URL update if content script is unavailable
        }
      }
      await browser.tabs.update(targetId, { url, active: true });
      driveTabUrl = url;
      return;
    }
    const tabs = await browser.tabs.query({
      active: true,
      currentWindow: true,
    });
    const currentTabId = tabs[0]?.id;
    if (currentTabId) {
      await browser.tabs.update(currentTabId, { url });
    } else {
      await browser.tabs.create({ url });
    }
  };

  const confirmReset = async () => {
    resetDialog?.close();
    await sendCommand({ type: 'RESET' });
  };

  $effect(() => {
    void Storage.getNotificationsEnabled().then((enabled) => {
      notificationsEnabled = enabled;
    });
    void Storage.getKnownAccounts().then((accounts) => {
      knownAccounts = accounts;
    });
    void refreshActiveDriveTab();

    const onActivated = () => {
      void refreshActiveDriveTab();
    };
    const onUpdated = (_tabId: number, changeInfo: { status?: string }) => {
      if (changeInfo.status === 'complete') {
        void refreshActiveDriveTab();
      }
    };

    browser.tabs.onActivated.addListener(onActivated);
    browser.tabs.onUpdated.addListener(onUpdated);

    return () => {
      browser.tabs.onActivated.removeListener(onActivated);
      browser.tabs.onUpdated.removeListener(onUpdated);
    };
  });

  $effect(() => {
    const acc = selectedAccountKey;
    void Storage.getHistory(acc).then((savedHistory) => {
      history = savedHistory;
    });
    void Storage.loadUiState(acc).then((saved) => {
      uiState = saved;
      syncDelayInputs(saved);
    });

    const unwatch = Storage.watchUiState(acc, (next) => {
      uiState = next;
    });
    const unwatchHistory = Storage.watchHistory(acc, (next) => {
      history = next;
    });

    return () => {
      unwatch();
      unwatchHistory();
    };
  });

  const phaseBadgeClass = (phase?: Phase) => {
    if (phase === Phase.SCANNING) return 'badge-scanning';
    if (phase === Phase.COOLDOWN) return 'badge-cooldown';
    if (phase === Phase.HALTED) return 'badge-done';
    return 'badge-idle';
  };
</script>

<div class="panel">
  <header class="header">
    <div class="title-row">
      <h1>Drive Folder Size</h1>
      <div class="header-badges">
        {#if !isDriveConnected && knownAccounts.length > 1}
          <select
            class="account-select"
            bind:value={selectedAccountKey}
            aria-label="Select Google Drive account"
            title="Switch offline account profile"
          >
            {#each knownAccounts as acc (acc)}
              <option value={acc}>{formatAccountLabel(acc)}</option>
            {/each}
          </select>
        {:else}
          <span class="account-pill" title="Active Google Drive account profile">
            {formatAccountLabel(selectedAccountKey)}
          </span>
        {/if}
        <span class={`badge ${phaseBadgeClass(uiState?.phase)}`}>
          <span class="status-dot"></span>
          {#if uiState?.phase === Phase.COOLDOWN && uiState.remainingSec > 0}
            COOLDOWN {uiState.remainingSec}s
          {:else}
            {uiState?.phase ?? Phase.IDLE}
          {/if}
        </span>
      </div>
    </div>

    {#if !isDriveConnected}
      <div class="connect-banner">
        {#if backgroundDriveTabId !== null}
          <span>
            {#if uiState?.running}
              Scanning {formatAccountLabel(selectedAccountKey)} in background tab.
            {:else}
              Offline viewer — Drive tab open in background.
            {/if}
          </span>
          <button
            class="btn btn-sm btn-primary"
            onclick={focusBackgroundDriveTab}
          >
            Focus Drive Tab
          </button>
        {:else}
          <span>Offline viewer — no Google Drive tab open.</span>
          <button class="btn btn-sm btn-primary" onclick={openDriveTab}>
            Open Drive
          </button>
        {/if}
      </div>
    {/if}

    {#if errorMsg}
      <div class="error-banner" role="alert">{errorMsg}</div>
    {/if}
  </header>

  {#if uiState?.activeFolder}
    <section class="card active-card">
      <div class="active-name" title={uiState.activeFolder.path}>
        {uiState.activeFolder.name}
      </div>
      <div class="active-path" title={uiState.activeFolder.path}>
        {parentPathOf(uiState.activeFolder.path, uiState.activeFolder.name)}
      </div>
      {#if uiState.notice}
        <div class="notice" aria-live="polite">{uiState.notice}</div>
      {/if}
    </section>
  {/if}

  <section class="controls">
    <button
      class={primaryAction.btnClass}
      disabled={busy || !isDriveConnected}
      onclick={() => {
        if (primaryAction.kind === 'pause') {
          void sendCommand({ type: 'STOP' });
        } else if (primaryAction.kind === 'rescan') {
          void sendCommand({ type: 'RESCAN', urlOrId: primaryAction.folderId });
        } else {
          void sendCommand({ type: 'START' });
        }
      }}
    >
      <HugeIcon name={primaryAction.icon} size={15} />
      <span>{primaryAction.label}</span>
    </button>

    {#if uiState?.phase === Phase.COOLDOWN}
      <button
        class="btn btn-secondary"
        disabled={busy || !isDriveConnected}
        onclick={() => sendCommand({ type: 'SKIP' })}
      >
        <HugeIcon name="next" size={15} />
        <span>Skip</span>
      </button>
    {/if}

    <button
      class="btn btn-secondary"
      disabled={busy || !isDriveConnected}
      onclick={() => resetDialog?.showModal()}
      title="Clear all saved progress"
    >
      Reset
    </button>

    <button
      class="btn btn-icon"
      onclick={() => (showSettings = !showSettings)}
      title="Crawler settings & rescan by URL"
      aria-label="Toggle settings"
      aria-expanded={showSettings}
    >
      <HugeIcon name="settings" size={16} />
    </button>
  </section>

  {#if showSettings}
    <section class="card settings-card">
      <form class="rescan-form" onsubmit={handleRescanSubmit}>
        <input
          type="text"
          placeholder="Paste folder URL or ID to rescan..."
          bind:value={rescanInput}
          disabled={!isDriveConnected}
        />
        <button
          type="submit"
          class="btn btn-sm btn-secondary"
          disabled={busy || !isDriveConnected || !rescanInput.trim()}
        >
          Rescan
        </button>
      </form>

      <div class="setting-row">
        <span>Strategy</span>
        <div class="segmented">
          <button
            class={{ active: uiState?.strategy === Strategy.BFS }}
            disabled={!isDriveConnected}
            onclick={() => sendCommand({ type: 'SET_STRATEGY', strategy: Strategy.BFS })}
          >
            BFS
          </button>
          <button
            class={{ active: uiState?.strategy === Strategy.DFS }}
            disabled={!isDriveConnected}
            onclick={() => sendCommand({ type: 'SET_STRATEGY', strategy: Strategy.DFS })}
          >
            DFS
          </button>
        </div>
      </div>

      <div class="setting-row">
        <label class="checkbox-label">
          <input
            type="checkbox"
            checked={uiState?.autoScroll ?? true}
            disabled={!isDriveConnected}
            onchange={(e) =>
              sendCommand({
                type: 'SET_SCROLL',
                enabled: (e.currentTarget as HTMLInputElement).checked,
              })}
          />
          Auto Scroll
        </label>

        <label class="checkbox-label">
          <input
            type="checkbox"
            checked={uiState?.autoCrawl ?? true}
            disabled={!isDriveConnected}
            onchange={(e) =>
              sendCommand({
                type: 'SET_CRAWL',
                enabled: (e.currentTarget as HTMLInputElement).checked,
              })}
          />
          Auto Next Folder
        </label>
      </div>

      <div class="setting-row">
        <label class="checkbox-label">
          <input
            type="checkbox"
            checked={notificationsEnabled}
            onchange={(e) => {
              const checked = (e.currentTarget as HTMLInputElement).checked;
              notificationsEnabled = checked;
              void Storage.setNotificationsEnabled(checked);
            }}
          />
          Desktop Notifications
        </label>

        <label
          class="checkbox-label"
          title="Compact completed folder item maps to reduce RAM and storage usage"
        >
          <input
            type="checkbox"
            checked={uiState?.memoryLight ?? true}
            disabled={!isDriveConnected}
            onchange={(e) =>
              sendCommand({
                type: 'SET_MEMORY_LIGHT',
                enabled: (e.currentTarget as HTMLInputElement).checked,
              })}
          />
          Memory-Light
        </label>
      </div>

      <div class="setting-grid">
        <label>
          Min Delay (s)
          <input type="number" min="0" max="60" bind:value={minDelayInput} />
        </label>
        <label>
          Max Delay (s)
          <input type="number" min="0" max="60" bind:value={maxDelayInput} />
        </label>
        <label>
          Idle Limit (s)
          <input type="number" min="1" max="30" bind:value={idleLimitInput} />
        </label>
      </div>
      <button
        class="btn btn-sm btn-secondary"
        disabled={!isDriveConnected}
        onclick={applyTimingSettings}
      >
        Apply Timing
      </button>
    </section>
  {/if}

  <div class="scope-bar segmented" role="group" aria-label="Drive scope filter">
    <button
      class={{ active: scopeFilter === 'all' }}
      onclick={() => (scopeFilter = 'all')}
    >
      All
    </button>
    <button
      class={{ active: scopeFilter === DriveScope.MY_DRIVE }}
      onclick={() => (scopeFilter = DriveScope.MY_DRIVE)}
    >
      My Drive
    </button>
    <button
      class={{ active: scopeFilter === DriveScope.SHARED_WITH_ME }}
      onclick={() => (scopeFilter = DriveScope.SHARED_WITH_ME)}
    >
      Shared with me
    </button>
    {#if hasSharedDrives}
      <button
        class={{ active: scopeFilter === DriveScope.SHARED_DRIVES }}
        onclick={() => (scopeFilter = DriveScope.SHARED_DRIVES)}
      >
        Shared Drives
      </button>
    {/if}
  </div>

  <section class="stats-strip" aria-label="Scan summary">
    <div class="stat-cell">
      <span class="stat-lbl">Unique Size</span>
      <span class="stat-val">{scopedSummary.totalSize}</span>
    </div>
    <div class="stat-cell">
      <span class="stat-lbl">Unique Files</span>
      <span class="stat-val">{scopedSummary.totalUniqueItems}</span>
    </div>
    <div class="stat-cell">
      <span class="stat-lbl">Scanned</span>
      <span class="stat-val">
        {scopedSummary.completedFolders}<span class="stat-muted">/{scopedSummary.totalFolders}</span>
      </span>
    </div>
  </section>

  {#if quotaInfo}
    <div
      class="quota-strip"
      title={`Scanned: ${quotaInfo.scannedText} · Unscanned/Other: ${quotaInfo.unscannedText} · Free: ${quotaInfo.freeText}`}
    >
      <div class="quota-row">
        <div class="quota-hero">
          <span class="quota-lbl">Drive Storage</span>
          {#if quotaInfo.totalBytes > 0}
            <span class="quota-pct">{quotaInfo.pct}%</span>
          {/if}
        </div>
        <span class="quota-val">
          {quotaInfo.usedText} / {quotaInfo.totalText}
        </span>
      </div>
      {#if quotaInfo.totalBytes > 0}
        <div
          class="quota-track"
          role="progressbar"
          aria-valuenow={quotaInfo.pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          {#if quotaInfo.scannedBarPct > 0}
            <div
              class="quota-fill"
              style={`width:${quotaInfo.scannedBarPct}%`}
            ></div>
          {/if}
          {#if quotaInfo.unscannedBarPct > 0}
            <div
              class="quota-unscanned"
              style={`width:${quotaInfo.unscannedBarPct}%`}
            ></div>
          {/if}
        </div>
      {/if}
      <div class="quota-legend">
        <span class="legend-item">
          <span class="legend-dot legend-scanned"></span>
          Scanned {quotaInfo.scannedText}
        </span>
        <span class="legend-item">
          <span class="legend-dot legend-unscanned"></span>
          Unscanned/Other {quotaInfo.unscannedText}
        </span>
        {#if quotaInfo.totalBytes > 0}
          <span class="legend-item">Free {quotaInfo.freeText}</span>
        {/if}
      </div>
    </div>
  {/if}

  <div class="tabs-bar" role="tablist" aria-label="Crawler views">
    <button
      role="tab"
      aria-selected={activeTab === 'folders'}
      class={{ active: activeTab === 'folders' }}
      onclick={() => (activeTab = 'folders')}
    >
      <span>Folders</span>
      <span class="tab-count">{scopedFolders.length}</span>
    </button>
    <button
      role="tab"
      aria-selected={activeTab === 'files'}
      class={{ active: activeTab === 'files' }}
      onclick={() => (activeTab = 'files')}
    >
      <span>Files</span>
      <span class="tab-count">{uiState?.summary.totalUniqueItems ?? 0}</span>
    </button>
    <button
      role="tab"
      aria-selected={activeTab === 'queue'}
      class={{ active: activeTab === 'queue' }}
      onclick={() => (activeTab = 'queue')}
    >
      <span>Queue</span>
      <span class="tab-count">{uiState?.queue.length ?? 0}</span>
    </button>
    <button
      role="tab"
      aria-selected={activeTab === 'history'}
      class={{ active: activeTab === 'history' }}
      onclick={() => (activeTab = 'history')}
    >
      <span>History</span>
      <span class="tab-count">{history.length}</span>
    </button>
  </div>

  {#if activeTab === 'folders'}
    <div class="toolbar">
      <input
        type="search"
        placeholder="Filter folders..."
        bind:value={searchQuery}
      />
      <SortControl
        bind:value={sortBy}
        bind:dir={sortDir}
        options={FOLDER_SORT_OPTIONS}
        ariaLabel="Sort folders"
      />
      <div class="segmented" role="group" aria-label="Folder view mode">
        <button
          class={{ active: viewMode === 'tree' }}
          onclick={() => (viewMode = 'tree')}
          title="Hierarchical tree view"
        >
          Tree
        </button>
        <button
          class={{ active: viewMode === 'list' }}
          onclick={() => (viewMode = 'list')}
          title="Flat list view"
        >
          List
        </button>
      </div>
    </div>

    {#if viewMode === 'tree'}
      <FolderTreeView
        accountKey={selectedAccountKey}
        folders={scopedFolders}
        {searchQuery}
        {sortBy}
        {sortDir}
        showScopeBadge={hasMixedScopes && scopeFilter === 'all'}
        {isDriveConnected}
        onRescan={(id) => sendCommand({ type: 'RESCAN', urlOrId: id })}
        onOpenUrl={(url) => void openInDriveTab(url)}
      />
    {:else}
      <div class="list-container">
        {#if filteredFolders.length === 0}
          <div class="empty">No folders scanned yet. Click Start Scan on a Drive folder.</div>
        {:else}
          {#each visibleListFolders as folder (folder.id)}
            <div class="folder-item">
              <div class="folder-main">
                <div class="folder-name" title={folder.path}>
                  <a
                    href={buildDriveFolderUrl(folder.id, selectedAccountKey)}
                    onclick={(e) =>
                      void openInDriveTab(
                        buildDriveFolderUrl(folder.id, selectedAccountKey),
                        e,
                      )}
                  >
                    {folder.name}
                  </a>
                </div>
                <div class="folder-path" title={folder.path}>
                  {parentPathOf(folder.path, folder.name)}
                  {#if hasMixedScopes && scopeFilter === 'all'}
                    · {formatScopeLabel(folder.scope)}
                  {/if}
                </div>
              </div>
              <div class="folder-meta">
                <div class="folder-size" title={`Direct: ${folder.directSize} | Files: ${folder.itemsCount}`}>
                  {folder.subtreeSize}
                </div>
                <div class="folder-actions">
                  <span
                    class={[
                      'status-pill',
                      {
                        done: folder.status === NodeStatus.DONE,
                        scanning: folder.status === NodeStatus.SCANNING,
                      },
                    ]}
                  >
                    {folder.displayStatus}
                  </span>
                  <button
                    class="btn-mini"
                    disabled={!isDriveConnected}
                    onclick={() => sendCommand({ type: 'RESCAN', urlOrId: folder.id })}
                    title="Rescan this folder"
                    aria-label="Rescan this folder"
                  >
                    <HugeIcon name="refresh" size={14} />
                  </button>
                </div>
              </div>
            </div>
          {/each}
          <div class="list-summary">
            <span>Showing {visibleListFolders.length} of {filteredFolders.length} folders</span>
            {#if filteredFolders.length > listLimit}
              <div class="summary-actions">
                <button
                  class="btn-link"
                  onclick={() => (listLimit += LIST_PAGE_SIZE)}
                >
                  Show {Math.min(LIST_PAGE_SIZE, filteredFolders.length - listLimit)} more
                </button>
                <span class="sep">·</span>
                <button
                  class="btn-link"
                  onclick={() => (listLimit = filteredFolders.length)}
                >
                  Show all
                </button>
              </div>
            {/if}
          </div>
        {/if}
      </div>
    {/if}
  {:else if activeTab === 'files'}
    <FilesPanel
      accountKey={selectedAccountKey}
      {scopeFilter}
      refreshToken={uiState?.updatedAt ?? 0}
      onOpenUrl={(url) => void openInDriveTab(url)}
    />
  {:else if activeTab === 'queue'}
    <div class="list-container">
      {#if (uiState?.queue.length ?? 0) === 0}
        <div class="empty">Queue is empty.</div>
      {:else}
        {#each visibleQueueItems as item (item.id)}
          <div class="folder-item">
            <div class="folder-main">
              <div class="folder-name">
                <span class="rank">#{item.rank}</span>
                <a
                  href={buildDriveFolderUrl(item.id, selectedAccountKey)}
                  onclick={(e) =>
                    void openInDriveTab(
                      buildDriveFolderUrl(item.id, selectedAccountKey),
                      e,
                    )}
                >
                  {item.name}
                </a>
              </div>
              <div class="folder-path" title={item.path}>
                {parentPathOf(item.path, item.name)}
              </div>
            </div>
            <div class="queue-actions">
              <button
                class="btn-mini"
                disabled={busy || !isDriveConnected || item.rank === 1}
                onclick={() => sendCommand({ type: 'QUEUE_PRIORITIZE', id: item.id })}
                title="Move to top of queue"
                aria-label="Move to top of queue"
              >
                <HugeIcon name="arrow-up" size={14} />
              </button>
              <button
                class="btn-mini"
                disabled={busy || !isDriveConnected}
                onclick={() => sendCommand({ type: 'QUEUE_REMOVE', id: item.id })}
                title="Remove from queue"
                aria-label="Remove from queue"
              >
                <HugeIcon name="cancel" size={14} />
              </button>
            </div>
          </div>
        {/each}
        <div class="list-summary">
          <span>Showing {visibleQueueItems.length} of {uiState?.queue.length ?? 0} queued</span>
          {#if (uiState?.queue.length ?? 0) > queueLimit}
            <div class="summary-actions">
              <button
                class="btn-link"
                onclick={() => (queueLimit += LIST_PAGE_SIZE)}
              >
                Show {Math.min(LIST_PAGE_SIZE, (uiState?.queue.length ?? 0) - queueLimit)} more
              </button>
            </div>
          {/if}
        </div>
      {/if}
    </div>
  {:else}
    <HistoryPanel
      accountKey={selectedAccountKey}
      {history}
      currentUiState={uiState}
    />
  {/if}

  <footer class="footer-wrap">
    <label class="checkbox-label export-option">
      <input type="checkbox" bind:checked={includeAncestors} />
      Include ancestor breadcrumb folders in export
    </label>
    <div class="footer">
      <button
        class="btn btn-secondary flex-1"
        disabled={busy || scopedFolders.length === 0}
        onclick={() => handleExport('csv')}
      >
        <HugeIcon name="download" size={15} />
        <span>Export CSV</span>
      </button>
      <button
        class="btn btn-secondary flex-1"
        disabled={busy || scopedFolders.length === 0}
        onclick={() => handleExport('json')}
      >
        <HugeIcon name="download" size={15} />
        <span>Export JSON</span>
      </button>
    </div>
  </footer>

  <dialog
    bind:this={resetDialog}
    class="confirm-dialog"
    aria-labelledby="reset-dialog-title"
  >
    <h2 id="reset-dialog-title" class="dialog-title">Reset crawl progress?</h2>
    <p class="dialog-body">
      This clears the current scan tree, queue, and saved progress for this account. Saved History snapshots are kept.
    </p>
    <div class="dialog-actions">
      <button
        class="btn btn-secondary flex-1"
        onclick={() => resetDialog?.close()}
      >
        Cancel
      </button>
      <button
        class="btn btn-danger flex-1"
        disabled={busy}
        onclick={confirmReset}
      >
        Reset Progress
      </button>
    </div>
  </dialog>
</div>

<style>
  .panel {
    container-type: inline-size;
    container-name: panel;
    display: flex;
    flex-direction: column;
    gap: var(--panel-gap);
    padding: var(--panel-pad);
    height: 100dvh;
    max-width: 100%;
    overflow: hidden;
  }

  @media (height < 540px) {
    .panel {
      height: auto;
      min-height: 100dvh;
      overflow: visible;
    }
  }

  .header {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  h1 {
    margin: 0;
    font-size: var(--text-md);
    line-height: var(--leading-tight);
    font-weight: 700;
    letter-spacing: -0.015em;
  }

  .header-badges {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .account-pill,
  .account-select {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-weight: 600;
    padding: 3px 8px;
    border-radius: 999px;
    background: var(--surface);
    border: 1px solid var(--border);
    color: var(--text-secondary);
  }

  .badge {
    font-family: var(--font-mono);
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 8px;
    border-radius: 999px;
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.03em;
  }

  .status-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
  }

  .badge-idle {
    background: var(--surface-alt);
    color: var(--text-muted);
    border: 1px solid var(--border);
  }
  .badge-scanning {
    --l: var(--l-accent);
    --c: var(--c-accent);
    --h: var(--h-primary);
    --alpha: 0.16;
    background: var(--evenlch);
    color: var(--primary);
  }
  .badge-scanning .status-dot {
    animation: pulse 1.4s ease-in-out infinite;
  }
  .badge-cooldown {
    --l: var(--l-accent);
    --c: 0.19;
    --h: var(--h-warning);
    --alpha: 0.16;
    background: var(--evenlch);
    color: var(--warning);
  }
  .badge-done {
    --l: var(--l-accent);
    --c: 0.18;
    --h: var(--h-success);
    --alpha: 0.16;
    background: var(--evenlch);
    color: var(--success);
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.35; }
  }

  .connect-banner,
  .error-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 10px;
    border-radius: var(--radius-sm);
    font-size: 12px;
  }

  .connect-banner {
    background: var(--warning-soft);
    border: 1px solid rgba(245, 158, 11, 0.25);
    color: var(--text);
  }

  .error-banner {
    background: var(--danger-soft);
    border: 1px solid rgba(239, 68, 68, 0.28);
    color: var(--danger);
  }

  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 10px 12px;
    box-shadow: var(--shadow-sm);
  }

  .card-label {
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--text-muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    margin-bottom: 3px;
  }

  .active-name {
    font-size: var(--text-base);
    line-height: var(--leading-tight);
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .active-path {
    font-size: var(--text-xs);
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-top: 2px;
  }

  .notice {
    margin-top: 6px;
    padding-top: 6px;
    border-top: 1px solid var(--border);
    font-size: var(--text-xs);
    color: var(--text-secondary);
  }

  .controls {
    display: flex;
    gap: 6px;
  }

  .flex-1 {
    flex: 1;
  }

  .btn {
    height: 34px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    padding: 0 12px;
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
    transition: background 0.15s, border-color 0.15s, opacity 0.15s;
  }

  .btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .btn-sm {
    height: 30px;
    padding: 0 10px;
    font-size: var(--text-sm);
  }

  .btn-primary {
    --l: var(--l-accent);
    --c: var(--c-accent);
    --h: var(--h-primary);
    background: var(--evenlch);
    color: var(--evenlch-text);
  }
  .btn-primary:hover:not(:disabled) {
    --l: var(--l-accent-hover);
  }

  .btn-warning {
    --l: 0.62;
    --c: 0.19;
    --h: var(--h-warning);
    background: var(--evenlch);
    color: var(--evenlch-text);
  }

  .btn-secondary {
    background: var(--surface);
    border-color: var(--border-strong);
    color: var(--text-secondary);
  }
  .btn-secondary:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--text);
  }

  .btn-icon {
    width: 34px;
    padding: 0;
    background: var(--surface);
    border-color: var(--border-strong);
    color: var(--text-secondary);
  }
  .btn-icon:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--text);
  }

  .settings-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .setting-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 12px;
  }

  .segmented {
    display: inline-flex;
    flex-shrink: 0;
    background: var(--surface-alt);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    padding: 2px;
    gap: 2px;
  }
  .segmented button {
    border: none;
    background: transparent;
    padding: 3px 8px;
    border-radius: 4px;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--text-muted);
    cursor: pointer;
    transition: background 0.15s, color 0.15s;
  }
  .segmented button.active {
    background: var(--surface-elevated);
    color: var(--text);
    box-shadow: var(--shadow-sm);
  }

  .checkbox-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--text-secondary);
    cursor: pointer;
  }
  .checkbox-label input {
    accent-color: var(--primary);
  }

  .setting-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }
  .setting-grid label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: var(--text-xs);
    color: var(--text-muted);
  }
  .setting-grid input {
    width: 100%;
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    background: var(--bg);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .rescan-form {
    display: flex;
    gap: 6px;
  }
  .rescan-form input {
    font-family: var(--font-mono);
    flex: 1;
    min-width: 0;
    height: 30px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg);
    font-size: var(--text-xs);
  }
  .rescan-form input::placeholder {
    font-family: var(--font-sans);
    color: var(--text-muted);
  }
  .rescan-form .btn-sm {
    height: 30px;
  }

  .scope-bar {
    display: flex;
    width: 100%;
  }
  .scope-bar button {
    flex: 1;
    white-space: nowrap;
  }

  .stats-strip {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    overflow: hidden;
  }

  .stat-cell {
    padding: 5px 10px;
    display: flex;
    flex-direction: column;
    gap: 1px;
    border-right: 1px solid var(--border);
  }
  .stat-cell:last-child {
    border-right: none;
  }
  .stat-lbl {
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--text-muted);
  }
  .stat-val {
    font-size: var(--text-md);
    line-height: var(--leading-tight);
    font-weight: 700;
    letter-spacing: -0.015em;
    font-variant-numeric: tabular-nums;
  }
  .stat-muted {
    font-weight: 500;
    color: var(--text-muted);
  }

  .tabs-bar {
    display: flex;
    background: var(--surface-alt);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    padding: 3px;
    gap: 3px;
  }
  .tabs-bar button {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    background: transparent;
    border: none;
    border-radius: 4px;
    padding: 6px;
    cursor: pointer;
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-weight: 600;
    transition: background 0.15s, color 0.15s;
  }
  .tabs-bar button:hover {
    color: var(--text);
  }
  .tabs-bar button.active {
    background: var(--surface-elevated);
    color: var(--text);
    box-shadow: var(--shadow-sm);
  }
  .tab-count {
    font-size: var(--text-xs);
    font-weight: 600;
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--bg);
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }
  .tabs-bar button.active .tab-count {
    background: var(--primary-soft);
    color: var(--primary);
  }

  .quota-strip {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
  }
  .quota-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    font-size: var(--text-xs);
  }
  .quota-hero {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
  }
  .quota-lbl {
    color: var(--text-muted);
    font-weight: 500;
  }
  .quota-pct {
    font-size: var(--text-md);
    font-weight: 700;
    color: var(--text);
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .quota-val {
    color: var(--text-secondary);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .quota-track {
    display: flex;
    gap: 2px;
    height: 10px;
    border-radius: 999px;
    background: var(--border);
    overflow: hidden;
  }
  .quota-fill {
    --l: var(--l-accent);
    --c: var(--c-accent);
    --h: var(--h-primary);
    height: 100%;
    background: var(--evenlch);
    transition: width 0.2s ease;
  }
  .quota-unscanned {
    height: 100%;
    background: var(--text-muted);
    opacity: 0.45;
    transition: width 0.2s ease;
  }
  .quota-legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 10px;
    font-size: var(--text-xs);
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }
  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .legend-dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    flex-shrink: 0;
  }
  .legend-scanned {
    --l: var(--l-accent);
    --c: var(--c-accent);
    --h: var(--h-primary);
    background: var(--evenlch);
  }
  .legend-unscanned {
    background: var(--text-muted);
    opacity: 0.55;
  }

  .toolbar {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .toolbar input {
    flex: 1;
    min-width: 0;
    height: 30px;
    padding: 0 9px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    font-size: 12px;
  }
  .toolbar .segmented {
    height: 30px;
    align-items: center;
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

  .sep {
    color: var(--border-strong);
  }

  .empty {
    padding: 28px 14px;
    text-align: center;
    color: var(--text-muted);
    font-size: var(--text-sm);
    text-wrap: pretty;
  }

  .folder-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--border);
    transition: background 0.12s;
  }
  .folder-item:hover {
    background: var(--surface-hover);
  }
  .folder-item:last-child {
    border-bottom: none;
  }

  .folder-main {
    min-width: 0;
    flex: 1;
  }
  .folder-name {
    font-weight: 600;
    font-size: var(--text-base);
    line-height: var(--leading-tight);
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
  .folder-path {
    font-size: var(--text-xs);
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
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

  .rank {
    font-family: var(--font-mono);
    color: var(--text-muted);
    margin-right: 4px;
    font-size: var(--text-xs);
  }

  .queue-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .footer-wrap {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 4px;
    border-top: 1px solid var(--border);
  }

  .export-option {
    font-size: var(--text-xs);
    color: var(--text-muted);
  }

  .footer {
    display: flex;
    gap: 8px;
  }

  .btn-danger {
    --l: 0.52;
    --c: 0.21;
    --h: var(--h-danger);
    background: var(--evenlch);
    color: var(--evenlch-text);
  }
  .btn-danger:hover:not(:disabled) {
    filter: brightness(0.92);
  }

  .dialog-title {
    margin: 0 0 6px;
    font-size: var(--text-md);
    font-weight: 700;
  }

  .dialog-body {
    margin: 0 0 14px;
    font-size: var(--text-sm);
    color: var(--text-secondary);
    text-wrap: pretty;
  }

  .dialog-actions {
    display: flex;
    gap: 8px;
  }

  @container panel (width <= 340px) {
    .toolbar {
      flex-wrap: wrap;
    }
    .toolbar input {
      flex-basis: 100%;
    }
    .setting-grid {
      grid-template-columns: repeat(2, 1fr);
    }
  }

  @container panel (width >= 480px) {
    .folder-meta {
      flex-direction: row;
      align-items: center;
      gap: 10px;
    }
    .stat-cell {
      padding: 10px 14px;
    }
  }
</style>
