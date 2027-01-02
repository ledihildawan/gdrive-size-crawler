# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned

- **Dashboard & Storage Charts (Treemap / Bar Chart):** Full-page Dashboard with *Top Space Hogs* visualizations to spot the largest storage consumers at a glance.

## [0.11.0] - 2027-01-02

Upgrades the Side Panel and landing page visual hierarchy with colored file-category icons, a Drive Storage hero percentage card, structured category breakdown rows, and Turborepo CI caching.

### Added

- **Colored File Category Icons & Structured Breakdown (`HugeIcon.svelte`, `FilesPanel.svelte`):** Added 7 category icons (`file-video`, `file-image`, `file-audio`, `file-archive`, `file-document`, `file-code`, `file-other`) inside `28x28px` Evenlab OKLCH-tinted badges on every file row, thickened `.cat-bar` to `10px`, and replaced wrapping category pills with a 2-column `.cat-breakdown` grid by @ledihildawan in [39f99e5](https://github.com/ledihildawan/gdrive-size-crawler/commit/39f99e5)

### Changed

- **Drive Storage Hero & Landing Preview (`App.svelte`, `apps/web/src/pages/index.astro`):** Added a hero percentage readout and `10px` quota track to the `Drive Storage` strip, tightened `.stat-cell` vertical padding, and updated the landing page Side Panel preview card to match by @ledihildawan in [39f99e5](https://github.com/ledihildawan/gdrive-size-crawler/commit/39f99e5)
- **User-Friendly Docs & Turborepo CI Caching (`README.md`, `CONTRIBUTING.md`, `package.json`, `apps/web/turbo.json`, `.github/workflows/ci.yml`):** Focused `README.md` on end-user overview, extracted developer documentation into `CONTRIBUTING.md`, routed `pnpm lint` through `turbo run lint`, tracked cross-app `evenlab.css` inputs in `apps/web/turbo.json`, and enabled `.turbo` caching in CI by @ledihildawan in [b09e880](https://github.com/ledihildawan/gdrive-size-crawler/commit/b09e880), [c116909](https://github.com/ledihildawan/gdrive-size-crawler/commit/c116909), and [81636ae](https://github.com/ledihildawan/gdrive-size-crawler/commit/81636ae)

## [0.10.3] - 2027-01-02

Fixes Side Panel folder navigation redirecting to `/drive/home` by aligning Drive URL base paths and verifying SPA navigation with automatic tab fallback.

### Fixed

- **SPA Folder Navigation Redirects (`src/lib/drive-dom.ts`, `src/entrypoints/content.ts`):** Added `alignDriveBasePath()` in `DriveDOM.navigateUrl()` to match the active tab's `/drive` or `/drive/u/N` prefix and added `DriveDOM.navigateAndVerify()` on `NAVIGATE` commands so `openInDriveTab()` automatically falls back to `browser.tabs.update()` whenever Drive's router redirects away from the target folder by @ledihildawan in [e6db6fe](https://github.com/ledihildawan/gdrive-size-crawler/commit/e6db6fe)

## [0.10.2] - 2027-01-01

Updates the MIT license and landing page footer copyright year to 2027.

### Changed

- **License & Landing Footer Copyright Year (`LICENSE`, `apps/web/src/pages/index.astro`):** Updated the MIT license copyright notice and landing page footer to explicitly reflect `2027` as the latest active release year by @ledihildawan in [1a25942](https://github.com/ledihildawan/gdrive-size-crawler/commit/1a25942)

## [0.10.1] - 2027-01-01

Replaces the redundant All pill in the Files tab with direct category badge toggling and adds the Astro landing page deployed to GitHub Pages.

### Changed

- **Direct Category Badge Toggling (`src/entrypoints/sidepanel/FilesPanel.svelte`):** Removed the redundant `All` pill and replaced `selectCategory()` with `toggleCategory()` so clicking an active category pill or stacked bar segment unselects it back to all files, with `aria-pressed` accessibility by @ledihildawan in [f5225aa](https://github.com/ledihildawan/gdrive-size-crawler/commit/f5225aa)

### Added

- **Astro Landing Page & GitHub Pages Workflow (`apps/web/`, `.github/workflows/pages.yml`):** Added the `@gdrive-size-crawler/web` Astro 5 landing page sharing Evenlab OKLCH theming and `Google Sans`, with automated static deployment to GitHub Pages by @ledihildawan in [52cf1df](https://github.com/ledihildawan/gdrive-size-crawler/commit/52cf1df)

## [0.10.0] - 2027-01-01

Adds a shared sort control with ascending/descending direction toggling across both the Folders and Files tabs.

### Added

- **Shared Sort Controls & Asc/Desc Sorting (`SortControl.svelte`, `App.svelte`, `FolderTreeView.svelte`, `FilesPanel.svelte`, `file-catalog.ts`, `utils.ts`, `types.ts`):** Added a reusable `SortControl.svelte` component and shared `compareFolderRows()` / `compareFileRecords()` comparators, enabling ascending/descending direction toggling for **Folders** (`Subtree Size`, `Direct Size`, `Path`, `Status`) and adding **Files** sorting (`Size`, `Name`, `Ext`) with IndexedDB cursor fast-path preservation by @ledihildawan in [3a693c3](https://github.com/ledihildawan/gdrive-size-crawler/commit/3a693c3)

## [0.9.3] - 2027-01-01

Stabilizes the Side Panel viewport and scrollbar gutters, harmonizes scrollbars with Evenlab OKLCH theme tokens, and streamlines release workflow automation.

### Changed

- **Viewport-Anchored Layout & Stable Scrollbar Gutters (`App.svelte`, `FolderTreeView.svelte`, `FilesPanel.svelte`, `HistoryPanel.svelte`, `app.css`):** Anchored `.panel` to `100dvh` (`overflow: hidden` with `< 540px` height fallback) so `Export CSV` / `Export JSON` never clip at the bottom, applied `scrollbar-gutter: stable` across all scrollable lists, hid redundant per-row scope tags unless mixed scopes exist, and pluralized item/file labels by @ledihildawan in [a414c34](https://github.com/ledihildawan/gdrive-size-crawler/commit/a414c34)
- **Evenlab OKLCH Scrollbar Styling (`src/entrypoints/sidepanel/app.css`):** Added Light/Dark `--scrollbar-track`, `--scrollbar-thumb`, `--scrollbar-thumb-hover`, and `--scrollbar-thumb-active` OKLCH tokens with an `8px` floating-pill `::-webkit-scrollbar` and `@supports not selector(::-webkit-scrollbar)` fallback by @ledihildawan in [a02dbc4](https://github.com/ledihildawan/gdrive-size-crawler/commit/a02dbc4)
- **Release Notes & CI Workflow Refinements (`.github/workflows/release.yml`, `.github/workflows/ci.yml`):** Enabled `build-and-check` on `main` PRs for branch protection, eliminated duplicate auto-generated release sections, added a clean `Contributors` section, and gated `New Contributors` to genuinely first-time PR authors by @ledihildawan in [0016165](https://github.com/ledihildawan/gdrive-size-crawler/commit/0016165), [5f5e120](https://github.com/ledihildawan/gdrive-size-crawler/commit/5f5e120), [58fbd64](https://github.com/ledihildawan/gdrive-size-crawler/commit/58fbd64), [47ef3f6](https://github.com/ledihildawan/gdrive-size-crawler/commit/47ef3f6), and [7d0c589](https://github.com/ledihildawan/gdrive-size-crawler/commit/7d0c589)

## [0.9.2] - 2027-01-01

Fixes file and folder name extraction using semantic Drive DOM selectors, resets folder subtrees on parent rescan, and adds CLI Markdown linting with Lefthook pre-commit hooks.

### Fixed

- **Clean File & Folder Name Extraction (`src/lib/drive-dom.ts`):** Added `extractRowName()` prioritizing semantic `strong`, `[data-id][dir="auto"]`, `innerText`, and `textContent` on the first cell before `[data-tooltip]`, preventing off-screen rows from falling back to raw Drive IDs or `" Video"` suffixes from breaking extension parsing by @ledihildawan in [f046e48](https://github.com/ledihildawan/gdrive-size-crawler/commit/f046e48) and [fa49f5e](https://github.com/ledihildawan/gdrive-size-crawler/commit/fa49f5e)
- **Recursive Subtree Rescan (`src/lib/folder-tree.ts`, `src/lib/crawler.ts`):** Added `FolderTree.descendantsOf()` and updated `DriveCrawler.rescan()` to clear `#visitedIds` and node totals across the target folder's descendants so rescanning a parent folder re-crawls its subfolders by @ledihildawan in [646bfa2](https://github.com/ledihildawan/gdrive-size-crawler/commit/646bfa2)

### Changed

- **PR Workflow, Markdown Linting & Lefthook Hooks (`.markdownlint-cli2.jsonc`, `lefthook.yml`, `AGENTS.md`):** Enforced Pull Request + `--body-file` CLI Markdown safety in `AGENTS.md`, integrated `markdownlint-cli2` into `pnpm lint`, and added parallel `lefthook` pre-commit (`oxlint`, `markdownlint-cli2`, `svelte-check`) and Conventional Commits `commit-msg` hooks by @ledihildawan in [a81be27](https://github.com/ledihildawan/gdrive-size-crawler/commit/a81be27), [82f7690](https://github.com/ledihildawan/gdrive-size-crawler/commit/82f7690), and [39e167c](https://github.com/ledihildawan/gdrive-size-crawler/commit/39e167c)

## [0.9.1] - 2027-01-01

Enforces a 12px minimum font floor, adds in-tab SPA folder/file navigation, skips Drive shortcut rows during scans, and unifies Light/Dark tokens with Evenlab.

### Changed

- **Readable 12px Font Floor & Evenlab Theme (`src/entrypoints/sidepanel/app.css`, `App.svelte`, `FolderTreeView.svelte`, `HistoryPanel.svelte`):** Raised `--text-xs` to a `12px` (`0.75rem`) floor, replaced all `10px`/`11px` hardcoded font sizes across components, and unified Light/Dark surfaces, status badges, and action buttons with Evenlab `--l`/`--c`/`--h` tokens by @ledihildawan in [a63a47a](https://github.com/ledihildawan/gdrive-size-crawler/commit/a63a47a)
- **Background Drive Tab Detection & In-Tab Navigation (`App.svelte`, `content.ts`, `drive-dom.ts`, `utils.ts`, `FilesPanel.svelte`):** Added a **Focus Drive Tab** action in offline viewer mode when a Drive tab is open in the background, routed folder links via SPA `history.pushState` (`NAVIGATE`) without refreshing, and opened file links in the active tab with `?authuser` support by @ledihildawan in [a63a47a](https://github.com/ledihildawan/gdrive-size-crawler/commit/a63a47a)

### Fixed

- **Shortcut Row Filtering & File-Viewer Guard (`src/lib/drive-dom.ts`, `src/lib/crawler.ts`):** Added multilingual `DriveDOM.isShortcutRow()` to skip Drive shortcut rows (`Pintasan`, `Shortcut`, etc.) during scans, and guarded `tick()` with `DriveDOM.isDriveFolderView()` so opening `/file/d/.../view` never overwrites `root` folder metadata by @ledihildawan in [a63a47a](https://github.com/ledihildawan/gdrive-size-crawler/commit/a63a47a)

## [0.9.0] - 2026-12-31

Adds an Evenlab multi-category stacked storage bar to the **Files** tab and upgrades the **Drive Storage** bar with a 3-layer `Scanned` / `Unscanned/Other` / `Free` breakdown.

### Added

- **Multi-Category Stacked Bar & Color Dots (`src/entrypoints/sidepanel/FilesPanel.svelte`):** Added an interactive segmented storage bar above the category pills using Evenlab perceptual hues (`--h`, `--c`, `--l: 0.62` → `--evenlch`) with matching color dots and click-to-filter support by @ledihildawan in [a95a21f](https://github.com/ledihildawan/gdrive-size-crawler/commit/a95a21f)

### Changed

- **3-Layer Drive Storage Bar (`src/entrypoints/sidepanel/App.svelte`):** Upgraded the **Drive Storage** progress bar and legend to clearly separate `Scanned` (My Drive), `Unscanned/Other` (remaining used account quota), and `Free` space by @ledihildawan in [a95a21f](https://github.com/ledihildawan/gdrive-size-crawler/commit/a95a21f)

## [0.8.0] - 2026-12-31

Adds multilingual SVG file-type classification, Drive account storage quota correlation, a context-aware primary action button, and an Evenlab-calibrated Light/Dark theme.

### Added

- **Multilingual SVG File Classification (`src/lib/drive-dom.ts`, `src/lib/utils.ts`, `src/lib/crawler.ts`):** Added `classifyFileTitle()` and language-independent SVG color/geometry fallback detection (`detectFileHintFromRow()`) so extensionless files and Google Workspace documents are accurately categorized across Drive locales by @ledihildawan in [f6bf5de](https://github.com/ledihildawan/gdrive-size-crawler/commit/f6bf5de)
- **Drive Storage Quota Bar (`src/lib/drive-dom.ts`, `src/lib/types.ts`, `src/entrypoints/sidepanel/App.svelte`):** Parsed account storage usage/capacity from `[data-target="quota"]` across locales and displayed a **Drive Storage** progress bar correlated with My Drive scanned bytes (hidden under *Shared with me*) by @ledihildawan in [f6bf5de](https://github.com/ledihildawan/gdrive-size-crawler/commit/f6bf5de)

### Changed

- **Context-Aware Primary CTA & Category Pills (`src/entrypoints/sidepanel/App.svelte`, `src/entrypoints/sidepanel/FilesPanel.svelte`):** Switched the primary action button dynamically between **Start Scan**, **Resume Scan**, **Pause**, and **Rescan Folder** when the active folder is already `Done`, and replaced ambiguous `100%` category labels with file count + size by @ledihildawan in [f6bf5de](https://github.com/ledihildawan/gdrive-size-crawler/commit/f6bf5de)
- **Evenlab Color System (`src/entrypoints/sidepanel/evenlab.css`, `src/entrypoints/sidepanel/app.css`):** Integrated `evenlab.css` (`--l`, `--c`, `--h` → `--evenlch` / `--evenlch-text`) for WCAG-safe semantic buttons and calibrated Light/Dark surface and accent tokens by @ledihildawan in [f6bf5de](https://github.com/ledihildawan/gdrive-size-crawler/commit/f6bf5de)

## [0.7.0] - 2026-12-31

Adds an extension-origin IndexedDB file catalog with extension/category classification and a new **Files** tab in the Side Panel.

### Added

- **IndexedDB File Catalog & Extension Categorization (`src/lib/file-catalog.ts`, `src/lib/drive-dom.ts`, `src/lib/crawler.ts`, `src/entrypoints/background.ts`):** Extracted file names and extensions during Drive row scans, classified files into `video`, `image`, `audio`, `archive`, `document`, `code`, and `other`, and synced batches to an extension-origin IndexedDB store isolated per `accountKey` by @ledihildawan in [2de3d4c](https://github.com/ledihildawan/gdrive-size-crawler/commit/2de3d4c)
- **Side Panel `Files` Tab (`src/entrypoints/sidepanel/FilesPanel.svelte`, `src/entrypoints/sidepanel/App.svelte`):** Added a `Files` tab with category size breakdowns, top extension filter chips, filename/extension search, scope filtering, and largest-first paginated file listings by @ledihildawan in [2de3d4c](https://github.com/ledihildawan/gdrive-size-crawler/commit/2de3d4c)

## [0.6.1] - 2026-12-31

Fixes folder size double-counting in Memory-Light mode and ensures Rescan immediately navigates to the target folder URL.

### Fixed

- **Memory-Light Double Counting (`src/lib/crawler.ts`, `src/lib/folder-tree.ts`):** Skipped redundant DOM row scanning and `recordFile()` calls on already-completed (`DONE` / visited) folders, and preserved per-node `items` during `serialize()` for in-progress folders even when Memory-Light is enabled by @ledihildawan in [ef8f4ca](https://github.com/ledihildawan/gdrive-size-crawler/commit/ef8f4ca)
- **Rescan URL Navigation (`src/lib/crawler.ts`, `src/lib/utils.ts`):** Navigated immediately to the target folder URL when rescanning from `IDLE`/`HALTED` even if Auto Next Folder is disabled, reset `#lastFolderId` when rescanning the currently open folder, and added `/shared-with-me` and `/shared-drives` URL parsing to `extractFolderId()` by @ledihildawan in [ef8f4ca](https://github.com/ledihildawan/gdrive-size-crawler/commit/ef8f4ca)

## [0.6.0] - 2026-12-31

Separates My Drive, Shared with me, and Shared Drives across scanning, filtering, and exports, and refines select controls with Hugeicons.

### Added

- **Drive Scope Separation (`src/lib/drive-dom.ts`, `src/lib/folder-tree.ts`, `src/entrypoints/sidepanel/App.svelte`):** Separated `My Drive`, `Shared with me`, and `Shared Drives` across URL location parsing, multilingual breadcrumb detection, folder tree persistence, Side Panel scope filter & summary, and scoped CSV/JSON exports by @ledihildawan in [a0c3de5](https://github.com/ledihildawan/gdrive-size-crawler/commit/a0c3de5)

### Changed

- **Hugeicons Dropdown & Checkmark (`src/entrypoints/sidepanel/app.css`):** Styled `select::picker-icon` (`arrow-down-01`) and `select option::checkmark` (`tick-02`) with Hugeicons SVG masks inheriting `currentColor` by @ledihildawan in [3f74040](https://github.com/ledihildawan/gdrive-size-crawler/commit/3f74040)

## [0.5.2] - 2026-12-31

Migrates the project to a Turborepo + Oxlint monorepo, optimizes Memory-Light lifecycle management, and refines branding and accessibility.

### Changed

- **Monorepo & Tooling (`turbo.json`, `.oxlintrc.json`, `pnpm-workspace.yaml`):** Migrated the extension to `apps/extension/` under pnpm workspaces + Turborepo v2 (`ui: "tui"`, granular `inputs`) and added **Oxlint** (`typescript`, `unicorn`, `oxc`, `import` plugins) across CI and Release pipelines by @ledihildawan in [1a48e3e](https://github.com/ledihildawan/gdrive-size-crawler/commit/1a48e3e)
- **Extension Branding & Modern Select Popover (`public/icon.svg`, `app.css`):** Maximized the frameless folder icon silhouette for crisp 16px toolbar legibility and styled native `<select>` dropdowns with `appearance: base-select`, `::picker(select)`, and `@starting-style` transitions by @ledihildawan in [0335883](https://github.com/ledihildawan/gdrive-size-crawler/commit/0335883) and [4c217c3](https://github.com/ledihildawan/gdrive-size-crawler/commit/4c217c3)
- **Memory & Lifecycle Optimization (`crawler.ts`, `folder-tree.ts`, `content.ts`):** Converted `#globalItems` to `Set<string>`, added **Memory-Light** compaction for completed folders (enabled by default with a Settings toggle), and added `ctx.onInvalidated` cleanup by @ledihildawan in [6b5d92c](https://github.com/ledihildawan/gdrive-size-crawler/commit/6b5d92c)

### Fixed

- **Modern Web Guidance Accessibility & UX (`App.svelte`, `FolderTreeView.svelte`, `HistoryPanel.svelte`, `app.css`):** Added high-contrast `:focus-visible` outlines, `prefers-reduced-motion` support, `overscroll-behavior: contain`, `scrollbar-gutter: stable`, `text-wrap: balance/pretty`, full ARIA tab/alert/expanded semantics, and a native top-layer `<dialog>` confirmation for **Reset** by @ledihildawan in [c28e5b8](https://github.com/ledihildawan/gdrive-size-crawler/commit/c28e5b8)

## [0.5.1] - 2026-12-31

Refines the Side Panel UI with Google Sans Variable fluid typography, Hugeicons, custom extension icons, and responsive container queries.

### Changed

- **Side Panel UI & Typography (`src/entrypoints/sidepanel/`):** Refined light/dark surface tokens, streamlined above-the-fold hierarchy (single-row metric strip, Rescan URL moved to Settings, parent-only paths), capped long lists (50 items) with summary + Show more controls, and adopted self-hosted **Google Sans Variable** (`@fontsource-variable/google-sans`) with fluid `clamp()` typescale and modern `@container` range queries (`width <= 340px`, `width >= 480px`) by @ledihildawan in [a499f3f](https://github.com/ledihildawan/gdrive-size-crawler/commit/a499f3f)
- **Hugeicons & Custom Branding (`HugeIcon.svelte`, `public/icon.svg`, `public/icon/*.png`):** Replaced all raw Unicode/text symbols with **Hugeicons** (`@iconify-json/hugeicons`) and replaced default starter icons with custom Drive Folder Size squircle SVG/PNG icons by @ledihildawan in [bc6fdb6](https://github.com/ledihildawan/gdrive-size-crawler/commit/bc6fdb6)

### Fixed

- **Toolbar Overflow:** Fixed `Tree | List` toggle clipping on narrow Side Panel widths by adding `min-width: 0` on the filter input by @ledihildawan in [2a95567](https://github.com/ledihildawan/gdrive-size-crawler/commit/2a95567)

## [0.5.0] - 2026-12-31

Adds multi-account profile isolation (`/u/0`, `/u/1`, etc.) with automatic legacy data migration and an offline account switcher.

### Added

- **Multi-Account Support (`src/lib/storage.ts`, `src/lib/utils.ts`, `src/entrypoints/sidepanel/App.svelte`):** Isolated crawl state, UI state, and snapshot history per Google Drive account profile (`/u/0`, `/u/1`, etc.), with automatic migration of legacy single-account data to `u0` and an offline account switcher by @ledihildawan in [17d54de](https://github.com/ledihildawan/gdrive-size-crawler/commit/17d54de)

## [0.4.0] - 2026-12-31

Adds an interactive expand/collapse Folder Tree view and an interactive Queue Manager (Move to Top and Remove) in the Side Panel.

### Added

- **Interactive Folder Tree (`src/entrypoints/sidepanel/FolderTreeView.svelte`):** Parent-child hierarchical tree view with expand/collapse per folder, Expand/Collapse All, Tree/List view toggle, per-level sorting, and ancestor-aware search by @ledihildawan in [4aa5ce9](https://github.com/ledihildawan/gdrive-size-crawler/commit/4aa5ce9)
- **Interactive Queue Manager (`src/lib/folder-queue.ts`, `src/entrypoints/sidepanel/App.svelte`):** Added **Move to Top** (`↑`, compatible with both `BFS` and `DFS`) and **Remove** (`×`) actions directly in the Side Panel Queue tab by @ledihildawan in [4aa5ce9](https://github.com/ledihildawan/gdrive-size-crawler/commit/4aa5ce9)

## [0.3.0] - 2026-12-31

Adds dated scan snapshots with growth comparison history and offline CSV/JSON export directly from `browser.storage.local`.

### Added

- **Scan Snapshots & History (`src/entrypoints/sidepanel/HistoryPanel.svelte`):** Automatically save dated scan snapshots in `chrome.storage.local` on scan completion (or manually with a custom label), compare folder size growth over time (`+`/`-`/`New`/`Removed`), and export historical snapshots by @ledihildawan in [50cf851](https://github.com/ledihildawan/gdrive-size-crawler/commit/50cf851)
- **Offline Export & `includeAncestors` Option (`src/lib/export.ts`):** Shared export builder allowing CSV/JSON downloads directly from `browser.storage.local` even when the Google Drive tab is inactive or closed, with an option to include ancestor breadcrumb folders by @ledihildawan in [50cf851](https://github.com/ledihildawan/gdrive-size-crawler/commit/50cf851)

## [0.2.0] - 2026-12-31

Adds Chrome desktop notifications when a Google Drive scan queue finishes.

### Added

- **Desktop Notifications (`chrome.notifications`):** Notify when a Drive scan completes, with a toggle in Side Panel settings and click-to-focus Drive tab support by @ledihildawan in [3335ca3](https://github.com/ledihildawan/gdrive-size-crawler/commit/3335ca3)

## [0.1.0] - 2026-12-31

### Added

- **Manifest V3 Extension Architecture:** Built with WXT, Svelte 5 (runes), Vite, and strict TypeScript.
- **Side Panel Control Center:** Persistent Side Panel UI (`openPanelOnActionClick`) with live status badge (`IDLE`, `SCANNING`, `COOLDOWN`, `HALTED`) and toolbar badge indicators.
- **Automated Folder Crawler:** Content script for `https://drive.google.com/*` with breadcrumb path resolution, auto-scrolling, SPA navigation, and configurable `BFS` / `DFS` traversal.
- **Unique Size Calculation:** Direct and recursive subtree size computation with global item deduplication and multilingual size parsing (`B` through `PB`).
- **Selective Rescan & Inspection:** Re-queue folders by URL/ID or directly from the folder list, with search, sorting (`Subtree Size`, `Direct Size`, `Path A-Z`, `Status`), and live Queue viewer.
- **Progress Persistence & Export:** Automatic state persistence via `chrome.storage.local` and one-click **CSV** / **JSON** report downloads.
- **Engineering & Release Infrastructure:** GitHub Actions CI, Changesets versioning, tag-driven GitHub Releases, and `AGENTS.md` guidelines.

[Unreleased]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.9.2...HEAD
[0.9.2]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.9.1...v0.9.2
[0.9.1]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.6.1...v0.7.0
[0.6.1]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.5.2...v0.6.0
[0.5.2]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/ledihildawan/gdrive-size-crawler/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/ledihildawan/gdrive-size-crawler/releases/tag/v0.1.0
