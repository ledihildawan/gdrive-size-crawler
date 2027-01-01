import { DriveScope, FileCategory, type DriveQuota } from './types';
import {
  classifyFileTitle,
  extractAccountKey,
  inferScopeFromRootName,
  SizeCodec,
} from './utils';

const FOLDER_ARIA_RE =
  /\b(folder|dossier|ordner|carpeta|pasta|cartella|map|папка|тека|フォルダ|文件夹|資料夾|폴더|مجلد|mappe)\b/i;

const SHORTCUT_RE =
  /\b(pintasan|shortcut|raccourci|verknüpfung|atajo|atalho|scorciatoia|snelkoppeling)\b|(?:ярлык|ショートカット|快捷方式|捷徑|바로가기|اختصار)/i;

export interface BreadcrumbSegment {
  id: string;
  name: string;
}

const extractRowName = (row: HTMLElement, id: string): string => {
  const firstCell = row.querySelector<HTMLElement>(
    'td:first-child, [role="gridcell"]:first-child',
  );
  const candidates = [
    firstCell?.querySelector<HTMLElement>('strong')?.textContent,
    firstCell?.querySelector<HTMLElement>('[data-id][dir="auto"]')?.textContent,
    firstCell?.innerText,
    firstCell?.textContent,
    firstCell
      ?.querySelector<HTMLElement>('[data-tooltip]')
      ?.getAttribute('data-tooltip'),
    firstCell
      ?.querySelector<HTMLElement>('[aria-label]')
      ?.getAttribute('aria-label'),
    row.innerText,
  ];
  for (const raw of candidates) {
    const line = (raw || '')
      .split('\n')
      .map((s) => s.trim())
      .find(Boolean);
    if (line) return line;
  }
  return id;
};

export interface ScannedFolder {
  id: string;
  name: string;
}

export interface ScannedFile {
  id: string;
  name: string;
  bytes: number;
  categoryHint?: FileCategory;
  extHint?: string;
}

const detectFileHintFromRow = (
  row: HTMLElement,
): { categoryHint?: FileCategory; extHint?: string } => {
  const titleEl = row.querySelector('svg title');
  const byTitle = classifyFileTitle(titleEl?.textContent);
  if (byTitle) {
    return {
      categoryHint: byTitle.category,
      extHint: byTitle.extHint,
    };
  }

  const svgs = row.querySelectorAll('svg');
  for (const svg of svgs) {
    const bgRect = svg.querySelector('rect[width="18"][height="18"]');
    const fill = bgRect?.getAttribute('fill')?.toUpperCase();
    if (!fill) continue;

    if (fill === '#5F6368') {
      return { categoryHint: FileCategory.ARCHIVE };
    }
    if (fill === '#3186FF' || fill === '#4285F4') {
      return { categoryHint: FileCategory.DOCUMENT };
    }
    if (fill === '#0F9D58' || fill === '#188038' || fill === '#0EBC5F') {
      return { categoryHint: FileCategory.DOCUMENT };
    }
    if (fill === '#F4B400' || fill === '#FBBC04' || fill === '#FECD06') {
      return { categoryHint: FileCategory.DOCUMENT };
    }
    if (fill === '#FC413D' || fill === '#EA4335') {
      const pathD = svg.querySelector('path')?.getAttribute('d') ?? '';
      if (pathD.startsWith('M5.81045')) {
        return { categoryHint: FileCategory.DOCUMENT, extHint: 'pdf' };
      }
      if (pathD.startsWith('M7.71462')) {
        return { categoryHint: FileCategory.IMAGE };
      }
    }
  }

  return {};
};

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

const alignDriveBasePath = (url: string): string => {
  try {
    const parsed = new URL(url);
    if (parsed.origin !== 'https://drive.google.com') return url;
    const base = getBasePath();
    const rest = parsed.pathname.replace(/^\/drive(?:\/u\/\d+)?/i, '');
    return `${base}${rest}${parsed.search}${parsed.hash}`;
  } catch {
    return url;
  }
};

export const DriveDOM = {
  isDriveFolderView(url = window.location.href): boolean {
    return /^https:\/\/drive\.google\.com\/drive(\/|$)/i.test(url);
  },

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

  navigateUrl(url: string): string {
    cachedScroller = null;
    const aligned = alignDriveBasePath(url);
    try {
      window.history.pushState({}, '', aligned);
      window.dispatchEvent(new PopStateEvent('popstate'));
    } catch {
      window.location.assign(aligned);
    }
    return aligned;
  },

  async navigateAndVerify(url: string, waitMs = 180): Promise<boolean> {
    const aligned = DriveDOM.navigateUrl(url);
    let targetPath = '';
    try {
      targetPath = new URL(aligned).pathname.replace(/\/+$/, '');
    } catch {
      return false;
    }
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    const currentPath = window.location.pathname.replace(/\/+$/, '');
    return currentPath === targetPath;
  },

  navigate(id: string): string {
    return DriveDOM.navigateUrl(DriveDOM.buildUrl(id));
  },

  clearScrollCache(): void {
    cachedScroller = null;
  },

  readQuota(): DriveQuota | null {
    const el = document.querySelector('[data-target="quota"]');
    const text = el?.textContent?.trim();
    if (!text) return null;

    const matches = text.match(/[\d.,\u0660-\u0669\u06f0-\u06f9\u0966-\u096f\uff10-\uff19]+\s*[a-zA-Z\u0400-\u04FF\u0600-\u06FF\u3040-\u9FFF\uAC00-\uD7AF]+/g);
    if (!matches || matches.length === 0) return null;

    const parsed = matches
      .map((m) => SizeCodec.parse(m))
      .filter((b) => b > 0);
    const usedBytes = parsed[0] ?? 0;
    const totalBytes = parsed[1] ?? 0;
    if (usedBytes <= 0 && totalBytes <= 0) return null;

    return {
      usedBytes,
      totalBytes,
      usedText: SizeCodec.humanize(usedBytes),
      totalText: totalBytes > 0 ? SizeCodec.humanize(totalBytes) : 'Unlimited',
    };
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

  isShortcutRow(row: HTMLElement): boolean {
    const svgTitle = row.querySelector('svg title')?.textContent ?? '';
    if (SHORTCUT_RE.test(svgTitle)) return true;
    const ariaLabel = row.getAttribute('aria-label') ?? '';
    return SHORTCUT_RE.test(ariaLabel);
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
      if (!id || DriveDOM.isShortcutRow(row)) continue;

      if (DriveDOM.isFolderRow(row)) {
        folders.push({
          id,
          name: extractRowName(row, id),
        });
        continue;
      }

      const sizeCell = row.querySelector(
        'td[data-column-id="1"], [role="gridcell"][data-column-id="6"], [data-tooltip*="Size"], [data-tooltip*="Ukuran"]',
      );
      if (!sizeCell) continue;

      const bytes = SizeCodec.parse(sizeCell.textContent);
      if (bytes > 0) {
        const hint = detectFileHintFromRow(row);
        files.push({
          id,
          name: extractRowName(row, id),
          bytes,
          categoryHint: hint.categoryHint,
          extHint: hint.extHint,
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
