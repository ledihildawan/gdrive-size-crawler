# Google Drive Size Crawler

[![Release](https://img.shields.io/github/v/release/ledihildawan/gdrive-size-crawler)](https://github.com/ledihildawan/gdrive-size-crawler/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/ledihildawan/gdrive-size-crawler/ci.yml?branch=main&label=CI)](https://github.com/ledihildawan/gdrive-size-crawler/actions/workflows/ci.yml)
[![Website](https://img.shields.io/badge/Website-GitHub%20Pages-2563eb)](https://ledihildawan.github.io/gdrive-size-crawler/)

A Chrome extension that reveals the real size of your Google Drive folders, breaks down storage by file category and extension, and exports offline reports — all inside Chrome's Side Panel with zero external servers or OAuth permissions.

## Features

- **Side Panel Workspace:** Stays open beside `drive.google.com` as it scrolls and opens subfolders automatically, with instant in-tab folder and file navigation.
- **True Unique Folder Sizes:** Calculates both direct folder size and full subfolder totals without double-counting shared items, across Google Drive locales (`B`, `KB`, `MB`, `GB`, `TB`, `PB`).
- **File & Extension Breakdown:** Groups scanned files by category (*Video*, *Images*, *Audio*, *Archives*, *Documents*, *Code*) and top extensions, with instant search and ascending/descending sorting.
- **My Drive & Shared Separation:** Keeps **My Drive** and **Shared with me** results cleanly separated, with a 3-layer Drive Storage bar (*Scanned*, *Unscanned/Other*, *Free*).
- **Multi-Account Support:** Keeps scan data isolated per Google account profile (`/u/0`, `/u/1`, etc.) so different accounts never mix.
- **Scan History & Offline Export:** Saves dated snapshots so you can compare storage over time and export **CSV** or **JSON** reports even when Drive is closed.
- **100% Private & Local:** Everything runs locally in your browser. No data ever leaves your device.

## Install (For Users)

1. Download the latest `gdrive-size-crawler-*-chrome.zip` from [GitHub Releases](https://github.com/ledihildawan/gdrive-size-crawler/releases/latest) and extract it.
2. Open `chrome://extensions` in Chrome and enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the extracted folder.
4. Open [Google Drive](https://drive.google.com) and click the extension icon in your toolbar to open the Side Panel.

## Support

If this extension saves you time managing your Google Drive storage, consider supporting its development:

- **Star the repository** on GitHub to help others discover it.
- **Report issues or suggest features** via [GitHub Issues](https://github.com/ledihildawan/gdrive-size-crawler/issues).
- **Donate:** [PayPal.me](https://paypal.me/ch1month) · [Saweria](https://saweria.co/ledihildawan)
- **USDT (Tron / TRC20):** `TBKw2cAW5981pKDUVHjEXeP1JN3THAg3uF`

---

## Development

Monorepo powered by **pnpm workspaces** + **Turborepo**, linted with **Oxlint** and **markdownlint-cli2**:

- `apps/extension` — Chrome Extension (Manifest V3) built with **WXT**, **Svelte 5**, **Vite**, and **TypeScript**.
- `apps/web` — Landing page built with **Astro** and deployed to GitHub Pages.

### Repository Structure

```text
.
├── apps/
│   ├── extension/
│   │   ├── src/
│   │   │   ├── entrypoints/
│   │   │   │   ├── background.ts     # Service worker, badge state & notifications
│   │   │   │   ├── content.ts        # Content script on drive.google.com
│   │   │   │   └── sidepanel/        # Svelte 5 Side Panel UI & components
│   │   │   └── lib/                  # Core crawler, DOM parser, catalog & storage
│   │   ├── package.json
│   │   └── wxt.config.ts
│   └── web/
│       ├── src/
│       │   ├── pages/index.astro     # GitHub Pages landing page
│       │   └── styles/global.css     # Shared Evenlab OKLCH theme styles
│       ├── astro.config.mjs
│       └── package.json
├── .github/workflows/                # CI, Pages, Version PR & Release workflows
├── CHANGELOG.md
├── .oxlintrc.json
├── pnpm-workspace.yaml
└── turbo.json
```

### Prerequisites

- **Node.js** 24+ (CI runs on Node 24)
- **pnpm** 10+

### Commands

Run all commands from the monorepo root:

```bash
pnpm install        # Install workspace dependencies and run wxt prepare
pnpm dev            # Start WXT & Astro dev servers
pnpm lint           # Run oxlint and markdownlint-cli2 across the monorepo
pnpm check          # Typecheck Svelte, Astro, and TypeScript via Turborepo
pnpm build          # Build production MV3 extension and static landing page
pnpm zip            # Package extension zip (apps/extension/.output/*.zip)
pnpm changeset      # Create a changeset entry for user-facing changes
```

### Load Unpacked from Source

1. Run `pnpm build`.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select `apps/extension/.output/chrome-mv3`.

### Release & Tagging Workflow (Changesets)

1. **Record changes during development:**

   ```bash
   pnpm changeset
   ```

2. **Automatic Version PR:**
   - Pushing `.changeset/*.md` files to `main` triggers [`.github/workflows/version-pr.yml`](.github/workflows/version-pr.yml), which opens or updates a `chore(release): version packages` PR that bumps package versions and updates `CHANGELOG.md`.

3. **Publish a Release (only when ready):**
   - Merge the release PR, pull `main`, then create and push an annotated version tag:

     ```bash
     git pull origin main
     git tag -a vX.Y.Z -m "Release vX.Y.Z"
     git push origin vX.Y.Z
     ```

   - Pushing a `v*.*.*` tag triggers [`.github/workflows/release.yml`](.github/workflows/release.yml), which verifies the tag version, runs `pnpm lint`, `pnpm check`, and `pnpm zip`, extracts the matching release notes from `CHANGELOG.md`, and publishes a GitHub Release with the `.zip` artifact attached.
