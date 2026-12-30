import { defineConfig } from 'wxt';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-svelte'],
  manifest: {
    name: 'Google Drive Folder Size',
    description:
      'Count unique file sizes across nested Google Drive folders with auto-scroll, progress saving, and CSV/JSON export.',
    permissions: ['sidePanel', 'storage', 'activeTab', 'notifications'],
    host_permissions: ['https://drive.google.com/*'],
    action: {
      default_title: 'Open Drive Folder Size',
    },
  },
});
