import {
  DriveScope,
  FileCategory,
  type FileRecord,
  type FileSortKey,
  type FolderSortKey,
  type SortDir,
  type UiFolderRow,
} from './types';

export const hashText = (input: string): string => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
};

export const escapeCsv = (value: unknown): string => {
  const str = String(value ?? '');
  return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
};

export const downloadFile = (content: string, mime: string, filename: string): void => {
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

export const extractFolderId = (input: string): string | null => {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();

  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed) && !trimmed.includes('/')) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const match = url.pathname.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    if (match?.[1]) return match[1];
    if (url.pathname.includes('/shared-with-me')) return 'shared-with-me';
    if (url.pathname.includes('/shared-drives')) return 'shared-drives';
    if (url.pathname.includes('/my-drive')) return 'root';
  } catch {
    // not a URL
  }

  const fallback = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (fallback?.[1]) return fallback[1];

  if (trimmed.toLowerCase() === 'root') return 'root';

  return null;
};

export const extractAccountKey = (url: string | null | undefined): string => {
  if (!url) return 'u0';
  const match = url.match(/\/drive\/u\/(\d+)/i);
  return match?.[1] ? `u${match[1]}` : 'u0';
};

export const formatAccountLabel = (accountKey: string): string => {
  const match = accountKey.match(/^u(\d+)$/);
  return match?.[1] ? `u/${match[1]}` : accountKey;
};

export const buildDriveFolderUrl = (
  id: string,
  accountKey = 'u0',
): string => {
  const match = accountKey.match(/^u(\d+)$/);
  const base = match?.[1]
    ? `https://drive.google.com/drive/u/${match[1]}`
    : 'https://drive.google.com/drive';
  if (id === 'root') return `${base}/my-drive`;
  if (id === 'shared-with-me') return `${base}/shared-with-me`;
  if (id === 'shared-drives') return `${base}/shared-drives`;
  return `${base}/folders/${id}`;
};

const SHARED_WITH_ME_RE =
  /^(shared with me|dibagikan kepada saya|partag[eé]s avec moi|compartidos? conmigo|para m[ií]|f[üu]r mich freigegeben|condivisi con me|compartilhados comigo|доступные мне|共有アイテム|与我共享|與我共用|공유 문서함|تمت مشاركتها معي)$/i;

const SHARED_DRIVES_RE =
  /^(shared drives|drive bersama|drives partag[eé]s|unidades compartidas|geteilte ablagen|drive condivisi|drives compartilhados|общие диски|共有ドライブ|共享云端硬盘|共用雲端硬碟|공유 드라이브)$/i;

const MY_DRIVE_RE =
  /^(my drive|drive saya|mon drive|mi unidad|meine ablage|il mio drive|meu drive|мой диск|マイドライブ|我的云端硬盘|我的雲端硬碟|내 드라이브|ملفاتي)$/i;

export const inferScopeFromRootName = (
  name: string | null | undefined,
): DriveScope | null => {
  const trimmed = name?.trim();
  if (!trimmed) return null;
  if (SHARED_WITH_ME_RE.test(trimmed)) return DriveScope.SHARED_WITH_ME;
  if (SHARED_DRIVES_RE.test(trimmed)) return DriveScope.SHARED_DRIVES;
  if (MY_DRIVE_RE.test(trimmed)) return DriveScope.MY_DRIVE;
  return null;
};

export const inferScopeFromPath = (
  path: string | null | undefined,
): DriveScope => {
  if (!path) return DriveScope.OTHER;
  const firstSegment = path
    .replace(/^\/\s*>\s*/, '')
    .split('>')
    .map((p) => p.trim())
    .find(Boolean);
  return inferScopeFromRootName(firstSegment) ?? DriveScope.OTHER;
};

export const formatScopeLabel = (scope: DriveScope): string => {
  if (scope === DriveScope.MY_DRIVE) return 'My Drive';
  if (scope === DriveScope.SHARED_WITH_ME) return 'Shared';
  if (scope === DriveScope.SHARED_DRIVES) return 'Shared Drives';
  return 'Other';
};

const DIGIT_RANGES: ReadonlyArray<[number, number]> = [
  [0xff10, 0xff19],
  [0x0660, 0x0669],
  [0x06f0, 0x06f9],
  [0x0966, 0x096f],
];

const UNIT_TABLE = [
  {
    mult: 1024 ** 5,
    patterns: [
      'petabytes?',
      'peta\\s*bytes?',
      'pib',
      'pb',
      'po',
      'пб',
      'пбайт',
      'بيتابايت',
      'پتابایت',
      'پېټابایټ',
      'петабайт(?:ов|а)?',
      'ペタバイト',
      '拍字节',
      '페타바이트',
    ],
  },
  {
    mult: 1024 ** 4,
    patterns: [
      'terabytes?',
      'tera\\s*bytes?',
      'tib',
      'tb',
      'to',
      'тб',
      'тбайт',
      'تيرابايت',
      'ترابایت',
      'تېرابایټ',
      'терабайт(?:ов|а)?',
      'テラバイト',
      '太字节',
      '테라바이트',
      'ت\\.ب',
    ],
  },
  {
    mult: 1024 ** 3,
    patterns: [
      'gigabytes?',
      'giga\\s*bytes?',
      'gib',
      'gb',
      'go',
      'гб',
      'гбайт',
      'جيجابايت',
      'غيغابايت',
      'گیگابایت',
      'гигабайт(?:ов|а)?',
      'ギガバイト',
      '吉字节',
      '기가바이트',
      'ج\\.ب',
      'غ\\.ب',
    ],
  },
  {
    mult: 1024 ** 2,
    patterns: [
      'megabytes?',
      'mega\\s*bytes?',
      'mib',
      'mb',
      'mo',
      'мб',
      'мбайт',
      'ميجابايت',
      'ميغابايت',
      'مگابایت',
      'мегабайт(?:ов|а)?',
      'メガバイト',
      '兆字节',
      '메가바이트',
      'م\\.ب',
    ],
  },
  {
    mult: 1024,
    patterns: [
      'kilobytes?',
      'kilo\\s*bytes?',
      'kib',
      'kb',
      'ko',
      'кб',
      'кбайт',
      'كيلوبايت',
      'کیلوبایت',
      'килобайт(?:ов|а)?',
      'キロバイト',
      '千字节',
      '킬로바이트',
      'ك\\.ب',
    ],
  },
  {
    mult: 1,
    patterns: [
      'bytes?',
      'octets?',
      'bayt',
      'baits?',
      'bajt(?:ů|y|ów)?',
      'байт(?:ов|а)?',
      'بايت',
      'بایت',
      'バイト',
      '字节',
      '바이트',
      'בייט',
      'б',
      'ب',
      'o',
      'b',
    ],
  },
  {
    mult: 1 / 8,
    patterns: ['bits?', 'бит(?:а|ов)?', 'بت', 'ビット', '比特', '비트'],
  },
] as const;

const COMPILED_UNITS = UNIT_TABLE.map((u) => ({
  mult: u.mult,
  re: new RegExp(`^(?:${u.patterns.join('|')})$`, 'i'),
}));

const SIZE_RE = new RegExp(
  `(\\d+(?:[\\s.,]\\d+)*)\\s*(${UNIT_TABLE.flatMap((u) => u.patterns).join('|')})(?=$|[\\s.,;:!?()\\[\\]/])`,
  'i',
);

const OUTPUT_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'] as const;
const NUMBER_FMT = new Intl.NumberFormat('en-US');

const normalizeSizeText = (raw: string): string => {
  let out = '';
  const str = String(raw);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    let mapped: string | null = null;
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

export const SizeCodec = {
  parse(raw: string | null | undefined): number {
    if (!raw) return 0;
    const match = normalizeSizeText(raw).match(SIZE_RE);
    if (!match?.[1] || !match[2]) return 0;

    let num = match[1].replace(/\s+/g, '');
    const lastComma = num.lastIndexOf(',');
    const lastDot = num.lastIndexOf('.');

    if (lastComma !== -1 && lastDot !== -1) {
      num =
        lastComma > lastDot
          ? num.replace(/\./g, '').replace(',', '.')
          : num.replace(/,/g, '');
    } else if (lastComma !== -1) {
      const parts = num.split(',');
      num =
        parts.length === 2 && (parts[1]?.length ?? 0) <= 2
          ? num.replace(',', '.')
          : num.replace(/,/g, '');
    } else if (lastDot !== -1) {
      const parts = num.split('.');
      if (!(parts.length === 2 && (parts[1]?.length ?? 0) <= 2)) {
        num = num.replace(/\./g, '');
      }
    }

    const value = Number.parseFloat(num);
    if (!Number.isFinite(value) || value < 0) return 0;
    const unitStr = match[2];
    const unit = COMPILED_UNITS.find((u) => u.re.test(unitStr));
    return unit ? Math.round(value * unit.mult) : 0;
  },

  humanize(bytes: number): string {
    if (!bytes || bytes <= 0) return '0 B';
    const idx = Math.min(
      Math.floor(Math.log(bytes) / Math.log(1024)),
      OUTPUT_UNITS.length - 1,
    );
    return `${(bytes / 1024 ** idx).toFixed(2)} ${OUTPUT_UNITS[idx]}`;
  },

  formatRaw(bytes: number): string {
    return `${NUMBER_FMT.format(Math.round(bytes))} B`;
  },
};

const EXT_CATEGORY_GROUPS: ReadonlyArray<[FileCategory, ReadonlySet<string>]> = [
  [
    FileCategory.VIDEO,
    new Set([
      'mp4', 'mkv', 'mov', 'avi', 'webm', 'flv', 'wmv', 'm4v', 'mpg', 'mpeg', '3gp', 'ts',
    ]),
  ],
  [
    FileCategory.IMAGE,
    new Set([
      'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'heic', 'heif', 'avif', 'tif', 'tiff', 'raw', 'cr2', 'nef', 'arw', 'psd', 'ai', 'ico',
    ]),
  ],
  [
    FileCategory.AUDIO,
    new Set([
      'mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'opus', 'wma', 'aiff', 'alac',
    ]),
  ],
  [
    FileCategory.ARCHIVE,
    new Set([
      'zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'iso', 'dmg', 'apk', 'exe', 'msi',
    ]),
  ],
  [
    FileCategory.DOCUMENT,
    new Set([
      'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'txt', 'rtf', 'csv', 'tsv', 'md', 'epub',
    ]),
  ],
  [
    FileCategory.CODE,
    new Set([
      'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'svelte', 'vue', 'html', 'css', 'scss', 'json', 'yaml', 'yml', 'xml', 'sql', 'py', 'go', 'rs', 'java', 'kt', 'c', 'cpp', 'h', 'sh', 'ps1',
    ]),
  ],
];

export const extractFileExtension = (name: string): string => {
  const trimmed = name.trim();
  const dot = trimmed.lastIndexOf('.');
  if (dot <= 0 || dot >= trimmed.length - 1) return '';
  const ext = trimmed.slice(dot + 1).toLowerCase();
  return /^[a-z0-9]{1,10}$/.test(ext) ? ext : '';
};

export const classifyFileCategory = (ext: string): FileCategory => {
  const normalized = ext.toLowerCase();
  if (!normalized) return FileCategory.OTHER;
  for (const [category, exts] of EXT_CATEGORY_GROUPS) {
    if (exts.has(normalized)) return category;
  }
  return FileCategory.OTHER;
};

const TITLE_CATEGORY_RULES: ReadonlyArray<{
  category: FileCategory;
  extHint?: string;
  re: RegExp;
}> = [
  {
    category: FileCategory.DOCUMENT,
    extHint: 'pdf',
    re: /\bpdf\b/i,
  },
  {
    category: FileCategory.ARCHIVE,
    re: /(archive|arsip|terkompresi|compressed|zip|rar|7z|compress[ée]|komprimiert|comprimid|архив|圧縮|アーカイブ|压缩|壓縮|압축)/i,
  },
  {
    category: FileCategory.IMAGE,
    re: /(image|gambar|photo|foto|picture|bild|imagen|im[aá]gen|immagine|imagem|изображ|画像|图片|圖片|이미지|صورة)/i,
  },
  {
    category: FileCategory.VIDEO,
    re: /(video|vid[eé]o|movie|film|ви[дд]ео|動画|ビデオ|视频|影片|비디오|동영상|فيديو)/i,
  },
  {
    category: FileCategory.AUDIO,
    re: /(audio|musik|music|sound|suara|son|ton|аудио|音声|オーディオ|音频|音訊|오디오|صوت)/i,
  },
  {
    category: FileCategory.DOCUMENT,
    re: /(google\s*(docs?|dokumen|sheets?|spreadsheet|slides?|presentasi|forms?|formulir|drawings?|gambar)|document|dokumen|spreadsheet|presentation|text|teks|word|excel|powerpoint|документ|таблиц|презентац|ドキュメント|スプレッドシート|スライド|文档|表格|演示文稿|문서|스프레드시트|프레젠테이션)/i,
  },
  {
    category: FileCategory.CODE,
    re: /(script|code|kode|json|xml|html|javascript|typescript|python|markdown)/i,
  },
];

export const classifyFileTitle = (
  title: string | null | undefined,
): { category: FileCategory; extHint?: string } | null => {
  const trimmed = title?.trim();
  if (!trimmed) return null;
  for (const rule of TITLE_CATEGORY_RULES) {
    if (rule.re.test(trimmed)) {
      return rule.extHint
        ? { category: rule.category, extHint: rule.extHint }
        : { category: rule.category };
    }
  }
  return null;
};

export const formatCategoryLabel = (category: FileCategory): string => {
  if (category === FileCategory.VIDEO) return 'Video';
  if (category === FileCategory.IMAGE) return 'Images';
  if (category === FileCategory.AUDIO) return 'Audio';
  if (category === FileCategory.ARCHIVE) return 'Archives';
  if (category === FileCategory.DOCUMENT) return 'Documents';
  if (category === FileCategory.CODE) return 'Code';
  return 'Other';
};

export const defaultSortDir = (key: string): SortDir =>
  key === 'name' || key === 'status' || key === 'ext' ? 'asc' : 'desc';

export const compareFolderRows = (
  a: UiFolderRow,
  b: UiFolderRow,
  sortBy: FolderSortKey,
  sortDir: SortDir,
  nameField: 'name' | 'path' = 'name',
): number => {
  const dir = sortDir === 'asc' ? 1 : -1;
  if (sortBy === 'subtree') {
    const diff = a.subtreeBytes - b.subtreeBytes;
    return diff !== 0 ? diff * dir : a.name.localeCompare(b.name);
  }
  if (sortBy === 'direct') {
    const diff = a.rawBytes - b.rawBytes;
    return diff !== 0 ? diff * dir : a.name.localeCompare(b.name);
  }
  if (sortBy === 'status') {
    const diff = a.displayStatus.localeCompare(b.displayStatus);
    return diff !== 0 ? diff * dir : a.name.localeCompare(b.name);
  }
  return a[nameField].localeCompare(b[nameField]) * dir;
};

export const compareFileRecords = (
  a: FileRecord,
  b: FileRecord,
  sortBy: FileSortKey,
  sortDir: SortDir,
): number => {
  const dir = sortDir === 'asc' ? 1 : -1;
  if (sortBy === 'size') {
    const diff = a.bytes - b.bytes;
    return diff !== 0 ? diff * dir : a.name.localeCompare(b.name);
  }
  if (sortBy === 'ext') {
    const extDiff = (a.ext || '').localeCompare(b.ext || '');
    return extDiff !== 0 ? extDiff * dir : b.bytes - a.bytes;
  }
  return a.name.localeCompare(b.name) * dir;
};
