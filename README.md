# Google Drive Size Crawler

Chrome extension (Manifest V3) built with **WXT**, **Svelte 5**, and **Vite** to calculate unique file sizes across nested Google Drive folders with auto-scroll, Side Panel UI, progress persistence, and CSV/JSON export.

## Features

- **Side Panel Control Center:** Stays open alongside `drive.google.com` during automated folder navigation and scrolling.
- **BFS & DFS Traversal:** Switch between Breadth-First and Depth-First crawling on the fly.
- **Unique File Deduplication:** Computes both direct folder size and recursive subtree size without double-counting shared items.
- **Multilingual Size Parser:** Parses file sizes across Google Drive locales (`B`, `KB`, `MB`, `GB`, `TB`, `PB`, etc.).
- **Selective Rescan & Queue View:** Re-queue any folder by URL/ID or directly from the folder list.
- **Progress Persistence:** Saves crawl state in `chrome.storage.local` so scans can resume seamlessly.
- **Export:** Download full folder reports as **CSV** or **JSON**.

## Development

### Prerequisites

- Node.js 20+ (tested with Node 24)
- `pnpm`

### Commands

```bash
pnpm install       # Install dependencies and run wxt prepare
pnpm dev           # Start WXT dev server with HMR in Chrome
pnpm check         # Run svelte-check & TypeScript diagnostics
pnpm build         # Build production bundle (.output/chrome-mv3)
pnpm zip           # Package extension zip (.output/*.zip)
```

### Load Unpacked in Chrome

1. Run `pnpm build`.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select `.output/chrome-mv3`.
4. Open [Google Drive](https://drive.google.com) and click the extension toolbar icon to open the Side Panel.

## Release & Tagging Workflow

This repository uses **Semantic Versioning** (`vMAJOR.MINOR.PATCH`), **Conventional Commits**, and automated **GitHub Releases** via tags:

1. **Commit with Conventional Commits:**
   - `feat: ...` (new feature)
   - `fix: ...` (bug fix)
   - `refactor: ...`, `perf: ...`, `docs: ...`, `chore: ...`, `ci: ...`
2. **Update `CHANGELOG.md`:**
   - Move items from `[Unreleased]` into a new `## [X.Y.Z] - YYYY-MM-DD` section and update comparison links at the bottom.
3. **Bump version & create annotated tag:**
   ```bash
   pnpm version <patch|minor|major> --no-git-tag-version
   git add package.json CHANGELOG.md
   git commit -m "chore(release): vX.Y.Z"
   git tag -a vX.Y.Z -m "Release vX.Y.Z"
   git push origin main --follow-tags
   ```
4. **Automated Release:**
   - Pushing a `v*.*.*` tag triggers [`.github/workflows/release.yml`](.github/workflows/release.yml), which runs `pnpm check`, packages `.output/*.zip`, extracts the matching section from `CHANGELOG.md`, and publishes a GitHub Release with the `.zip` artifact attached.
