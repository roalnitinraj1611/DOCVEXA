import JSZip from 'jszip';
import { db } from '../db/storage';
import { DocumentRecord, FolderSource } from '../types/docvexa';
import {
  SUPPORTED_EXTENSIONS,
  computeFingerprint,
  detectCategory,
  getExtension,
  makeId,
  stripExtension,
} from './format';
import { getPdfPageCount } from './pdfjsSetup';

export interface ScanResult {
  added: number;
  skippedDuplicates: number;
  skippedUnsupported: number;
  errors: Array<{ fileName: string; reason: string }>;
  addedDocs: DocumentRecord[];
}

export interface ScanProgress {
  current: number;
  total: number;
  fileName: string;
}

async function detectPageCount(category: string, data: ArrayBuffer): Promise<number> {
  if (category === 'pdf') {
    const count = await getPdfPageCount(data);
    return count || 1;
  }
  if (category === 'epub') {
    try {
      const zip = await JSZip.loadAsync(data.slice(0));
      const opfFile = Object.keys(zip.files).find((f) => f.endsWith('.opf'));
      if (opfFile) {
        const opf = await zip.file(opfFile)!.async('string');
        const matches = opf.match(/<itemref\s/gi);
        if (matches?.length) return matches.length;
      }
    } catch {
      return 1;
    }
  }
  if (category === 'ppt') {
    try {
      const zip = await JSZip.loadAsync(data.slice(0));
      const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/i.test(f));
      return slides.length || 1;
    } catch {
      return 1;
    }
  }
  return 1;
}

export async function importFilesIntoLibrary(
  files: File[],
  options: { folderLabel?: string; isPrivate?: boolean } = {},
  onProgress?: (p: ScanProgress) => void
): Promise<ScanResult> {
  const existingDocs = await db.listDocuments();
  const activeDocs = existingDocs.filter((d) => !d.deletedAt);
  const existingFingerprints = new Set(activeDocs.map((d) => d.fingerprint));
  const existingNameSizes = new Set(
    activeDocs
      .filter((d) => d.size > 0 && !d.fingerprint.includes('_copy_'))
      .map((d) => `${d.fileName.trim().toLowerCase()}__${d.size}`)
  );

  const result: ScanResult = {
    added: 0,
    skippedDuplicates: 0,
    skippedUnsupported: 0,
    errors: [],
    addedDocs: [],
  };

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.({ current: i + 1, total: files.length, fileName: file.name });

    const rawExt = getExtension(file.name);
    const mime = (file.type || '').toLowerCase();
    const isMimeSupported =
      mime === 'application/pdf' ||
      mime === 'application/epub+zip' ||
      mime.startsWith('image/') ||
      mime.startsWith('text/');
    if (file.name.startsWith('.') || (!SUPPORTED_EXTENSIONS.has(rawExt) && !isMimeSupported)) {
      result.skippedUnsupported++;
      continue;
    }

    const nameSizeKey = file.size > 0 ? `${file.name.trim().toLowerCase()}__${file.size}` : '';
    if (nameSizeKey && existingNameSizes.has(nameSizeKey)) {
      result.skippedDuplicates++;
      continue;
    }

    const ext =
      rawExt ||
      (mime === 'application/pdf'
        ? 'pdf'
        : mime === 'application/epub+zip'
          ? 'epub'
          : mime === 'image/png'
            ? 'png'
            : mime === 'image/jpeg' || mime === 'image/jpg'
              ? 'jpg'
              : mime === 'image/webp'
                ? 'webp'
                : mime === 'text/csv'
                  ? 'csv'
                  : mime.startsWith('text/')
                    ? 'txt'
                    : '');

    try {
      const data = await file.arrayBuffer();
      const fingerprint = await computeFingerprint(file.name, file.size, data);
      if (existingFingerprints.has(fingerprint)) {
        result.skippedDuplicates++;
        continue;
      }

      const category = detectCategory(file.name, file.type);
      const pageCount = await detectPageCount(category, data);
      const relativeFolder =
        options.folderLabel ||
        ((file as File & { webkitRelativePath?: string }).webkitRelativePath
          ? (file as File & { webkitRelativePath?: string }).webkitRelativePath!.split('/')[0]
          : undefined);

      const now = Date.now();
      const record: DocumentRecord = {
        id: makeId('doc'),
        title: stripExtension(file.name),
        fileName: file.name,
        extension: ext || 'bin',
        mimeType: file.type || (ext === 'pdf' ? 'application/pdf' : 'application/octet-stream'),
        category,
        size: file.size,
        pageCount,
        fingerprint,
        folderPath: relativeFolder,
        isFavorite: false,
        isPrivate: Boolean(options.isPrivate),
        collectionIds: [],
        openCount: 0,
        currentPage: 1,
        currentChapter: 0,
        scrollProgress: 0,
        addedAt: now,
        modifiedAt: file.lastModified || now,
      };

      await db.saveDocument(record, data);
      existingFingerprints.add(fingerprint);
      if (nameSizeKey) existingNameSizes.add(nameSizeKey);
      result.added++;
      result.addedDocs.push(record);
    } catch (err) {
      result.errors.push({
        fileName: file.name,
        reason: err instanceof Error ? err.message : 'Unable to read file',
      });
    }
  }

  if (options.folderLabel || (files[0] as File & { webkitRelativePath?: string })?.webkitRelativePath) {
    const label =
      options.folderLabel ||
      (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath!.split('/')[0];
    if (label) {
      const existingFolders = await db.listFolders();
      const match = existingFolders.find((f) => f.name === label);
      const folder: FolderSource = {
        id: match?.id ?? makeId('fld'),
        name: label,
        fileCount: (match?.fileCount ?? 0) + result.added,
        lastScannedAt: Date.now(),
      };
      await db.saveFolder(folder);
    }
  }

  return result;
}
