/**
 * Google Drive Folder Size (v0.0.3)
 *
 * Counts unique file sizes across nested Google Drive folders directly
 * from DevTools Console, with automatic scrolling, progress saving,
 * breadcrumb path tracking, CSV/JSON export, and selective rescan.
 */
(() => {
  'use strict';

  const APP_VERSION = '0.0.3';
  const STORAGE_KEY = 'gdrive-crawler-state';
  const SCHEMA_VERSION = 1;
  const SAVE_INTERVAL_MS = 15_000;

  const Phase = Object.freeze({
    IDLE: 'IDLE',
    SCANNING: 'SCANNING',
    COOLDOWN: 'COOLDOWN',
    HALTED: 'HALTED',
  });

  const NodeStatus = Object.freeze({
    PENDING: 'PENDING',
    SCANNING: 'SCANNING',
    DONE: 'DONE',
  });

  const NodeSource = Object.freeze({
    BREADCRUMB: 'breadcrumb',
    SCAN: 'scan',
    VISITED: 'visited',
  });

  const SOURCE_RANK = Object.freeze({
    [NodeSource.BREADCRUMB]: 0,
    [NodeSource.SCAN]: 1,
    [NodeSource.VISITED]: 2,
  });

  const Strategy = Object.freeze({
    BFS: 'BFS',
    DFS: 'DFS',
  });

  const DEFAULTS = Object.freeze({
    MIN_DELAY_SEC: 1,
    MAX_DELAY_SEC: 3,
    IDLE_LIMIT_TICKS: 2,
    TICK_INTERVAL_MS: 1000,
    COMPACT_THRESHOLD: 64,
    POST_NAVIGATE_MS: 800,
    BREADCRUMB_WAIT_MS: 200,
  });

  const hashText = (input) => {
    let hash = 0x811c9dc5;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16);
  };

  const escapeCsv = (value) => {
    const str = String(value ?? '');
    return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };

  const downloadFile = (content, mime, filename) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const extractFolderId = (input) => {
    if (!input || typeof input !== 'string') return null;
    const trimmed = input.trim();

    // Pure ID (no slashes, reasonable length)
    if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed) && !trimmed.includes('/')) {
      return trimmed;
    }

    // URL patterns
    try {
      const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
      const match = url.pathname.match(/\/folders\/([a-zA-Z0-9_-]+)/);
      if (match) return match[1];
      if (url.pathname.includes('/my-drive')) return 'root';
    } catch {
      // not a URL
    }

    // Fallback: look for /folders/ anywhere
    const fallback = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    if (fallback) return fallback[1];

    return null;
  };

  class FolderQueue {
    #items = [];
    #head = 0;
    #seen = new Set();

    get size() { return this.#items.length - this.#head; }
    has(id) { return this.#seen.has(id); }

    enqueue(id) {
      if (!id || this.#seen.has(id)) return false;
      this.#seen.add(id);
      this.#items.push(id);
      return true;
    }

    dequeue(strategy = Strategy.BFS) {
      if (this.size === 0) return null;
      const id = strategy === Strategy.DFS
        ? this.#items.pop()
        : this.#items[this.#head++];

      this.#seen.delete(id);

      if (this.#head > DEFAULTS.COMPACT_THRESHOLD &&
          this.#head * 2 >= this.#items.length) {
        this.#items = this.#items.slice(this.#head);
        this.#head = 0;
      }
      return id;
    }

    remove(id) {
      if (!this.#seen.has(id)) return false;
      this.#seen.delete(id);
      const next = [];
      for (let i = this.#head; i < this.#items.length; i++) {
        if (this.#items[i] !== id) next.push(this.#items[i]);
      }
      this.#items = next;
      this.#head = 0;
      return true;
    }

    positionMap(strategy = Strategy.BFS) {
      const positions = new Map();
      let rank = 1;
      if (strategy === Strategy.DFS) {
        for (let i = this.#items.length - 1; i >= this.#head; i--) {
          positions.set(this.#items[i], rank++);
        }
      } else {
        for (let i = this.#head; i < this.#items.length; i++) {
          positions.set(this.#items[i], rank++);
        }
      }
      return positions;
    }

    toArray() { return this.#items.slice(this.#head); }

    load(ids) {
      this.clear();
      if (!Array.isArray(ids)) return;
      for (const id of ids) this.enqueue(id);
    }

    clear() {
      this.#items.length = 0;
      this.#head = 0;
      this.#seen.clear();
    }
  }

  const SizeCodec = (() => {
    const DIGIT_RANGES = Object.freeze([
      [0xff10, 0xff19],
      [0x0660, 0x0669],
      [0x06f0, 0x06f9],
      [0x0966, 0x096f],
    ]);

    const UNIT_TABLE = Object.freeze([
      { mult: 1024 ** 5, patterns: ['petabytes?', 'peta\\s*bytes?', 'pib', 'pb', 'po', 'пб', 'пбайт', 'بيتابايت', 'پتابایت', 'پېټابایټ', 'петабайт(?:ов|а)?', 'ペタバイト', '拍字节', '페타바이트'] },
      { mult: 1024 ** 4, patterns: ['terabytes?', 'tera\\s*bytes?', 'tib', 'tb', 'to', 'тб', 'тбайт', 'تيرابايت', 'ترابایت', 'تېرابایټ', 'терабайт(?:ов|а)?', 'テラバイト', '太字节', '테라바이트', 'ت\\.ب'] },
      { mult: 1024 ** 3, patterns: ['gigabytes?', 'giga\\s*bytes?', 'gib', 'gb', 'go', 'гб', 'гбайт', 'جيجابايت', 'غيغابايت', 'گیگابایت', 'гигабайт(?:ов|а)?', 'ギガバイト', '吉字节', '기가바이트', 'ج\\.ب', 'غ\\.ب'] },
      { mult: 1024 ** 2, patterns: ['megabytes?', 'mega\\s*bytes?', 'mib', 'mb', 'mo', 'мб', 'мбайт', 'ميجابايت', 'ميغابايت', 'مگابایت', 'мегабайт(?:ов|а)?', 'メガバイト', '兆字节', '메가바이트', 'م\\.ب'] },
      { mult: 1024, patterns: ['kilobytes?', 'kilo\\s*bytes?', 'kib', 'kb', 'ko', 'кб', 'кбайт', 'كيلوبايت', 'کیلوبایت', 'килобайт(?:ов|а)?', 'キロバイト', '千字节', '킬로바이트', 'ك\\.ب'] },
      { mult: 1, patterns: ['bytes?', 'octets?', 'bayt', 'baits?', 'bajt(?:ů|y|ów)?', 'байт(?:ов|а)?', 'بايت', 'بایت', 'バイト', '字节', '바이트', 'בייט', 'б', 'ب', 'o', 'b'] },
      { mult: 1 / 8, patterns: ['bits?', 'бит(?:а|ов)?', 'بت', 'ビット', '比特', '비트'] },
    ]);

    const COMPILED = UNIT_TABLE.map((u) => ({
      mult: u.mult,
      re: new RegExp(`^(?:${u.patterns.join('|')})$`, 'i'),
    }));

    const SIZE_RE = new RegExp(
      `(\\d+(?:[\\s.,]\\d+)*)\\s*(${UNIT_TABLE.flatMap((u) => u.patterns).join('|')})(?=$|[\\s.,;:!?()\\[\\]/])`,
      'i',
    );

    const OUTPUT_UNITS = Object.freeze(['B', 'KB', 'MB', 'GB', 'TB', 'PB']);
    const NUMBER_FMT = new Intl.NumberFormat('en-US');

    const normalize = (raw) => {
      let out = '';
      const str = String(raw);
      for (let i = 0; i < str.length; i++) {
        const code = str.charCodeAt(i);
        let mapped = null;
        for (const [start, end] of DIGIT_RANGES) {
          if (code >= start && code <= end) {
            mapped = String(code - start);
            break;
          }
        }
        out += mapped ?? str[i];
      }
      return out
        .replace(/\uFF0E/g, '.')
        .replace(/[\uFF0C\u066B]/g, ',')
        .replace(/\u066C/g, ' ')
        .replace(/[\u00A0\u2007\u202F\u2009]/g, ' ')
        .normalize('NFKC')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');
    };

    const parse = (raw) => {
      if (!raw) return 0;
      const match = normalize(raw).match(SIZE_RE);
      if (!match) return 0;

      let num = match[1].replace(/\s+/g, '');
      const lastComma = num.lastIndexOf(',');
      const lastDot = num.lastIndexOf('.');

      if (lastComma !== -1 && lastDot !== -1) {
        num = lastComma > lastDot
          ? num.replace(/\./g, '').replace(',', '.')
          : num.replace(/,/g, '');
      } else if (lastComma !== -1) {
        const parts = num.split(',');
        num = parts.length === 2 && parts[1].length <= 2
          ? num.replace(',', '.')
          : num.replace(/,/g, '');
      } else if (lastDot !== -1) {
        const parts = num.split('.');
        if (!(parts.length === 2 && parts[1].length <= 2)) {
          num = num.replace(/\./g, '');
        }
      }

      const value = Number.parseFloat(num);
      if (!Number.isFinite(value) || value < 0) return 0;
      const unit = COMPILED.find((u) => u.re.test(match[2]));
      return unit ? Math.round(value * unit.mult) : 0;
    };

    const humanize = (bytes) => {
      if (!bytes || bytes <= 0) return '0 B';
      const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), OUTPUT_UNITS.length - 1);
      return `${(bytes / 1024 ** idx).toFixed(2)} ${OUTPUT_UNITS[idx]}`;
    };

    const formatRaw = (bytes) => `${NUMBER_FMT.format(Math.round(bytes))} B`;

    return Object.freeze({ parse, humanize, formatRaw });
  })();

  const DriveDOM = (() => {
    const FOLDER_ARIA_RE = /\b(folder|dossier|ordner|carpeta|pasta|cartella|map|папка|тека|フォルダ|文件夹|資料夾|폴더|مجلد|mappe)\b/i;
    let cachedScroller = null;

    const getBasePath = () => {
      const clean = window.location.href.split(/[?#]/)[0];
      const match = clean.match(/^(https:\/\/drive\.google\.com\/drive\/u\/\d+)/i);
      return match ? match[1] : 'https://drive.google.com/drive';
    };

    const parseLocation = () => {
      const url = window.location.href.split(/[?#]/)[0];
      const seg = url.match(/\/folders\/([^/]+)/);
      return { id: seg ? seg[1] : 'root', url };
    };

    const buildUrl = (id) => {
      const base = getBasePath();
      return id === 'root' ? `${base}/my-drive` : `${base}/folders/${id}`;
    };

    const navigate = (id) => {
      cachedScroller = null;
      const url = buildUrl(id);
      try {
        window.history.pushState({}, '', url);
        window.dispatchEvent(new PopStateEvent('popstate'));
      } catch {
        window.location.assign(url);
      }
      return url;
    };

    const clearScrollCache = () => { cachedScroller = null; };

    const openBreadcrumbMenu = () => {
      const button = document.querySelector(
        '.o-Yc-Vf-d[role="button"], [data-target="collapsedFolderButton"]',
      );
      if (!button) return false;
      for (const type of ['mousedown', 'mouseup', 'click']) {
        button.dispatchEvent(new MouseEvent(type, {
          view: window,
          bubbles: true,
          cancelable: true,
          buttons: 1,
        }));
      }
      button.focus();
      return true;
    };

    const readBreadcrumb = () => {
      const segments = [];
      const seenNames = new Set();
      const seenIds = new Set();

      const add = (id, name) => {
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

      const barItems = document.querySelectorAll('nav[role="navigation"].o-Yc [role="listitem"]');
      for (const li of barItems) {
        if (li.querySelector('[data-target="collapsedFolderButton"]')) continue;
        const el =
          li.querySelector('[role="link"][data-id], .o-Yc-o-T') ||
          li.querySelector('[role="button"][aria-label]');
        if (!el) continue;
        add(
          el.getAttribute('data-id') || '',
          el.getAttribute('aria-label')?.trim() || el.textContent.trim(),
        );
      }

      if (segments.length === 0) {
        const title = document.title.replace(/\s*[-–—]\s*google\s+.*$/i, '').trim() || 'Root';
        segments.push({ id: '', name: title });
      }

      return {
        current: segments[segments.length - 1].name,
        path: `/ > ${segments.map((s) => s.name).join(' > ')}`,
        segments,
      };
    };

    const isFolderRow = (row) => {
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
    };

    const scanRows = () => {
      const scope = document.querySelector('[role="main"]') || document;
      const rows = scope.querySelectorAll('tr[data-id], [role="row"][data-id]');
      const folders = [];
      const files = [];

      for (const row of rows) {
        const id = row.getAttribute('data-id');
        if (!id) continue;

        if (isFolderRow(row)) {
          folders.push({
            id,
            name: (row.innerText || '').split('\n')[0].trim() || id,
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
    };

    const findScroller = () => {
      if (cachedScroller && document.contains(cachedScroller)) return cachedScroller;
      const main = document.querySelector('[role="main"]');
      if (!main) return null;

      const scrollable = (el) => {
        const s = window.getComputedStyle(el);
        return (s.overflowY === 'auto' || s.overflowY === 'scroll') && el.scrollHeight > el.clientHeight;
      };

      cachedScroller = scrollable(main)
        ? main
        : Array.from(main.querySelectorAll('*')).find(scrollable) || null;

      return cachedScroller;
    };

    const scrollToBottom = () => {
      const target = findScroller();
      if (!target) return 0;
      target.scrollTop = target.scrollHeight;
      return target.scrollHeight;
    };

    return Object.freeze({
      parseLocation,
      buildUrl,
      navigate,
      clearScrollCache,
      openBreadcrumbMenu,
      readBreadcrumb,
      scanRows,
      scrollToBottom,
    });
  })();

  class FolderTree {
    #nodes = new Map();
    #children = new Map();

    get size() { return this.#nodes.size; }
    get(id) { return this.#nodes.get(id) ?? null; }

    upsert({ id, name, parentId = null, path = null, url = null, status = null, source = null }) {
      const resolvedUrl = url || DriveDOM.buildUrl(id);
      let node = this.#nodes.get(id);

      if (!node) {
        node = {
          id,
          name: name || id,
          url: resolvedUrl,
          parentId,
          fallbackPath: path || `/ > ${name || id}`,
          items: new Map(),
          bytesTotal: 0,
          status: status || NodeStatus.PENDING,
          source: source || NodeSource.BREADCRUMB,
        };
        this.#nodes.set(id, node);
      } else {
        if (name && (node.name === node.id || !node.name)) node.name = name;
        if (parentId && parentId !== id && !node.parentId) node.parentId = parentId;
        if (path) node.fallbackPath = path;
        node.url = resolvedUrl;
        if (status) node.status = status;
        if (source && (SOURCE_RANK[source] ?? 0) > (SOURCE_RANK[node.source] ?? 0)) {
          node.source = source;
        }
      }

      if (parentId && parentId !== id) {
        let edges = this.#children.get(parentId);
        if (!edges) {
          edges = new Set();
          this.#children.set(parentId, edges);
        }
        edges.add(id);
      }
      return node;
    }

    ingestBreadcrumb(segments, activeId) {
      if (!Array.isArray(segments) || segments.length === 0) return;
      let prevId = null;
      const names = [];

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const isLast = i === segments.length - 1;
        const id = seg.id || (isLast ? activeId : '');
        if (seg.name) names.push(seg.name);
        if (!id) continue;

        this.upsert({
          id,
          name: seg.name,
          parentId: prevId && prevId !== id ? prevId : null,
          path: `/ > ${names.join(' > ')}`,
          url: DriveDOM.buildUrl(id),
          source: isLast ? NodeSource.VISITED : NodeSource.BREADCRUMB,
        });
        prevId = id;
      }
    }

    recordFile(folderId, fileId, bytes) {
      const node = this.#nodes.get(folderId);
      if (!node || node.items.has(fileId)) return false;
      node.items.set(fileId, bytes);
      node.bytesTotal += bytes;
      return true;
    }

    resolvePath(id) {
      const start = this.#nodes.get(id);
      if (!start) return `/ > ${id}`;
      if (!start.parentId) return start.fallbackPath;

      const chain = [];
      const seen = new Set();
      let cursor = start;

      while (cursor && !seen.has(cursor.id)) {
        seen.add(cursor.id);
        chain.push(cursor.name);
        cursor = cursor.parentId ? this.#nodes.get(cursor.parentId) : null;
      }

      return `/ > ${chain.reverse().join(' > ')}`;
    }

    childrenOf(id) { return Array.from(this.#children.get(id) ?? []); }

    subtreeTotals() {
      const memo = new Map();
      const visiting = new Set();

      const sum = (id) => {
        if (memo.has(id)) return memo.get(id);
        if (visiting.has(id)) return 0;
        const node = this.#nodes.get(id);
        if (!node) return 0;

        visiting.add(id);
        let total = node.bytesTotal;
        const kids = this.#children.get(id);
        if (kids) {
          for (const childId of kids) total += sum(childId);
        }
        visiting.delete(id);
        memo.set(id, total);
        return total;
      };

      for (const id of this.#nodes.keys()) sum(id);
      return memo;
    }

    values() { return Array.from(this.#nodes.values()); }
    clear() { this.#nodes.clear(); this.#children.clear(); }

    serialize(includeItems = true) {
      return this.values().map((n) => ({
        id: n.id,
        name: n.name,
        parentId: n.parentId,
        fallbackPath: n.fallbackPath,
        url: n.url,
        status: n.status,
        source: n.source,
        items: includeItems ? Array.from(n.items.entries()) : [],
        bytesTotal: n.bytesTotal,
      }));
    }

    load(data) {
      this.clear();
      if (!Array.isArray(data)) return;
      for (const raw of data) {
        const node = {
          id: raw.id,
          name: raw.name,
          parentId: raw.parentId || null,
          fallbackPath: raw.fallbackPath || `/ > ${raw.name || raw.id}`,
          url: raw.url || DriveDOM.buildUrl(raw.id),
          status: raw.status || NodeStatus.PENDING,
          source: raw.source || NodeSource.BREADCRUMB,
          items: new Map(Array.isArray(raw.items) ? raw.items : []),
          bytesTotal: Number(raw.bytesTotal) || 0,
        };
        this.#nodes.set(node.id, node);
        if (node.parentId && node.parentId !== node.id) {
          let edges = this.#children.get(node.parentId);
          if (!edges) {
            edges = new Set();
            this.#children.set(node.parentId, edges);
          }
          edges.add(node.id);
        }
      }
    }
  }

  const Storage = Object.freeze({
    save(snapshot) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
        return true;
      } catch (err) {
        try {
          const compact = {
            ...snapshot,
            compacted: true,
            graph: snapshot.graph.map((n) => ({ ...n, items: [] })),
            globalItems: [],
          };
          localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
          console.warn('Storage limit reached; saved summary only.', err);
          return true;
        } catch (nestedErr) {
          console.warn('Could not save progress:', nestedErr);
          return false;
        }
      }
    },

    load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const data = JSON.parse(raw);
        return data && data.version === SCHEMA_VERSION ? data : null;
      } catch (err) {
        console.warn('Could not restore saved progress:', err);
        return null;
      }
    },

    clear() {
      localStorage.removeItem(STORAGE_KEY);
    },
  });

  class DriveCrawler {
    #tree = new FolderTree();
    #queue = new FolderQueue();
    #visitedIds = new Set();
    #globalItems = new Map();
    #globalBytes = 0;

    #phase = Phase.IDLE;
    #strategy = Strategy.BFS;
    #timer = null;
    #saveTimer = null;
    #autoScroll = true;
    #autoCrawl = true;
    #clearConsole = true;
    #minDelaySec = DEFAULTS.MIN_DELAY_SEC;
    #maxDelaySec = DEFAULTS.MAX_DELAY_SEC;
    #idleLimit = DEFAULTS.IDLE_LIMIT_TICKS;
    #tickMs = DEFAULTS.TICK_INTERVAL_MS;

    #lastFolderId = '';
    #lastScrollHeight = 0;
    #lastFileCount = 0;
    #lastFolderBytes = 0;
    #idleTicks = 0;
    #nextFolderId = null;
    #transitionAt = 0;
    #lastDigest = '';
    #waitUntil = 0;
    #dirty = false;
    #bound = false;

    #onUnload = () => this.#save();
    #onVisibility = () => {
      if (document.visibilityState === 'hidden') this.#save();
    };
    #onPopState = () => {
      DriveDOM.clearScrollCache();
      if (this.#timer) this.tick(true);
    };

    #attach() {
      if (this.#bound) return;
      window.addEventListener('beforeunload', this.#onUnload);
      window.addEventListener('pagehide', this.#onUnload);
      window.addEventListener('popstate', this.#onPopState);
      document.addEventListener('visibilitychange', this.#onVisibility);
      this.#bound = true;
    }

    #detach() {
      if (!this.#bound) return;
      window.removeEventListener('beforeunload', this.#onUnload);
      window.removeEventListener('pagehide', this.#onUnload);
      window.removeEventListener('popstate', this.#onPopState);
      document.removeEventListener('visibilitychange', this.#onVisibility);
      this.#bound = false;
    }

    #pickDelaySec() {
      const min = Math.max(0, Math.min(this.#minDelaySec, this.#maxDelaySec));
      const max = Math.max(min, this.#maxDelaySec);
      return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    #ensureBreadcrumbOpen() {
      const menu = document.querySelector('[data-target="collapsedFolderDropdown"]');
      const open = menu && menu.style.display !== 'none' && menu.offsetParent !== null && menu.querySelector('[role="menuitem"]');
      if (!open) DriveDOM.openBreadcrumbMenu();
    }

    #enqueue(id, name, parentId, path) {
      const url = DriveDOM.buildUrl(id);
      this.#tree.upsert({ id, name, parentId, path, url, source: NodeSource.SCAN });
      if (id === parentId || this.#visitedIds.has(id) || this.#nextFolderId === id) return false;
      return this.#queue.enqueue(id);
    }

    #dequeue() {
      while (this.#queue.size > 0) {
        const id = this.#queue.dequeue(this.#strategy);
        if (!this.#visitedIds.has(id)) return id;
      }
      return null;
    }

    #scheduleNext(id, prefix) {
      const delay = this.#pickDelaySec();
      this.#nextFolderId = id;
      this.#transitionAt = Date.now() + delay * 1000;
      this.#phase = Phase.COOLDOWN;
      const target = this.#tree.get(id);
      return `${prefix} Next: "${target?.name || id}" in ${delay}s (${this.#queue.size} left)`;
    }

    #save() {
      if (!this.#dirty) return false;
      const ok = Storage.save({
        version: SCHEMA_VERSION,
        appVersion: APP_VERSION,
        strategy: this.#strategy,
        graph: this.#tree.serialize(true),
        queue: this.#queue.toArray(),
        visited: Array.from(this.#visitedIds),
        globalItems: Array.from(this.#globalItems.entries()),
        globalBytes: this.#globalBytes,
        savedAt: Date.now(),
      });
      if (ok) this.#dirty = false;
      return ok;
    }

    #load() {
      const data = Storage.load();
      if (!data) return false;
      this.#tree.load(data.graph || []);
      this.#queue.load(data.queue || []);
      this.#visitedIds = new Set(data.visited || []);
      this.#globalItems = new Map(data.globalItems || []);
      this.#globalBytes = Number(data.globalBytes) || 0;
      if (data.strategy === Strategy.DFS || data.strategy === Strategy.BFS) {
        this.#strategy = data.strategy;
      }
      this.#dirty = false;
      console.log(
        `%cRestored ${this.#tree.size} folders (${new Date(data.savedAt).toLocaleString()})`,
        'color:#0F9D58;',
      );
      return true;
    }

    #rows(includeAncestors = false) {
      const positions = this.#queue.positionMap(this.#strategy);
      const totals = this.#tree.subtreeTotals();

      return this.#tree
        .values()
        .filter((node) => includeAncestors || node.source !== NodeSource.BREADCRUMB || node.items.size > 0)
        .map((node) => ({
          node,
          path: this.#tree.resolvePath(node.id),
          subtreeBytes: totals.get(node.id) ?? node.bytesTotal,
          pos: positions.get(node.id) ?? null,
        }))
        .sort((a, b) => a.path.localeCompare(b.path));
    }

    #render(activeNode, notice, remainingSec) {
      const entries = this.#rows(false);
      let done = 0;

      const table = entries.map(({ node, path, subtreeBytes, pos }) => {
        let status = 'Pending';
        if (node.status === NodeStatus.DONE) {
          status = 'Done';
          done++;
        } else if (node.id === this.#nextFolderId) {
          status = 'Next';
        } else if (node.status === NodeStatus.SCANNING) {
          status = 'Scanning';
        } else if (pos !== null) {
          status = `Queue #${pos}`;
        }
        return {
          Path: path,
          Status: status,
          Items: node.items.size,
          Size: SizeCodec.humanize(node.bytesTotal),
          Subtree: SizeCodec.humanize(subtreeBytes),
          URL: node.url,
        };
      });

      table.push({
        Path: 'TOTAL (UNIQUE)',
        Status: `${done}/${entries.length} done | Q:${this.#queue.size}`,
        Items: this.#globalItems.size,
        Size: SizeCodec.humanize(this.#globalBytes),
        Subtree: SizeCodec.formatRaw(this.#globalBytes),
        URL: `${entries.length} folders`,
      });

      const activePath = this.#tree.resolvePath(activeNode.id);
      const color = this.#phase === Phase.HALTED ? '#0F9D58' : '#4285F4';

      if (this.#clearConsole) console.clear();
      console.log(
        `%c[${this.#phase} | ${this.#strategy}] ${activePath}`,
        `color:${color}; font-weight:bold; font-size:13px;`,
      );
      console.log(
        `%cScroll:${this.#autoScroll ? 'ON' : 'OFF'} | Auto-next:${this.#autoCrawl ? 'ON' : 'OFF'} | Delay:${this.#minDelaySec}-${this.#maxDelaySec}s | Idle:${this.#idleLimit}s${remainingSec > 0 ? ` | ETA:${remainingSec}` : ''}`,
        'color:#666; font-size:11px;',
      );
      console.log(`%c${activeNode.url}`, 'color:#888; font-size:11px;');
      console.table(table);
      console.log(
        `%cTotal unique: ${SizeCodec.humanize(this.#globalBytes)} | ${this.#globalBytes.toLocaleString('en-US')} B | ${this.#globalItems.size} items | ${done}/${entries.length} folders`,
        'color:#0F9D58; font-weight:bold;',
      );
      if (notice) console.log(`%c${notice}`, 'color:#F4B400;');
    }

    tick(force = false) {
      const { id: folderId, url: cleanUrl } = DriveDOM.parseLocation();
      const { current: titleName, path: domPath, segments } = DriveDOM.readBreadcrumb();

      this.#tree.ingestBreadcrumb(segments, folderId);
      const node = this.#tree.upsert({
        id: folderId,
        name: titleName,
        path: domPath,
        url: cleanUrl,
        source: NodeSource.VISITED,
      });

      let notice = '';

      if (Date.now() < this.#waitUntil) {
        if (force) this.#render(node, 'Waiting for folder to finish loading...', 0);
        return;
      }

      if (folderId !== this.#lastFolderId) {
        this.#lastFolderId = folderId;
        this.#idleTicks = 0;
        this.#lastScrollHeight = 0;
        this.#lastFileCount = 0;
        this.#lastFolderBytes = 0;
        this.#nextFolderId = null;
        this.#transitionAt = 0;
        this.#queue.remove(folderId);
        DriveDOM.clearScrollCache();

        this.#ensureBreadcrumbOpen();
        this.#waitUntil = Date.now() + DEFAULTS.BREADCRUMB_WAIT_MS;

        if (this.#visitedIds.has(folderId)) {
          this.#autoScroll = false;
          this.#phase = Phase.IDLE;
          node.status = NodeStatus.DONE;
          notice = 'Already scanned earlier. Skipped.';
        } else {
          this.#autoScroll = true;
          this.#phase = Phase.SCANNING;
          node.status = NodeStatus.SCANNING;
          notice = `Scanning: ${titleName}`;
        }
      }

      const { folders, files } = DriveDOM.scanRows();
      let addedFolders = 0;

      for (const folder of folders) {
        if (this.#enqueue(folder.id, folder.name, folderId, `${domPath} > ${folder.name}`)) {
          addedFolders++;
          this.#dirty = true;
        }
      }

      for (const file of files) {
        if (this.#tree.recordFile(folderId, file.id, file.bytes)) this.#dirty = true;
        if (!this.#globalItems.has(file.id)) {
          this.#globalItems.set(file.id, file.bytes);
          this.#globalBytes += file.bytes;
          this.#dirty = true;
        }
      }

      if (addedFolders > 0) {
        notice = `Added ${addedFolders} subfolder(s) to queue (${this.#queue.size} queued).`;
      }

      let remainingSec = 0;

      if (this.#phase === Phase.COOLDOWN && this.#autoCrawl && this.#nextFolderId) {
        remainingSec = Math.ceil((this.#transitionAt - Date.now()) / 1000);
        if (remainingSec <= 0) {
          const targetId = this.#nextFolderId;
          this.#nextFolderId = null;
          this.#transitionAt = 0;
          this.#waitUntil = Date.now() + DEFAULTS.POST_NAVIGATE_MS;
          const target = this.#tree.get(targetId);
          this.#render(node, `Opening: ${target?.name || targetId}`, 0);
          DriveDOM.navigate(targetId);
          return;
        }
        const target = this.#tree.get(this.#nextFolderId);
        notice = `Opening "${target?.name || this.#nextFolderId}" in ${remainingSec}s`;
      } else if (this.#autoScroll) {
        this.#phase = Phase.SCANNING;
        const height = DriveDOM.scrollToBottom();
        const changed =
          node.items.size !== this.#lastFileCount ||
          node.bytesTotal !== this.#lastFolderBytes ||
          height !== this.#lastScrollHeight ||
          addedFolders > 0;

        if (changed) {
          this.#idleTicks = 0;
          this.#lastFileCount = node.items.size;
          this.#lastFolderBytes = node.bytesTotal;
          this.#lastScrollHeight = height;
        } else if (++this.#idleTicks >= this.#idleLimit) {
          this.#autoScroll = false;
          this.#visitedIds.add(folderId);
          node.status = NodeStatus.DONE;
          this.#dirty = true;

          if (this.#autoCrawl) {
            const nextId = this.#dequeue();
            if (nextId) {
              notice = this.#scheduleNext(nextId, 'Done here.');
            } else {
              this.#phase = Phase.HALTED;
              notice = 'All folders scanned. Stopped.';
              this.stop(true);
            }
          } else {
            this.#phase = Phase.IDLE;
            notice = `Scroll finished (no changes for ${this.#idleLimit}s).`;
          }
        }
      } else if (node.status === NodeStatus.DONE && this.#autoCrawl && !this.#nextFolderId) {
        const nextId = this.#dequeue();
        if (nextId) {
          notice = this.#scheduleNext(nextId, 'Done here.');
        } else {
          this.#phase = Phase.HALTED;
          notice = 'Queue is empty. Stopped.';
          this.stop(true);
        }
      }

      const digest = hashText(
        `${folderId}|${this.#phase}|${this.#strategy}|${node.status}|${node.items.size}|${node.bytesTotal}|${this.#globalItems.size}|${this.#globalBytes}|${this.#visitedIds.size}|${this.#queue.size}|${this.#nextFolderId}|${remainingSec}|${notice}`,
      );
      if (!force && this.#phase !== Phase.HALTED && digest === this.#lastDigest) return;
      this.#lastDigest = digest;

      this.#render(node, notice, remainingSec);
    }

    start() {
      this.stop(true);
      this.#attach();
      this.#load();
      this.#ensureBreadcrumbOpen();
      this.tick(true);
      this.#timer = setInterval(() => this.tick(), this.#tickMs);
      this.#saveTimer = setInterval(() => this.#save(), SAVE_INTERVAL_MS);
      return this;
    }

    stop(silent = false) {
      if (this.#timer) { clearInterval(this.#timer); this.#timer = null; }
      if (this.#saveTimer) { clearInterval(this.#saveTimer); this.#saveTimer = null; }
      this.#save();
      if (!silent) {
        this.#phase = Phase.HALTED;
        console.log('%cStopped.', 'color:#666;');
      }
      return this;
    }

    dispose() {
      this.stop(true);
      this.#detach();
    }

    setStrategy(strategy) {
      const value = String(strategy || '').toUpperCase();
      if (value !== Strategy.BFS && value !== Strategy.DFS) {
        console.warn('Use "BFS" or "DFS".');
        return this;
      }
      this.#strategy = value;
      this.#dirty = true;
      this.tick(true);
      return this;
    }

    setScroll(enabled) {
      const { id } = DriveDOM.parseLocation();
      this.#autoScroll = Boolean(enabled);
      this.#idleTicks = 0;
      if (this.#autoScroll) {
        this.#nextFolderId = null;
        this.#transitionAt = 0;
        this.#visitedIds.delete(id);
        this.#phase = Phase.SCANNING;
        const node = this.#tree.get(id);
        if (node) {
          node.status = NodeStatus.SCANNING;
          node.source = NodeSource.VISITED;
        }
      }
      this.tick(true);
      return this;
    }

    toggleScroll() { return this.setScroll(!this.#autoScroll); }

    setCrawl(enabled) {
      this.#autoCrawl = Boolean(enabled);
      if (!this.#autoCrawl) {
        this.#nextFolderId = null;
        this.#transitionAt = 0;
        if (this.#phase === Phase.COOLDOWN) this.#phase = Phase.IDLE;
      }
      this.tick(true);
      return this;
    }

    setDelay(minSec, maxSec = minSec) {
      this.#minDelaySec = Math.max(0, Number(minSec) || 0);
      this.#maxDelaySec = Math.max(this.#minDelaySec, Number(maxSec) || this.#minDelaySec);
      console.log(`%cDelay: ${this.#minDelaySec}-${this.#maxDelaySec}s`, 'color:#666;');
      return this;
    }

    setIdleLimit(seconds) {
      this.#idleLimit = Math.max(1, Number(seconds) || 2);
      console.log(`%cIdle limit: ${this.#idleLimit}s`, 'color:#666;');
      return this;
    }

    skip() {
      if (this.#nextFolderId) {
        this.#transitionAt = Date.now();
        this.tick(true);
      }
      return this;
    }

    setClearConsole(enabled) {
      this.#clearConsole = Boolean(enabled);
      return this;
    }

    /**
     * Force re-scan a folder by URL or ID.
     * Accepts:
     *   - full URL (with or without /u/x)
     *   - folder ID only
     *   - "root" or my-drive URL
     */
    rescan(urlOrId) {
      const id = extractFolderId(urlOrId);
      if (!id) {
        console.warn('Could not extract folder ID from:', urlOrId);
        return this;
      }

      // Remove from visited so it will be scanned again
      this.#visitedIds.delete(id);
      this.#queue.remove(id);

      const node = this.#tree.get(id);
      if (node) {
        node.status = NodeStatus.PENDING;
        node.items.clear();
        node.bytesTotal = 0;
      } else {
        this.#tree.upsert({
          id,
          name: id,
          url: DriveDOM.buildUrl(id),
          status: NodeStatus.PENDING,
          source: NodeSource.SCAN,
        });
      }

      this.#queue.enqueue(id);
      this.#dirty = true;
      this.#nextFolderId = null;
      this.#transitionAt = 0;

      console.log(`%cQueued for rescan: ${id}`, 'color:#F4B400;');

      // If currently idle, navigate immediately
      if (this.#phase === Phase.IDLE || this.#phase === Phase.HALTED) {
        this.#phase = Phase.COOLDOWN;
        this.#nextFolderId = id;
        this.#transitionAt = Date.now();
        this.tick(true);
      }

      return this;
    }

    showQueue() {
      const ordered = this.#strategy === Strategy.DFS
        ? this.#queue.toArray().reverse()
        : this.#queue.toArray();
      const rows = ordered.map((id, i) => {
        const node = this.#tree.get(id);
        return {
          '#': i + 1,
          id,
          name: node?.name || '-',
          path: this.#tree.resolvePath(id),
          url: DriveDOM.buildUrl(id),
        };
      });
      console.table(rows);
      return rows;
    }

    showTree() {
      const totals = this.#tree.subtreeTotals();
      const out = {};
      for (const node of this.#tree.values()) {
        out[node.id] = {
          name: node.name,
          source: node.source,
          status: node.status,
          bytes: node.bytesTotal,
          subtreeBytes: totals.get(node.id) ?? node.bytesTotal,
          children: this.#tree.childrenOf(node.id),
        };
      }
      console.dir(out);
      return out;
    }

    reset() {
      this.stop(true);
      this.#tree.clear();
      this.#queue.clear();
      this.#visitedIds.clear();
      this.#globalItems.clear();
      this.#globalBytes = 0;
      this.#lastFolderId = '';
      this.#lastDigest = '';
      this.#idleTicks = 0;
      this.#nextFolderId = null;
      this.#transitionAt = 0;
      this.#lastScrollHeight = 0;
      this.#lastFileCount = 0;
      this.#lastFolderBytes = 0;
      this.#autoScroll = true;
      this.#autoCrawl = true;
      this.#phase = Phase.IDLE;
      this.#dirty = false;
      Storage.clear();
      if (this.#clearConsole) console.clear();
      console.log('%cCleared saved progress.', 'color:#666;');
      return this;
    }

    save() {
      this.#dirty = true;
      if (this.#save()) console.log('%cProgress saved.', 'color:#0F9D58;');
      return this;
    }

    #buildExport({ includeAncestors = false } = {}) {
      const entries = this.#rows(includeAncestors);
      const folders = entries.map(({ node, path, subtreeBytes }) => ({
        id: node.id,
        name: node.name,
        parentId: node.parentId,
        children: this.#tree.childrenOf(node.id),
        path,
        url: node.url,
        source: node.source,
        status: node.status,
        uniqueItems: node.items.size,
        directSize: SizeCodec.humanize(node.bytesTotal),
        subtreeSize: SizeCodec.humanize(subtreeBytes),
        rawBytes: node.bytesTotal,
        subtreeBytes,
      }));

      return {
        appVersion: APP_VERSION,
        version: SCHEMA_VERSION,
        strategy: this.#strategy,
        folders,
        pendingQueue: this.#queue.toArray(),
        summary: {
          totalFolders: folders.length,
          completedFolders: folders.filter((f) => f.status === NodeStatus.DONE).length,
          totalUniqueItems: this.#globalItems.size,
          totalSize: SizeCodec.humanize(this.#globalBytes),
          rawBytes: this.#globalBytes,
        },
      };
    }

    exportJSON(options = {}) {
      const payload = this.#buildExport(options);
      console.log(JSON.stringify(payload, null, 2));
      return payload;
    }

    downloadJSON(filename = 'drive-folders.json', options = {}) {
      const payload = this.#buildExport(options);
      downloadFile(JSON.stringify(payload, null, 2), 'application/json;charset=utf-8;', filename);
      console.log(`%cSaved ${filename} (${payload.folders.length} folders)`, 'color:#0F9D58;');
      return payload;
    }

    exportCSV(filename = 'drive-folders.csv', options = {}) {
      const payload = this.#buildExport(options);
      if (payload.folders.length === 0) {
        console.warn('No data to export.');
        return '';
      }

      const headers = [
        'path', 'name', 'id', 'parentId', 'source', 'status',
        'uniqueItems', 'rawBytes', 'directSize',
        'subtreeBytes', 'subtreeSize', 'url',
      ];

      const csv = [
        headers.join(','),
        ...payload.folders.map((row) => headers.map((h) => escapeCsv(row[h])).join(',')),
      ].join('\n');

      downloadFile(csv, 'text/csv;charset=utf-8;', filename);
      console.log(`%cSaved ${filename} (${payload.folders.length} folders)`, 'color:#0F9D58;');
      return csv;
    }
  }

  if (window.crawler?.dispose) window.crawler.dispose();

  const crawler = new DriveCrawler().start();
  window.crawler = crawler;

  window.exportJSON = (options) => crawler.exportJSON(options);
  window.downloadJSON = (filename, options) => crawler.downloadJSON(filename, options);
  window.exportCSV = (filename, options) => crawler.exportCSV(filename, options);
  window.stopCrawler = () => crawler.stop();
  window.resetCrawler = () => crawler.reset();
  window.saveCrawler = () => crawler.save();
  window.rescan = (urlOrId) => crawler.rescan(urlOrId);
})();