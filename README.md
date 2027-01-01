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

## Install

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

## Contributing & License

Want to build from source, inspect the monorepo layout, or contribute? See [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).

Licensed under the [MIT License](LICENSE).
