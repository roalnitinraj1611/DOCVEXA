import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AnnotationRecord,
  AppSettings,
  BookmarkRecord,
  DocumentRecord,
  ReadingSessionRecord,
} from '../../types/docvexa';
import { db } from '../../db/storage';
import { makeId } from '../../lib/format';
import { PdfReader } from './PdfReader';
import { EpubReader } from './EpubReader';
import { OfficeReader } from './OfficeReader';
import { TextAndImageReader } from './TextAndImageReader';

interface ReaderWorkspaceProps {
  doc: DocumentRecord;
  bookmarks: BookmarkRecord[];
  annotations: AnnotationRecord[];
  settings: AppSettings;
  onClose: () => void;
  onPrevDoc?: () => void;
  onNextDoc?: () => void;
  onUpdateDoc: (updated: DocumentRecord) => void;
  onAddBookmark: (bm: BookmarkRecord) => void;
  onDeleteBookmark: (id: string) => void;
  onSaveAnnotation: (ann: AnnotationRecord) => void;
  onDeleteAnnotation: (id: string) => void;
  onClearAnnotations: (docId: string) => void;
  onRecordSession: (session: ReadingSessionRecord) => void;
  onUpdateSettings: (next: AppSettings) => void;
  onToast: (tone: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

export function ReaderWorkspace({
  doc,
  bookmarks,
  annotations,
  settings,
  onClose,
  onPrevDoc,
  onNextDoc,
  onUpdateDoc,
  onAddBookmark,
  onDeleteBookmark,
  onSaveAnnotation,
  onDeleteAnnotation,
  onClearAnnotations,
  onRecordSession,
  onUpdateSettings,
  onToast,
}: ReaderWorkspaceProps) {
  const [blob, setBlob] = useState<ArrayBuffer | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const docRef = useRef<DocumentRecord>(doc);
  docRef.current = doc;

  const onUpdateDocRef = useRef(onUpdateDoc);
  onUpdateDocRef.current = onUpdateDoc;

  const onRecordSessionRef = useRef(onRecordSession);
  onRecordSessionRef.current = onRecordSession;

  const pendingDocSaveRef = useRef<DocumentRecord | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingDocSaveRef.current;
    if (pending) {
      pendingDocSaveRef.current = null;
      void db.updateDocument(pending);
      onUpdateDocRef.current(pending);
    }
  }, []);

  // Active reading session timer (pauses when tab hidden or blurred)
  const sessionStartRef = useRef<number>(Date.now());
  const accumulatedSecRef = useRef<number>(0);
  const lastTickRef = useRef<number>(Date.now());
  const pagesTouchedRef = useRef<Set<number>>(new Set([doc.currentPage || 1]));

  useEffect(() => {
    let active = true;
    setBlob(null);
    setLoadErr(null);

    db.getDocumentBlob(doc.id)
      .then((buf) => {
        if (!active) return;
        if (!buf) {
          setLoadErr('Local file data is missing or was removed. Try re-importing this document.');
          return;
        }
        setBlob(buf);
      })
      .catch(() => {
        if (active) setLoadErr('Unable to load document from local IndexedDB storage.');
      });

    return () => {
      active = false;
    };
  }, [doc.id]);

  // Flush debounced progress & record reading session when leaving doc
  useEffect(() => {
    const activeDoc = docRef.current;
    sessionStartRef.current = Date.now();
    lastTickRef.current = Date.now();
    accumulatedSecRef.current = 0;
    pagesTouchedRef.current = new Set([activeDoc.currentPage || 1]);

    const flushDelta = () => {
      const now = Date.now();
      if (!document.hidden && document.hasFocus()) {
        const delta = Math.min(30, (now - lastTickRef.current) / 1000);
        if (delta > 0) accumulatedSecRef.current += delta;
      }
      lastTickRef.current = now;
    };

    const interval = window.setInterval(flushDelta, 5000);
    const onVis = () => {
      flushDelta();
      if (document.hidden) flushPendingSave();
      lastTickRef.current = Date.now();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', onVis);
    window.addEventListener('focus', onVis);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', onVis);
      window.removeEventListener('focus', onVis);
      flushPendingSave();
      flushDelta();
      const durationSec = Math.round(accumulatedSecRef.current);
      if (durationSec >= 5) {
        onRecordSessionRef.current({
          id: makeId('ses'),
          documentId: activeDoc.id,
          documentTitle: activeDoc.title,
          category: activeDoc.category,
          startedAt: sessionStartRef.current,
          endedAt: Date.now(),
          durationSec,
          pagesRead: pagesTouchedRef.current.size,
        });
      }
    };
  }, [doc.id, flushPendingSave]);

  const handleProgress = useCallback((pageOrChapterIndex: number, total: number, isChapter = false) => {
    const current = docRef.current;
    pagesTouchedRef.current.add(isChapter ? pageOrChapterIndex + 1 : pageOrChapterIndex);
    const progress = isChapter
      ? (pageOrChapterIndex + 1) / Math.max(1, total)
      : pageOrChapterIndex / Math.max(1, total);
    const nextDoc: DocumentRecord = {
      ...current,
      pageCount: total,
      currentPage: isChapter ? pageOrChapterIndex + 1 : pageOrChapterIndex,
      currentChapter: isChapter ? pageOrChapterIndex : current.currentChapter,
      scrollProgress: Math.max(0, Math.min(1, progress)),
      lastOpenedAt: Date.now(),
    };
    docRef.current = nextDoc;
    pendingDocSaveRef.current = nextDoc;

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      const pending = pendingDocSaveRef.current;
      if (pending) {
        pendingDocSaveRef.current = null;
        void db.updateDocument(pending);
        onUpdateDocRef.current(pending);
      }
    }, 400);
  }, []);

  if (loadErr) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[var(--dv-canvas)] p-6">
        <div className="max-w-md rounded-2xl border border-rose-500/30 bg-[var(--dv-surface)] p-8 text-center">
          <h2 className="font-display text-xl font-semibold text-[var(--dv-text)]">
            File Unavailable
          </h2>
          <p className="mt-2 text-sm text-[var(--dv-text-muted)]">{loadErr}</p>
          <button
            type="button"
            onClick={onClose}
            className="mt-5 h-11 rounded-xl bg-[var(--dv-accent)] px-5 text-sm font-medium text-white dark:text-[#041C14]"
          >
            Back to Library
          </button>
        </div>
      </div>
    );
  }

  if (!blob) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[var(--dv-canvas)] text-sm text-[var(--dv-text-muted)]">
        Opening {doc.title}…
      </div>
    );
  }

  const docBookmarks = bookmarks.filter((b) => b.documentId === doc.id);
  const docAnnotations = annotations.filter((a) => a.documentId === doc.id);

  if (doc.category === 'pdf') {
    return (
      <PdfReader
        doc={doc}
        data={blob}
        bookmarks={docBookmarks}
        annotations={docAnnotations}
        initialTheme={settings.defaultReaderTheme}
        initialMode={settings.defaultPdfMode}
        onBack={() => {
          flushPendingSave();
          onClose();
        }}
        onProgress={(p, t) => handleProgress(p, t, false)}
        onAddBookmark={onAddBookmark}
        onDeleteBookmark={onDeleteBookmark}
        onSaveAnnotation={onSaveAnnotation}
        onDeleteAnnotation={onDeleteAnnotation}
        onClearAnnotations={() => onClearAnnotations(doc.id)}
        onToast={onToast}
      />
    );
  }

  if (doc.category === 'epub') {
    return (
      <EpubReader
        doc={doc}
        data={blob}
        bookmarks={docBookmarks}
        settings={settings}
        onBack={() => {
          flushPendingSave();
          onClose();
        }}
        onProgress={(c, t) => handleProgress(c, t, true)}
        onAddBookmark={onAddBookmark}
        onDeleteBookmark={onDeleteBookmark}
        onUpdateSettings={onUpdateSettings}
      />
    );
  }

  if (doc.category === 'word' || doc.category === 'excel' || doc.category === 'ppt') {
    return (
      <OfficeReader
        doc={doc}
        data={blob}
        onBack={() => {
          flushPendingSave();
          onClose();
        }}
        onProgress={(p, t) => handleProgress(p, t, false)}
      />
    );
  }

  return (
    <TextAndImageReader
      doc={doc}
      data={blob}
      initialTheme={settings.defaultReaderTheme}
      onBack={() => {
        flushPendingSave();
        onClose();
      }}
      onPrevDoc={onPrevDoc}
      onNextDoc={onNextDoc}
      onToast={onToast}
    />
  );
}
