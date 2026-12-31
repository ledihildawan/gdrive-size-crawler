import { extractAccountKey, SizeCodec } from './utils';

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
  bytes: number;
}

let cachedScroller: Element | null = null;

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
    return { id: seg?.[1] ?? 'root', url };
  },

  buildUrl(id: string): string {
    const base = getBasePath();
    return id === 'root' ? `${base}/my-drive` : `${base}/folders/${id}`;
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
      if (bytes > 0) files.push({ id, bytes });
    }

    return { folders, files };
  },

  findScroller(): Element | null {
    if (cachedScroller && document.contains(cachedScroller)) {
      return cachedScroller;
    }
    const main = document.querySelector('[role="main"]');
    if (!main) return null;

    const scrollable = (el: Element) => {
      const s = window.getComputedStyle(el);
      return (
        (s.overflowY === 'auto' || s.overflowY === 'scroll') &&
        el.scrollHeight > el.clientHeight
      );
    };

    cachedScroller = scrollable(main)
      ? main
      : Array.from(main.querySelectorAll('*')).find(scrollable) || null;

    return cachedScroller;
  },

  scrollToBottom(): number {
    const target = DriveDOM.findScroller();
    if (!target) return 0;
    target.scrollTop = target.scrollHeight;
    return target.scrollHeight;
  },
};
