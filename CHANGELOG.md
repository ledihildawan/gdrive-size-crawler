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
- Full-page Dashboard with interactive Folder Tree & storage charts
- Multi-account storage isolation (`/u/0`, `/u/1`, etc.)
- Interactive Queue Manager (remove / prioritize items)
- Desktop notifications on scan completion

[Unreleased]: https://github.com/ledihildawan/gdrive-size-crawler/compare/main...HEAD
