import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  FilePlus2,
  FolderOpen,
  Home,
  Library,
  Moon,
  Settings,
  Sun,
  Wrench,
} from 'lucide-react';
import {
  AnnotationRecord,
  AppSettings,
  BookmarkRecord,
  CollectionRecord,
  DocumentRecord,
  FolderSource,
  LibraryFilter,
  ReadingSessionRecord,
  SortOption,
  ToastMessage,
  ToolId,
  ViewRoute,
} from './types/docvexa';
import { DEFAULT_SETTINGS, db } from './db/storage';
import { seedSampleDocuments, seedSampleLibraryIfEmpty } from './lib/sampleLibrary';
import { ScanProgress, importFilesIntoLibrary } from './lib/fileScanner';
import { computeFingerprint, makeId, triggerDownload } from './lib/format';
import { BrandMark } from './components/BrandMark';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeView } from './components/HomeView';
import { LibraryView } from './components/LibraryView';
import { ToolsView } from './components/ToolsView';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsView } from './components/SettingsView';
import { ReaderWorkspace } from './components/readers/ReaderWorkspace';
import { LockScreen } from './components/LockScreen';
import { ToastStack } from './components/ToastStack';

const NAV_ITEMS: Array<{ id: Exclude<ViewRoute, 'reader'>; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'library', label: 'Library', icon: Library },
  { id: 'tools', label: 'Tools', icon: Wrench },
  { id: 'analytics', label: 'Stats', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(false);
  const [route, setRoute] = useState<ViewRoute>('home');
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [folders, setFolders] = useState<FolderSource[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkRecord[]>([]);
  const [annotations, setAnnotations] = useState<AnnotationRecord[]>([]);
  const [sessions, setSessions] = useState<ReadingSessionRecord[]>([]);
  const [collections, setCollections] = useState<CollectionRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>('all');
  const [librarySearch, setLibrarySearch] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [activeTool, setActiveTool] = useState<ToolId>('merge');
  const [activeDocId, setActiveDocId] = useState<string | null>(null);

  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const importingRef = useRef(false);

  const pushToast = useCallback((tone: ToastMessage['tone'], title: string, detail?: string) => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, tone, title, detail }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshAll = useCallback(async () => {
    const [docs, flds, bms, anns, ses, cols, st] = await Promise.all([
      db.listDocuments(),
      db.listFolders(),
      db.listBookmarks(),
      db.listAnnotations(),
      db.listSessions(),
      db.listCollections(),
      db.getSettings(),
    ]);
    setDocuments(docs);
    setFolders(flds);
    setBookmarks(bms);
    setAnnotations(anns);
    setSessions(ses);
    setCollections(cols);
    setSettings(st);
    setSortBy(st.defaultSort);
    return st;
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await seedSampleLibraryIfEmpty();
        const st = await refreshAll();
        if (st.appLockEnabled && st.appLockHash && st.appLockSalt) {
          setLocked(true);
        }
      } catch (err) {
        console.error('Failed to initialize local DB:', err);
      } finally {
        setReady(true);
      }
    })();
  }, [refreshAll]);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', settings.theme === 'dark' ? '#0B0E0D' : '#F6F5F1');
  }, [settings.theme]);

  const handleUpdateSettings = useCallback(async (next: AppSettings) => {
    setSettings(next);
    await db.saveSettings(next);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        theme: prev.theme === 'dark' ? 'light' : 'dark',
      };
      void db.saveSettings(next);
      return next;
    });
  }, []);

  const handleImportFiles = useCallback(
    async (fileList: File[], isFolder = false) => {
      if (!fileList.length || importingRef.current) return;
      importingRef.current = true;
      setScanProgress({ current: 0, total: fileList.length, fileName: fileList[0].name });
      try {
        const res = await importFilesIntoLibrary(
          fileList,
          {
            folderLabel: isFolder
              ? (fileList[0] as File & { webkitRelativePath?: string }).webkitRelativePath?.split('/')[0]
              : undefined,
          },
          (p) => setScanProgress(p)
        );
        await refreshAll();
        if (res.added > 0) {
          pushToast(
            'success',
            `Imported ${res.added} ${res.added === 1 ? 'document' : 'documents'}`,
            [
              res.skippedDuplicates ? `${res.skippedDuplicates} duplicate skipped` : '',
              res.skippedUnsupported ? `${res.skippedUnsupported} unsupported skipped` : '',
            ]
              .filter(Boolean)
              .join(' · ') || undefined
          );
          setRoute('library');
        } else if (res.skippedDuplicates > 0) {
          pushToast(
            'info',
            'No new files added',
            `${res.skippedDuplicates} duplicate(s) already in library.`
          );
        } else {
          pushToast(
            'info',
            'No supported files found',
            'Supported: PDF, EPUB, DOCX, XLSX, CSV, PPTX, TXT, images.'
          );
        }
        if (res.errors.length > 0) {
          pushToast('error', `${res.errors.length} file(s) failed`, res.errors[0].reason);
        }
      } catch (err) {
        pushToast(
          'error',
          'Scan failed',
          err instanceof Error ? err.message : 'Unable to scan selected files.'
        );
      } finally {
        importingRef.current = false;
        setScanProgress(null);
      }
    },
    [pushToast, refreshAll]
  );

  const handleUpdateDoc = useCallback(async (updated: DocumentRecord, persist = true) => {
    setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    if (persist) {
      await db.updateDocument(updated);
    }
  }, []);

  const handleOpenDoc = useCallback(async (doc: DocumentRecord) => {
    const updated: DocumentRecord = {
      ...doc,
      openCount: (doc.openCount || 0) + 1,
      lastOpenedAt: Date.now(),
    };
    setDocuments((prev) => prev.map((d) => (d.id === doc.id ? updated : d)));
    await db.updateDocument(updated);
    setActiveDocId(doc.id);
    setRoute('reader');
  }, []);

  const handleToggleFavorite = useCallback(
    async (doc: DocumentRecord) => {
      const next = { ...doc, isFavorite: !doc.isFavorite };
      await handleUpdateDoc(next);
      pushToast('info', next.isFavorite ? 'Added to Favorites' : 'Removed from Favorites', doc.title);
    },
    [handleUpdateDoc, pushToast]
  );

  const handleTogglePrivate = useCallback(
    async (doc: DocumentRecord) => {
      const next = { ...doc, isPrivate: !doc.isPrivate };
      await handleUpdateDoc(next);
      pushToast('info', next.isPrivate ? 'Moved to Private' : 'Removed from Private', doc.title);
    },
    [handleUpdateDoc, pushToast]
  );

  const handleRenameDoc = useCallback(
    async (doc: DocumentRecord, newTitle: string) => {
      await handleUpdateDoc({ ...doc, title: newTitle, modifiedAt: Date.now() });
      pushToast('success', 'Renamed document', newTitle);
    },
    [handleUpdateDoc, pushToast]
  );

  const handleDuplicateDoc = useCallback(
    async (doc: DocumentRecord) => {
      const blob = await db.getDocumentBlob(doc.id);
      if (!blob) {
        pushToast('error', 'Unable to copy', 'Original binary data is missing.');
        return;
      }
      const copy: DocumentRecord = {
        ...doc,
        id: makeId('doc'),
        title: `${doc.title} (Copy)`,
        fingerprint: `${doc.fingerprint}_copy_${Date.now()}`,
        addedAt: Date.now(),
        modifiedAt: Date.now(),
        openCount: 0,
        lastOpenedAt: undefined,
        isSample: false,
      };
      await db.saveDocument(copy, blob.slice(0));
      setDocuments((prev) => [copy, ...prev]);
      pushToast('success', 'Created local copy', copy.title);
    },
    [pushToast]
  );

  const handleDownloadDoc = useCallback(
    async (doc: DocumentRecord) => {
      const blob = await db.getDocumentBlob(doc.id);
      if (!blob) {
        pushToast('error', 'File unavailable', 'Binary data could not be read.');
        return;
      }
      triggerDownload(blob, doc.fileName, doc.mimeType);
      pushToast('success', 'Exported copy', doc.fileName);
    },
    [pushToast]
  );

  const handleSoftDeleteDocs = useCallback(
    async (ids: string[]) => {
      const now = Date.now();
      const idSet = new Set(ids);
      const changed: DocumentRecord[] = [];
      setDocuments((prev) =>
        prev.map((d) => {
          if (!idSet.has(d.id)) return d;
          const next = { ...d, deletedAt: now };
          changed.push(next);
          return next;
        })
      );
      await Promise.all(changed.map((d) => db.updateDocument(d)));
      pushToast('info', `Moved ${ids.length} ${ids.length === 1 ? 'item' : 'items'} to Trash`);
    },
    [pushToast]
  );

  const handleRestoreDoc = useCallback(
    async (id: string) => {
      const target = documents.find((d) => d.id === id);
      if (!target) return;
      await handleUpdateDoc({ ...target, deletedAt: undefined });
      pushToast('success', 'Restored document', target.title);
    },
    [documents, handleUpdateDoc, pushToast]
  );

  const handlePermanentDeleteDoc = useCallback(
    async (id: string) => {
      await db.permanentlyDeleteDocument(id);
      setDocuments((prev) => prev.filter((d) => d.id !== id));
      setBookmarks((prev) => prev.filter((b) => b.documentId !== id));
      setAnnotations((prev) => prev.filter((a) => a.documentId !== id));
      pushToast('info', 'Permanently deleted document');
    },
    [pushToast]
  );

  const handleSaveGeneratedPdf = useCallback(
    async (bytes: Uint8Array, fileName: string, title: string, pageCount: number) => {
      const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const doc: DocumentRecord = {
        id: makeId('doc'),
        title,
        fileName,
        extension: 'pdf',
        mimeType: 'application/pdf',
        category: 'pdf',
        size: buf.byteLength,
        pageCount,
        fingerprint: await computeFingerprint(fileName, buf.byteLength, buf),
        isFavorite: false,
        isPrivate: false,
        collectionIds: [],
        openCount: 0,
        currentPage: 1,
        scrollProgress: 0,
        addedAt: Date.now(),
        modifiedAt: Date.now(),
      };
      await db.saveDocument(doc, buf);
      setDocuments((prev) => [doc, ...prev]);
    },
    []
  );

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocId) ?? null,
    [documents, activeDocId]
  );

  const { prevImageDoc, nextImageDoc } = useMemo(() => {
    if (!activeDoc || activeDoc.category !== 'image') {
      return { prevImageDoc: null as DocumentRecord | null, nextImageDoc: null as DocumentRecord | null };
    }
    const imgs = documents.filter((d) => !d.deletedAt && d.category === 'image');
    const idx = imgs.findIndex((d) => d.id === activeDoc.id);
    return {
      prevImageDoc: idx > 0 ? imgs[idx - 1] : null,
      nextImageDoc: idx >= 0 && idx < imgs.length - 1 ? imgs[idx + 1] : null,
    };
  }, [activeDoc, documents]);

  const storageBytes = useMemo(
    () => documents.filter((d) => !d.deletedAt).reduce((s, d) => s + d.size, 0),
    [documents]
  );

  const closeReader = useCallback(() => {
    setRoute('library');
    setActiveDocId(null);
  }, []);

  if (!ready) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-[var(--dv-canvas)]">
        <BrandMark size={48} />
        <p className="font-display text-2xl font-semibold tracking-tight text-[var(--dv-text)]">
          DOCVEXA
        </p>
        <p className="text-xs text-[var(--dv-text-muted)]">Preparing offline library…</p>
      </div>
    );
  }

  if (locked && settings.appLockHash && settings.appLockSalt) {
    return (
      <LockScreen
        expectedHash={settings.appLockHash}
        salt={settings.appLockSalt}
        onUnlock={() => setLocked(false)}
      />
    );
  }

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,application/pdf,.epub,application/epub+zip,.docx,.doc,.xlsx,.xls,.csv,.tsv,.pptx,.ppt,.txt,.md,.json,image/*"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length) void handleImportFiles(files, false);
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length) void handleImportFiles(files, true);
          e.target.value = '';
        }}
      />

      {route === 'reader' && activeDoc ? (
        <ErrorBoundary
          key={activeDoc.id}
          fallbackTitle="Unable to open document"
          resetLabel="Back to Library"
          onReset={closeReader}
        >
          <ReaderWorkspace
            doc={activeDoc}
            bookmarks={bookmarks}
            annotations={annotations}
            settings={settings}
            onClose={closeReader}
            onPrevDoc={prevImageDoc ? () => void handleOpenDoc(prevImageDoc) : undefined}
            onNextDoc={nextImageDoc ? () => void handleOpenDoc(nextImageDoc) : undefined}
            onUpdateDoc={(updated) => void handleUpdateDoc(updated, false)}
            onAddBookmark={async (bm) => {
              await db.saveBookmark(bm);
              setBookmarks((prev) => [...prev, bm]);
              pushToast('success', 'Bookmark saved', bm.label);
            }}
            onDeleteBookmark={async (id) => {
              await db.deleteBookmark(id);
              setBookmarks((prev) => prev.filter((b) => b.id !== id));
            }}
            onSaveAnnotation={async (ann) => {
              await db.saveAnnotation(ann);
              setAnnotations((prev) => [...prev, ann]);
            }}
            onDeleteAnnotation={async (id) => {
              await db.deleteAnnotation(id);
              setAnnotations((prev) => prev.filter((a) => a.id !== id));
            }}
            onClearAnnotations={async (docId) => {
              await db.deleteAnnotationsForDocument(docId);
              setAnnotations((prev) => prev.filter((a) => a.documentId !== docId));
              pushToast('info', 'Cleared annotations for this PDF');
            }}
            onRecordSession={async (ses) => {
              await db.saveSession(ses);
              setSessions((prev) => [...prev, ses]);
            }}
            onUpdateSettings={handleUpdateSettings}
            onToast={pushToast}
          />
        </ErrorBoundary>
      ) : (
        <div className="flex min-h-[100dvh] bg-[var(--dv-canvas)] text-[var(--dv-text)]">
          {/* Desktop Sidebar */}
          <aside className="sticky top-0 hidden h-[100dvh] w-60 shrink-0 flex-col justify-between border-r border-[var(--dv-border)] bg-[var(--dv-surface)] px-4 py-5 lg:flex">
            <div>
              <button
                type="button"
                onClick={() => setRoute('home')}
                className="flex items-center gap-3 px-2 text-left"
              >
                <BrandMark size={34} />
                <span className="font-display text-xl font-semibold tracking-tight text-[var(--dv-text)]">
                  DOCVEXA
                </span>
              </button>

              <nav className="mt-8 space-y-1">
                {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                  const active = route === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setRoute(id)}
                      className={`flex h-11 w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[var(--dv-accent-soft)] text-[var(--dv-accent)]'
                          : 'text-[var(--dv-text-muted)] hover:bg-[var(--dv-surface-alt)] hover:text-[var(--dv-text)]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="space-y-2 border-t border-[var(--dv-border)] pt-4">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--dv-accent)] text-xs font-semibold text-white transition-colors hover:bg-[var(--dv-accent-hover)] dark:text-[#041C14]"
              >
                <FilePlus2 className="h-4 w-4" />
                Import Documents
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[var(--dv-border)] text-xs font-medium text-[var(--dv-text-muted)] transition-colors hover:border-[var(--dv-accent)] hover:text-[var(--dv-text)]"
              >
                <FolderOpen className="h-4 w-4" />
                Scan Folder
              </button>
              <button
                type="button"
                onClick={handleToggleTheme}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-lg text-xs text-[var(--dv-text-muted)] hover:bg-[var(--dv-surface-alt)] hover:text-[var(--dv-text)]"
              >
                {settings.theme === 'dark' ? (
                  <>
                    <Sun className="h-3.5 w-3.5" /> Switch to Light
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5" /> Switch to Dark
                  </>
                )}
              </button>
            </div>
          </aside>

          {/* Main Column */}
          <div className="flex min-w-0 flex-1 flex-col">
            {/* Compact Mobile Header */}
            <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-[var(--dv-border)] bg-[var(--dv-surface)]/95 px-3 backdrop-blur-md sm:px-4 lg:hidden">
              <button
                type="button"
                onClick={() => setRoute('home')}
                className="flex min-w-0 items-center gap-2 whitespace-nowrap"
              >
                <BrandMark size={28} />
                <span className="truncate font-display text-lg font-semibold tracking-tight">
                  DOCVEXA
                </span>
              </button>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleTheme}
                  aria-label="Toggle theme"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--dv-border)] text-[var(--dv-text)]"
                >
                  {settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--dv-accent)] px-3 text-xs font-semibold text-white dark:text-[#041C14]"
                >
                  <FilePlus2 className="h-3.5 w-3.5 shrink-0" />
                  Import
                </button>
              </div>
            </header>

            <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pt-6 pb-24 sm:px-6 lg:px-10 lg:py-8">
              <ErrorBoundary
                key={route}
                fallbackTitle="View failed to render"
                resetLabel="Go to Home"
                onReset={() => setRoute('home')}
              >
                {route === 'home' && (
                  <HomeView
                    documents={documents}
                    sessions={sessions}
                    onOpenDoc={handleOpenDoc}
                    onNavigate={(nextRoute, filter) => {
                      if (filter) setLibraryFilter(filter);
                      setRoute(nextRoute);
                    }}
                    onOpenTool={(tool) => {
                      setActiveTool(tool);
                      setRoute('tools');
                    }}
                    onTriggerImportFiles={() => fileInputRef.current?.click()}
                    onTriggerImportFolder={() => folderInputRef.current?.click()}
                    onToggleFavorite={handleToggleFavorite}
                    onGlobalSearch={(q) => {
                      setLibrarySearch(q);
                      setLibraryFilter('all');
                      setRoute('library');
                    }}
                  />
                )}

                {route === 'library' && (
                  <LibraryView
                    documents={documents}
                    collections={collections}
                    filter={libraryFilter}
                    searchQuery={librarySearch}
                    sortBy={sortBy}
                    scanProgress={scanProgress}
                    onFilterChange={setLibraryFilter}
                    onSearchChange={setLibrarySearch}
                    onSortChange={setSortBy}
                    onOpenDoc={handleOpenDoc}
                    onToggleFavorite={handleToggleFavorite}
                    onTogglePrivate={handleTogglePrivate}
                    onRenameDoc={handleRenameDoc}
                    onDuplicateDoc={handleDuplicateDoc}
                    onDownloadDoc={handleDownloadDoc}
                    onSoftDeleteDocs={handleSoftDeleteDocs}
                    onRestoreDoc={handleRestoreDoc}
                    onPermanentDeleteDoc={handlePermanentDeleteDoc}
                    onAssignCollection={async (docIds, collectionId) => {
                      const idSet = new Set(docIds);
                      const changed: DocumentRecord[] = [];
                      setDocuments((prev) =>
                        prev.map((doc) => {
                          if (!idSet.has(doc.id) || doc.collectionIds.includes(collectionId)) {
                            return doc;
                          }
                          const next = { ...doc, collectionIds: [...doc.collectionIds, collectionId] };
                          changed.push(next);
                          return next;
                        })
                      );
                      await Promise.all(changed.map((d) => db.updateDocument(d)));
                      pushToast('success', 'Added to collection');
                    }}
                    onCreateCollection={async (col) => {
                      await db.saveCollection(col);
                      setCollections((prev) => [...prev, col]);
                      pushToast('success', 'Collection created', col.name);
                    }}
                    onDeleteCollection={async (id) => {
                      await db.deleteCollection(id);
                      setCollections((prev) => prev.filter((c) => c.id !== id));
                      pushToast('info', 'Collection removed');
                    }}
                    onTriggerImportFiles={() => fileInputRef.current?.click()}
                    onTriggerImportFolder={() => folderInputRef.current?.click()}
                    onDropFiles={(files) => void handleImportFiles(files, false)}
                  />
                )}

                {route === 'tools' && (
                  <ToolsView
                    documents={documents}
                    activeTool={activeTool}
                    onSelectTool={setActiveTool}
                    onSaveGeneratedPdf={handleSaveGeneratedPdf}
                    onToast={pushToast}
                  />
                )}

                {route === 'analytics' && (
                  <AnalyticsView
                    documents={documents}
                    sessions={sessions}
                    goalMinutes={settings.readingGoalMinutes}
                    onOpenDoc={handleOpenDoc}
                  />
                )}

                {route === 'settings' && (
                  <SettingsView
                    settings={settings}
                    folders={folders}
                    storageBytes={storageBytes}
                    documentCount={documents.filter((d) => !d.deletedAt).length}
                    onUpdateSettings={handleUpdateSettings}
                    onExportBackup={async () => {
                      const json = await db.exportMetadataBackup();
                      triggerDownload(
                        new TextEncoder().encode(json),
                        `docvexa-backup-${new Date().toISOString().slice(0, 10)}.json`,
                        'application/json'
                      );
                      pushToast('success', 'Backup exported', 'Saved metadata snapshot locally.');
                    }}
                    onImportBackup={async (file) => {
                      try {
                        const text = await file.text();
                        const res = await db.importMetadataBackup(text);
                        await refreshAll();
                        pushToast('success', 'Backup restored', `Restored ${res.restored} metadata records.`);
                      } catch (err) {
                        pushToast(
                          'error',
                          'Restore failed',
                          err instanceof Error ? err.message : 'Invalid backup.'
                        );
                      }
                    }}
                    onClearHistory={async () => {
                      await db.clearSessions();
                      setSessions([]);
                      pushToast('info', 'Reading history cleared');
                    }}
                    onRestoreSamples={async () => {
                      await seedSampleDocuments();
                      await refreshAll();
                      pushToast('success', 'Starter library restored');
                    }}
                    onWipeLibrary={async () => {
                      await db.wipeAllData();
                      await handleUpdateSettings(DEFAULT_SETTINGS);
                      await refreshAll();
                      pushToast('info', 'Local storage cleared');
                    }}
                    onTriggerImportFolder={() => folderInputRef.current?.click()}
                    onRemoveFolder={async (id) => {
                      await db.deleteFolder(id);
                      setFolders((prev) => prev.filter((f) => f.id !== id));
                    }}
                    onLockNow={() => setLocked(true)}
                  />
                )}
              </ErrorBoundary>
            </main>

            {/* Mobile Thumb-Zone Bottom Tab Bar */}
            <nav className="pb-safe fixed right-0 bottom-0 left-0 z-30 grid h-16 grid-cols-5 items-center border-t border-[var(--dv-border)] bg-[var(--dv-surface)]/95 backdrop-blur-md lg:hidden">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                const active = route === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setRoute(id)}
                    className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                      active ? 'text-[var(--dv-accent)]' : 'text-[var(--dv-text-muted)]'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}
