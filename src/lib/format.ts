import { DocCategory } from '../types/docvexa';

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${h}h` : `${h}h ${rem}m`;
}

export function formatRelativeDate(timestamp?: number): string {
  if (!timestamp) return 'Never';
  const diff = Date.now() - timestamp;
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: new Date(timestamp).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx === -1) return '';
  return fileName.slice(idx + 1).toLowerCase().trim();
}

export function stripExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx === -1 ? fileName : fileName.slice(0, idx);
}

export function detectCategory(fileName: string, mimeType = ''): DocCategory {
  const ext = getExtension(fileName);
  if (ext === 'pdf' || mimeType === 'application/pdf') return 'pdf';
  if (ext === 'epub' || mimeType.includes('epub')) return 'epub';
  if (['doc', 'docx', 'rtf', 'odt'].includes(ext) || mimeType.includes('wordprocessing')) return 'word';
  if (['xls', 'xlsx', 'csv', 'tsv', 'ods'].includes(ext) || mimeType.includes('spreadsheet') || mimeType === 'text/csv') return 'excel';
  if (['ppt', 'pptx', 'odp'].includes(ext) || mimeType.includes('presentation')) return 'ppt';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'].includes(ext) || mimeType.startsWith('image/')) return 'image';
  if (['txt', 'md', 'markdown', 'log', 'json', 'xml'].includes(ext) || mimeType.startsWith('text/')) return 'text';
  return 'other';
}

export const CATEGORY_LABELS: Record<DocCategory, string> = {
  pdf: 'PDF',
  epub: 'EPUB',
  word: 'Word',
  excel: 'Excel',
  ppt: 'PPT',
  image: 'Images',
  text: 'Text',
  other: 'Other',
};

export const SUPPORTED_EXTENSIONS = new Set([
  'pdf',
  'epub',
  'docx',
  'doc',
  'xlsx',
  'xls',
  'csv',
  'tsv',
  'pptx',
  'ppt',
  'txt',
  'md',
  'markdown',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'bmp',
  'svg',
  'json',
]);

export function makeId(prefix = 'id'): string {
  const rand = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

export async function computeFingerprint(fileName: string, size: number, data: ArrayBuffer): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const slice = data.slice(0, Math.min(data.byteLength, 262144));
      const hashBuffer = await crypto.subtle.digest('SHA-256', slice);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const hex = hashArray.slice(0, 10).map((b) => b.toString(16).padStart(2, '0')).join('');
      return `${size}_${hex}`;
    }
  } catch {
    // fallback below
  }
  return `${fileName.toLowerCase()}_${size}`;
}

export async function hashPin(pin: string, saltHex?: string): Promise<{ hash: string; salt: string }> {
  const salt = saltHex ?? Array.from(crypto.getRandomValues(new Uint8Array(12)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const encoded = new TextEncoder().encode(`docvexa:${salt}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const hash = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return { hash, salt };
}

export function triggerDownload(bytes: Uint8Array | Blob | ArrayBuffer, fileName: string, mimeType = 'application/octet-stream'): void {
  const blob =
    bytes instanceof Blob
      ? bytes
      : new Blob([bytes instanceof Uint8Array ? new Uint8Array(bytes) : bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function sanitizeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'document';
}

export function parsePageRanges(input: string, maxPages: number): number[] {
  const result = new Set<number>();
  const parts = input.split(',').map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    if (part.includes('-')) {
      const [aStr, bStr] = part.split('-').map((s) => s.trim());
      const a = parseInt(aStr, 10);
      const b = parseInt(bStr, 10);
      if (Number.isFinite(a) && Number.isFinite(b)) {
        const start = Math.max(1, Math.min(a, b));
        const end = Math.min(maxPages, Math.max(a, b));
        for (let i = start; i <= end; i++) result.add(i);
      }
    } else {
      const n = parseInt(part, 10);
      if (Number.isFinite(n) && n >= 1 && n <= maxPages) result.add(n);
    }
  }
  return Array.from(result).sort((a, b) => a - b);
}

export function computeReadingStreak(sessionTimestamps: number[]): number {
  if (!sessionTimestamps.length) return 0;
  const days = new Set(
    sessionTimestamps.map((ts) => {
      const d = new Date(ts);
      return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    })
  );
  let streak = 0;
  const cursor = new Date();
  // Allow streak to continue if user read yesterday but not yet today
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  if (!days.has(key(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (days.has(key(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
