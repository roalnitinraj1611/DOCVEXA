export type DocCategory =
  | 'pdf'
  | 'epub'
  | 'word'
  | 'excel'
  | 'ppt'
  | 'image'
  | 'text'
  | 'other';

export type ViewRoute =
  | 'home'
  | 'library'
  | 'tools'
  | 'analytics'
  | 'settings'
  | 'reader';

export type ThemeMode = 'dark' | 'light';

export type ReaderTheme = 'light' | 'dark' | 'sepia';

export type PdfScrollMode = 'vertical' | 'single' | 'dual';

export type SortOption = 'recent' | 'name' | 'date' | 'size';

export type LibraryFilter =
  | 'all'
  | 'favorites'
  | 'recent_opened'
  | 'recent_added'
  | 'private'
  | DocCategory
  | `collection:${string}`;

export type AnnotationTool =
  | 'select'
  | 'pen'
  | 'highlighter'
  | 'underline'
  | 'strikethrough'
  | 'note'
  | 'rect'
  | 'circle'
  | 'eraser';

export interface DocumentRecord {
  id: string;
  title: string;
  fileName: string;
  extension: string;
  mimeType: string;
  category: DocCategory;
  size: number;
  pageCount: number;
  fingerprint: string;
  folderPath?: string;
  author?: string;
  subject?: string;
  keywords?: string;
  coverUrl?: string;
  isFavorite: boolean;
  isPrivate: boolean;
  collectionIds: string[];
  openCount: number;
  currentPage: number;
  currentChapter?: number;
  scrollProgress: number; // 0 to 1
  addedAt: number;
  modifiedAt: number;
  lastOpenedAt?: number;
  deletedAt?: number; // soft delete for restore
  isSample?: boolean;
}

export interface DocumentBlobRecord {
  id: string; // matches DocumentRecord.id
  data: ArrayBuffer;
  mimeType: string;
}

export interface FolderSource {
  id: string;
  name: string;
  fileCount: number;
  lastScannedAt: number;
}

export interface BookmarkRecord {
  id: string;
  documentId: string;
  label: string;
  page: number;
  chapterIndex?: number;
  note?: string;
  createdAt: number;
}

export interface NormalizedPoint {
  x: number; // 0..1 relative to page width
  y: number; // 0..1 relative to page height
}

export interface AnnotationRecord {
  id: string;
  documentId: string;
  page: number;
  type: Exclude<AnnotationTool, 'select' | 'eraser'>;
  color: string;
  strokeWidth: number;
  opacity: number;
  points?: NormalizedPoint[];
  rect?: { x: number; y: number; w: number; h: number };
  text?: string;
  createdAt: number;
}

export interface ReadingSessionRecord {
  id: string;
  documentId: string;
  documentTitle: string;
  category: DocCategory;
  startedAt: number;
  endedAt: number;
  durationSec: number;
  pagesRead: number;
}

export interface CollectionRecord {
  id: string;
  name: string;
  description?: string;
  color: string;
  createdAt: number;
}

export interface AppSettings {
  theme: ThemeMode;
  defaultReaderTheme: ReaderTheme;
  defaultPdfMode: PdfScrollMode;
  defaultSort: SortOption;
  epubFontFamily: 'serif' | 'sans';
  epubFontSize: number; // px
  epubLineHeight: number;
  epubMargin: number; // px
  appLockEnabled: boolean;
  appLockHash?: string;
  appLockSalt?: string;
  readingGoalMinutes: number;
}

export type ToolId =
  | 'merge'
  | 'split'
  | 'compress'
  | 'rotate'
  | 'reorder'
  | 'extract'
  | 'images_to_pdf'
  | 'pdf_to_images'
  | 'watermark'
  | 'page_numbers'
  | 'sign_pdf'
  | 'grayscale'
  | 'nup_layout'
  | 'pdf_to_text'
  | 'metadata'
  | 'vault_encrypt'
  | 'info';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
}
