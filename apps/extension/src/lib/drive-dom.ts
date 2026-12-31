import { DriveScope } from './types';
import {
  extractAccountKey,
  inferScopeFromRootName,
  SizeCodec,
} from './utils';

const FOLDER_ARIA_RE =
  /\b(folder|dossier|ordner|carpeta|pasta|cartella|map|папка|тека|フォルダ|文件夹|資料夾|폴더|مجلد|mappe)\b/i;

export interface BreadcrumbSegment {
  id: string;
  name: string;
}

export interface ScannedFolder {
  id: string;
  name: string;
}

export interface ScannedFile {
  id: string;
  name: string;
  bytes: number;
}

let cachedScroller: Element | null = null;

const isScrollable = (el: Element): boolean => {
  const s = window.getComputedStyle(el);
  return (
    (s.overflowY === 'auto' || s.overflowY === 'scroll') &&
    el.scrollHeight > el.clientHeight
  );
};

const getBasePath = (): string => {
  const clean = window.location.href.split(/[?#]/)[0] ?? '';
  const match = clean.match(/^(https:\/\/drive\.google\.com\/drive\/u\/\d+)/i);
  return match?.[1] ?? 'https://drive.google.com/drive';
};

export const DriveDOM = {
  getAccountKey(): string {
    return extractAccountKey(window.location.href);
  },

  parseLocation(): { id: string; url: string } {
    const url = window.location.href.split(/[?#]/)[0] ?? window.location.href;
    const seg = url.match(/\/folders\/([^/]+)/);
    if (seg?.[1]) return { id: seg[1], url };
    if (/\/shared-with-me(?:\/|$)/i.test(url)) {
      return { id: 'shared-with-me', url };
    }
    if (/\/shared-drives(?:\/|$)/i.test(url)) {
      return { id: 'shared-drives', url };
    }
    return { id: 'root', url };
  },

  buildUrl(id: string): string {
    const base = getBasePath();
    if (id === 'root') return `${base}/my-drive`;
    if (id === 'shared-with-me') return `${base}/shared-with-me`;
    if (id === 'shared-drives') return `${base}/shared-drives`;
    return `${base}/folders/${id}`;
  },

  detectScope(url: string, segments: BreadcrumbSegment[]): DriveScope {
    if (/\/shared-with-me(?:\/|$)/i.test(url)) {
      return DriveScope.SHARED_WITH_ME;
    }
    if (/\/shared-drives(?:\/|$)/i.test(url)) {
      return DriveScope.SHARED_DRIVES;
    }
    if (/\/my-drive(?:\/|$)/i.test(url)) {
      return DriveScope.MY_DRIVE;
    }

    const first = segments[0];
    if (first?.id === 'root') return DriveScope.MY_DRIVE;
    if (first?.id === 'shared-with-me') return DriveScope.SHARED_WITH_ME;
    if (first?.id === 'shared-drives') return DriveScope.SHARED_DRIVES;

    const byName = inferScopeFromRootName(first?.name);
    if (byName) return byName;

    return DriveScope.OTHER;
  },

  navigate(id: string): string {
    cachedScroller = null;
    const url = DriveDOM.buildUrl(id);
    try {
      window.history.pushState({}, '', url);
      window.dispatchEvent(new PopStateEvent('popstate'));
    } catch {
      window.location.assign(url);
    }
    return url;
  },

  clearScrollCache(): void {
    cachedScroller = null;
  },

  openBreadcrumbMenu(): boolean {
    const button = document.querySelector<HTMLElement>(
      '.o-Yc-Vf-d[role="button"], [data-target="collapsedFolderButton"]',
    );
    if (!button) return false;
    for (const type of ['mousedown', 'mouseup', 'click'] as const) {
      button.dispatchEvent(
        new MouseEvent(type, {
          view: window,
          bubbles: true,
          cancelable: true,
          buttons: 1,
        }),
      );
    }
    button.focus();
    return true;
  },

  readBreadcrumb(): {
    current: string;
    path: string;
    segments: BreadcrumbSegment[];
  } {
    const segments: BreadcrumbSegment[] = [];
    const seenNames = new Set<string>();
    const seenIds = new Set<string>();

    const add = (id: string, name: string) => {
      if (!name) return;
      if (id && seenIds.has(id)) return;
      if (!id && seenNames.has(name)) return;
      if (seenNames.has(name) && (!id || seenIds.has(id))) return;
      if (id) seenIds.add(id);
      seenNames.add(name);
      segments.push({ id, name });
    };

    const menuItems = document.querySelectorAll(
      '[data-target="collapsedFolderDropdown"] [role="menuitem"][data-id]',
    );
    for (const item of menuItems) {
      const id = item.getAttribute('data-id') || '';
      const name =
        item.querySelector('.a-v-T')?.textContent?.trim() ||
        item.querySelector('[aria-label]')?.getAttribute('aria-label')?.trim() ||
        '';
      add(id, name);
    }

    const barItems = document.querySelectorAll(
      'nav[role="navigation"].o-Yc [role="listitem"]',
    );
    for (const li of barItems) {
      if (li.querySelector('[data-target="collapsedFolderButton"]')) continue;
      const el =
        li.querySelector('[role="link"][data-id], .o-Yc-o-T') ||
        li.querySelector('[role="button"][aria-label]');
      if (!el) continue;
      add(
        el.getAttribute('data-id') || '',
        el.getAttribute('aria-label')?.trim() || el.textContent?.trim() || '',
      );
    }

    if (segments.length === 0) {
      const title =
        document.title.replace(/\s*[-–—]\s*google\s+.*$/i, '').trim() || 'Root';
      segments.push({ id: '', name: title });
    }

    const lastSegment = segments[segments.length - 1];
    return {
      current: lastSegment?.name ?? 'Root',
      path: `/ > ${segments.map((s) => s.name).join(' > ')}`,
      segments,
    };
  },

  isFolderRow(row: Element | null): boolean {
    if (!row) return false;

    if (row.getAttribute('data-target') === 'folder') return true;
    if (row.getAttribute('data-type') === 'folder') return true;

    const aria = row.getAttribute('aria-label') || '';
    if (FOLDER_ARIA_RE.test(aria)) return true;

    const paths = row.querySelectorAll('path');
    for (const path of paths) {
      const d = path.getAttribute('d') || '';
      if (
        d.includes('20,6h-8l-2-2H4') ||
        d.includes('M10,4H4C2.9,4') ||
        d.includes('M10,4H4') ||
        d.includes('L10,4z') ||
        d.includes('M10,4H4C2.9,4,2.01,4.9,2.01,6')
      ) {
        return true;
      }
    }

    return false;
  },

  scanRows(): { folders: ScannedFolder[]; files: ScannedFile[] } {
    const scope = document.querySelector('[role="main"]') || document;
    const rows = scope.querySelectorAll<HTMLElement>(
      'tr[data-id], [role="row"][data-id]',
    );
    const folders: ScannedFolder[] = [];
    const files: ScannedFile[] = [];

    for (const row of rows) {
      const id = row.getAttribute('data-id');
      if (!id) continue;

      if (DriveDOM.isFolderRow(row)) {
        folders.push({
          id,
          name: (row.innerText || '').split('\n')[0]?.trim() || id,
        });
        continue;
      }

      const sizeCell = row.querySelector(
        'td[data-column-id="1"], [role="gridcell"][data-column-id="6"], [data-tooltip*="Size"], [data-tooltip*="Ukuran"]',
      );
      if (!sizeCell) continue;

      const bytes = SizeCodec.parse(sizeCell.textContent);
      if (bytes > 0) {
        files.push({
          id,
          name: (row.innerText || '').split('\n')[0]?.trim() || id,
          bytes,
        });
      }
    }

    return { folders, files };
  },

  findScroller(): Element | null {
    if (cachedScroller && document.contains(cachedScroller)) {
      return cachedScroller;
    }
    const main = document.querySelector('[role="main"]');
    if (!main) return null;

    cachedScroller = isScrollable(main)
      ? main
      : Array.from(main.querySelectorAll('*')).find(isScrollable) || null;

    return cachedScroller;
  },

  scrollToBottom(): number {
    const target = DriveDOM.findScroller();
    if (!target) return 0;
    target.scrollTop = target.scrollHeight;
    return target.scrollHeight;
  },
};
