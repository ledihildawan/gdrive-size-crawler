# AGENTS.md

Instructions for AI coding agents working in `gdrive-size-crawler`.

## Project Overview

Monorepo (**pnpm workspaces** + **Turborepo** + **oxlint**) containing the **Google Drive Size Crawler** Chrome Extension (Manifest V3) built with **WXT**, **Svelte 5**, **Vite**, and **TypeScript**.

## Commands

Run from the monorepo root (`pnpm` is required):

```bash
pnpm install        # Install workspace dependencies & run wxt prepare
pnpm lint           # Run oxlint across the monorepo (must pass with 0 errors)
pnpm check          # Typecheck Svelte + TypeScript via Turborepo (0 errors/warnings)
pnpm build          # Production MV3 build (apps/extension/.output/chrome-mv3)
pnpm zip            # Package extension zip (apps/extension/.output/*.zip)
pnpm dev            # Start WXT dev server with HMR in Chrome
pnpm changeset      # Create a changeset entry for user-facing changes
```

Always run `pnpm lint`, `pnpm check`, and `pnpm build` after code changes before committing.

## Repository Structure

- `turbo.json`, `pnpm-workspace.yaml`, `.oxlintrc.json` — Turborepo pipeline, pnpm workspaces (`apps/*`, `packages/*`), and Oxlint config.
- `apps/extension/wxt.config.ts` — WXT configuration, `srcDir: 'src'`, MV3 permissions, and `host_permissions`.
- `apps/extension/src/entrypoints/background.ts` — Service worker (`openPanelOnActionClick`, toolbar badge updates, completion notifications).
- `apps/extension/src/entrypoints/content.ts` — Content script injected on `https://drive.google.com/*`; handles `CrawlerCommand` messages.
- `apps/extension/src/entrypoints/sidepanel/` — Svelte 5 Side Panel UI (`App.svelte`, `FolderTreeView.svelte`, `HistoryPanel.svelte`, `HugeIcon.svelte`, `main.ts`, `app.css`, `index.html`).
- `apps/extension/src/lib/` — Core crawler modules (`types.ts`, `utils.ts`, `drive-dom.ts`, `folder-queue.ts`, `folder-tree.ts`, `storage.ts`, `export.ts`, `crawler.ts`).

## Coding Conventions

- **Svelte 5 Runes:** Use `$state`, `$derived`, `$effect`, `onclick={...}`, and `class={{ ... }}` or array class syntax. Do not use deprecated Svelte 4 syntax (`on:click`, `class:` directives, legacy `export let`).
- **Icons (Hugeicons):** Always use **Hugeicons** (`@iconify-json/hugeicons` via `src/entrypoints/sidepanel/HugeIcon.svelte`) for all UI icons — never raw Unicode symbols (`⚙`, `↻`, `↑`, `×`, `▸`, `▾`) or emojis.
- **Strict TypeScript:** `.wxt/tsconfig.json` enables `noUncheckedIndexedAccess`. Guard array/regex match indexing (`match?.[1]`, `arr[i] ?? ...`) rather than using non-null assertions unless guaranteed.
- **Extension Boundaries:**
  - Keep all Google Drive DOM queries and selectors isolated inside `src/lib/drive-dom.ts`.
  - Use `browser.storage.local` via `src/lib/storage.ts` — never `localStorage` in extension pages or service workers.
  - Keep UI components in `src/entrypoints/` decoupled from DOM scraping; communicate via `CrawlerCommand` messages and `Storage.watchUiState`.

## Git, Branching & Release Workflow

- **Branching (GitHub Flow):** Always create short-lived branches from `main` (`feat/*`, `fix/*`, `chore/*`, `refactor/*`, `docs/*`), push the branch to `origin`, and open a Pull Request (`gh pr create`) into `main`. **Do NOT** merge directly into local `main` unless explicitly requested; wait for CI checks on the PR to pass before merging.
- **CLI Markdown Safety:** Always pass multi-line or backtick-containing Markdown descriptions to `gh` CLI (`gh pr create --body-file`, `gh pr edit --body-file`, `gh release edit --notes-file`) via UTF-8 files rather than inline shell strings so PowerShell escaping never corrupts backticks or formatting.
- **Commits:** Use Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `ci:`).
- **Versioning (Changesets):** For user-facing features or fixes, run `pnpm changeset` and commit the generated `.changeset/*.md` file.
- **Changelog Format:** Every `## [X.Y.Z] - YYYY-MM-DD` section in root `CHANGELOG.md` **must** start with a concise 1-sentence summary paragraph directly below the version heading (before `### Added` / `### Changed` / `### Fixed`).
- **Releases:** **Do NOT** create or push `v*.*.*` tags unless explicitly requested; pushing a version tag triggers `.github/workflows/release.yml` and publishes a GitHub Release.
- **Git Object Format:** This repository uses SHA-256 (`--object-format=sha256`).
