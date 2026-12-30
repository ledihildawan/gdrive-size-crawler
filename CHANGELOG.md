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
- **Dukungan Multi-Akun (`/u/0`, `/u/1`, dst.):** Memisahkan key penyimpanan di `src/lib/storage.ts` per profil akun agar data scan antar-akun tidak bercampur.
- **Interactive Folder Tree (Expand/Collapse):** Tampilan hierarki pohon folder induk-anak yang dapat di-expand/collapse (menggantikan atau melengkapi flat list di `App.svelte`).
- **Queue Manager Interaktif:** Aksi untuk menghapus item dari antrean atau memprioritaskan folder (*Move to Top*) langsung dari tab Queue di Side Panel.
- **Dashboard & Visualisasi Grafik (Treemap / Bar Chart):** Halaman Dashboard penuh dengan grafik *Top Space Hogs* untuk melihat folder pemakan kuota terbesar secara visual.
- **Snapshot & Riwayat Scan:** Menyimpan hasil scan per tanggal di `chrome.storage.local` untuk membandingkan pertumbuhan ukuran folder dari waktu ke waktu.
- **Desktop Notification (`chrome.notifications`):** Notifikasi otomatis saat seluruh antrean selesai dipindai (`All folders scanned`).
- **Export Offline & Opsi `includeAncestors`:** Membaca langsung dari snapshot `browser.storage.local` agar ekspor CSV/JSON tetap berfungsi meski tab Google Drive tidak aktif atau sudah ditutup.

[Unreleased]: https://github.com/ledihildawan/gdrive-size-crawler/compare/main...HEAD
