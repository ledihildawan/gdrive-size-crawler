# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Initial WXT + Svelte 5 + Vite Chrome Extension (Manifest V3) setup
- Side Panel UI (`src/entrypoints/sidepanel/App.svelte`) with live crawler controls:
  - Start / Pause, Skip Cooldown, Reset
  - BFS / DFS traversal strategy switcher
  - Auto Scroll, Auto Next Folder, Delay (min/max), and Idle Limit settings
  - Folder URL/ID selective rescan & per-folder rescan
  - Search, sort (`Subtree Size`, `Direct Size`, `Path A-Z`, `Status`), and Queue viewer
  - One-click CSV and JSON export
- Content script (`https://drive.google.com/*`) with `DriveDOM`, `FolderTree`, `FolderQueue`, and `SizeCodec`
- Background service worker with `openPanelOnActionClick` and live toolbar badge status
- `chrome.storage.local` persistence replacing `localStorage`
- GitHub Actions CI & tag-based Release workflow

### Planned
- **Multi-Account Support (`/u/0`, `/u/1`, etc.):** Isolate storage keys in `src/lib/storage.ts` per Google account profile so scan data across accounts never mixes.
- **Interactive Folder Tree (Expand/Collapse):** Parent-child hierarchical tree view with expand/collapse controls (replacing or complementing the flat list in `App.svelte`).
- **Interactive Queue Manager:** Actions to remove items from the queue or prioritize folders (*Move to Top*) directly from the Side Panel Queue tab.
- **Dashboard & Storage Charts (Treemap / Bar Chart):** Full-page Dashboard with *Top Space Hogs* visualizations to spot the largest storage consumers at a glance.
- **Scan Snapshots & History:** Store dated scan snapshots in `chrome.storage.local` to compare folder size growth over time.
- **Desktop Notifications (`chrome.notifications`):** Automatic notification when the entire queue finishes scanning (`All folders scanned`).
- **Offline Export & `includeAncestors` Option:** Read directly from `browser.storage.local` snapshots so CSV/JSON export works even when the Google Drive tab is inactive or closed.

[Unreleased]: https://github.com/ledihildawan/gdrive-size-crawler/compare/main...HEAD
