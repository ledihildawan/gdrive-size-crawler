# Google Drive Size Crawler

[![Release](https://img.shields.io/github/v/release/ledihildawan/gdrive-size-crawler)](https://github.com/ledihildawan/gdrive-size-crawler/releases)
[![CI](https://github.com/ledihildawan/gdrive-size-crawler/actions/workflows/ci.yml/badge.svg)](https://github.com/ledihildawan/gdrive-size-crawler/actions/workflows/ci.yml)

Chrome Extension (Manifest V3) built with **WXT**, **Svelte 5**, **Vite**, and **TypeScript** to calculate unique file sizes across nested Google Drive folders with auto-scroll, a Side Panel UI, multi-account isolation, scan history snapshots, and offline CSV/JSON export.

## Features

- **Side Panel Control Center:** Stays open alongside `drive.google.com` during automated folder navigation and scrolling, styled with `Google Sans`, Hugeicons, and container-query responsive typography.
- **Drive Scope Separation:** Automatically separates and filters scan data between **My Drive** and **Shared with me** (`Dibagikan kepada saya`).
- **Multi-Account Isolation (`/u/0`, `/u/1`, ...):** Isolates `chrome.storage.local` keys per Google account profile so scan data across accounts never mixes.
- **Interactive Folder Tree & Queue Manager:** Browse results in an expandable/collapsible parent-child **Tree** view or flat **List**, filter and sort by subtree size, direct size, file count, or name, and remove or prioritize (*Move to Top*) queued folders directly from the **Queue** tab.
- **BFS & DFS Traversal:** Switch between Breadth-First and Depth-First crawling on the fly, or selectively rescan any folder by URL or ID.
- **Unique File Deduplication & Multilingual Size Parser:** Computes both direct folder size and recursive subtree size without double-counting shared items, parsing sizes across Google Drive locales (`B`, `KB`, `MB`, `GB`, `TB`, `PB`, etc.).
- **Scan Snapshots & History:** Stores dated scan snapshots in `chrome.storage.local` to compare folder size growth over time.
- **Offline CSV/JSON Export:** Reads directly from saved snapshots in `chrome.storage.local` so exports work even when the Google Drive tab is inactive or closed, with an optional `includeAncestors` breadcrumb setting.
- **Desktop Notifications:** Sends a Chrome notification when all queued folders finish scanning.

## Repository Structure

This repository is organized as a **pnpm** + **Turborepo** monorepo linted with **oxlint**:

```text
.
├── apps/
│   └── extension/
│       ├── src/
│       │   ├── entrypoints/
│       │   │   ├── background.ts     # Service worker, badge state & notifications
│       │   │   ├── content.ts        # Content script on drive.google.com
│       │   │   └── sidepanel/        # Svelte 5 Side Panel UI & components
│       │   └── lib/                  # Core crawler, DOM parser, tree, queue & storage
│       ├── package.json
│       └── wxt.config.ts
├── .github/workflows/                # CI, Version PR, and Release workflows
├── CHANGELOG.md
├── .oxlintrc.json
├── pnpm-workspace.yaml
└── turbo.json
```

## Development

### Prerequisites

- **Node.js** 24+ (CI runs on Node 24)
- **pnpm** 10+

### Commands

Run all commands from the monorepo root:

```bash
pnpm install        # Install workspace dependencies and run wxt prepare
pnpm dev            # Start WXT dev server with HMR in Chrome
pnpm lint           # Run oxlint across the monorepo (0 errors required)
pnpm check          # Typecheck Svelte + TypeScript via Turborepo
pnpm build          # Build production MV3 bundle (apps/extension/.output/chrome-mv3)
pnpm zip            # Package extension zip (apps/extension/.output/*.zip)
pnpm changeset      # Create a changeset entry for user-facing changes
```

### Load Unpacked in Chrome

1. Run `pnpm build`.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select `apps/extension/.output/chrome-mv3`.
4. Open [Google Drive](https://drive.google.com) and click the extension toolbar icon to open the Side Panel.

## Release & Tagging Workflow (Changesets)

This repository uses **Changesets** (`@changesets/cli`), **Semantic Versioning**, and tag-based **GitHub Releases**:

1. **Record changes during development:**

   ```bash
   pnpm changeset
   ```

   Select `patch` / `minor` / `major`, write a concise summary of your change, and commit the generated `.changeset/*.md` file with your code.

2. **Automatic Version PR:**
   - Pushing `.changeset/*.md` files to `main` triggers [`.github/workflows/version-pr.yml`](.github/workflows/version-pr.yml), which opens or updates a `chore(release): version packages` PR that bumps `apps/extension/package.json` and updates `CHANGELOG.md`.
   - You can also run `pnpm version-packages` locally if preferred.

3. **Publish a Release (only when ready):**
   - Merge the `chore(release): version packages` PR, pull `main`, then create and push an annotated version tag:

     ```bash
     git pull origin main
     git tag -a vX.Y.Z -m "Release vX.Y.Z"
     git push origin vX.Y.Z
     ```

   - Pushing a `v*.*.*` tag triggers [`.github/workflows/release.yml`](.github/workflows/release.yml), which verifies the tag version, runs `pnpm lint`, `pnpm check`, and `pnpm zip`, extracts the matching release notes from `CHANGELOG.md`, and publishes a GitHub Release with the `.zip` artifact attached.

## Support

If this extension saves you time managing your Google Drive storage, consider supporting its development:

- **Star the repository** on GitHub to help others discover it.
- **Report issues or suggest features** via [GitHub Issues](https://github.com/ledihildawan/gdrive-size-crawler/issues).
- **Donate:** [PayPal.me](https://paypal.me/ch1month) · [Saweria](https://saweria.co/ledihildawan)
- **USDT (Tron / TRC20):** `TBKw2cAW5981pKDUVHjEXeP1JN3THAg3uF`
