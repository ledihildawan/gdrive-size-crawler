# Contributing & Development Guide

Thank you for your interest in contributing to **Google Drive Size Crawler**!

This repository is a **pnpm workspaces** + **Turborepo** monorepo linted with **Oxlint** and **markdownlint-cli2**:

- `apps/extension` — Chrome Extension (Manifest V3) built with **WXT**, **Svelte 5**, **Vite**, and **TypeScript**.
- `apps/web` — Landing page built with **Astro** and deployed to GitHub Pages.

## Repository Structure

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

## Prerequisites

- **Node.js** 24+ (CI runs on Node 24)
- **pnpm** 10+

## Commands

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

## Load Unpacked from Source

1. Run `pnpm build`.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select `apps/extension/.output/chrome-mv3`.

## Pull Requests & Commits

- Create a short-lived branch from `main` (`feat/*`, `fix/*`, `chore/*`, `refactor/*`, `docs/*`) and open a Pull Request into `main`.
- Follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `ci:`).
- Ensure `pnpm lint`, `pnpm check`, and `pnpm build` pass before opening a PR.

## Release & Tagging Workflow (Changesets)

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
