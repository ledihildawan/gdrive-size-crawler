# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned
- **Multi-Account Support (`/u/0`, `/u/1`, etc.):** Isolate storage keys in `src/lib/storage.ts` per Google account profile so scan data across accounts never mixes.
- **Interactive Folder Tree (Expand/Collapse):** Parent-child hierarchical tree view with expand/collapse controls (replacing or complementing the flat list in `App.svelte`).
- **Interactive Queue Manager:** Actions to remove items from the queue or prioritize folders (*Move to Top*) directly from the Side Panel Queue tab.
- **Dashboard & Storage Charts (Treemap / Bar Chart):** Full-page Dashboard with *Top Space Hogs* visualizations to spot the largest storage consumers at a glance.

## [0.3.0] - 2026-12-31

### Added
- **Scan Snapshots & History (`src/entrypoints/sidepanel/HistoryPanel.svelte`):** Automatically save dated scan snapshots in `chrome.storage.local` on scan completion (or manually with a custom label), compare folder size growth over time (`+`/`-`/`New`/`Removed`), and export historical snapshots.
- **Offline Export & `includeAncestors` Option (`src/lib/export.ts`):** Shared export builder allowing CSV/JSON downloads directly from `browser.storage.local` even when the Google Drive tab is inactive or closed, with an option to include ancestor breadcrumb folders.

## [0.2.0] - 2026-12-31

### Added
- **Desktop Notifications (`chrome.notifications`):** Notify when a Drive scan completes, with a toggle in Side Panel settings and click-to-focus Drive tab support (`3335ca3`).

## [0.1.0] - 2026-12-31

### Added
- **Manifest V3 Extension Architecture:** Built with WXT, Svelte 5 (runes), Vite, and strict TypeScript.
- **Side Panel Control Center:** Persistent Side Panel UI (`openPanelOnActionClick`) with live status badge (`IDLE`, `SCANNING`, `COOLDOWN`, `HALTED`) and toolbar badge indicators.
- **Automated Folder Crawler:** Content script for `https://drive.google.com/*` with breadcrumb path resolution, auto-scrolling, SPA navigation, and configurable `BFS` / `DFS` traversal.
- **Unique Size Calculation:** Direct and recursive subtree size computation with global item deduplication and multilingual size parsing (`B` through `PB`).
- **Selective Rescan & Inspection:** Re-queue folders by URL/ID or directly from the folder list, with search, sorting (`Subtree Size`, `Direct Size`, `Path A-Z`, `Status`), and live Queue viewer.
- **Progress Persistence & Export:** Automatic state persistence via `chrome.storage.local` and one-click **CSV** / **JSON** report downloads.
- **Engineering & Release Infrastructure:** GitHub Actions CI, Changesets versioning, tag-driven GitHub Releases, and `AGENTS.md` guidelines.

[Unreleased]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/ledihildawan/gdrive-size-crawler/releases/tag/v0.1.0
