import { useMemo, useState } from 'react';
import {
  CheckSquare,
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  Grid,
  Info,
  List,
  Lock,
  Pencil,
  RotateCcw,
  Search,
  Square,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CollectionRecord,
  DocumentRecord,
  LibraryFilter,
  SortOption,
} from '../types/docvexa';
import {
  CATEGORY_LABELS,
  formatBytes,
  formatRelativeDate,
  makeId,
} from '../lib/format';
import { DocCover } from './DocCover';
import { ScanProgress } from '../lib/fileScanner';

interface LibraryViewProps {
  documents: DocumentRecord[];
  collections: CollectionRecord[];
  filter: LibraryFilter;
  searchQuery: string;
  sortBy: SortOption;
  scanProgress: ScanProgress | null;
  onFilterChange: (f: LibraryFilter) => void;
  onSearchChange: (q: string) => void;
  onSortChange: (s: SortOption) => void;
  onOpenDoc: (doc: DocumentRecord) => void;
  onToggleFavorite: (doc: DocumentRecord) => void;
  onTogglePrivate: (doc: DocumentRecord) => void;
  onRenameDoc: (doc: DocumentRecord, newTitle: string) => void;
  onDuplicateDoc: (doc: DocumentRecord) => void;
  onDownloadDoc: (doc: DocumentRecord) => void;
  onSoftDeleteDocs: (ids: string[]) => void;
  onRestoreDoc: (id: string) => void;
  onPermanentDeleteDoc: (id: string) => void;
  onAssignCollection: (docIds: string[], collectionId: string) => void;
  onCreateCollection: (col: CollectionRecord) => void;
  onDeleteCollection: (id: string) => void;
  onTriggerImportFiles: () => void;
  onTriggerImportFolder: () => void;
  onDropFiles: (files: File[]) => void;
}

const FILTER_TABS: Array<{ id: LibraryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pdf', label: 'PDF' },
  { id: 'epub', label: 'EPUB' },
  { id: 'word', label: 'Word' },
  { id: 'excel', label: 'Excel' },
  { id: 'ppt', label: 'PPT' },
  { id: 'image', label: 'Images' },
  { id: 'text', label: 'Text' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'private', label: 'Private' },
];

export function LibraryView({
  documents,
  collections,
  filter,
  searchQuery,
  sortBy,
  scanProgress,
  onFilterChange,
  onSearchChange,
  onSortChange,
  onOpenDoc,
  onToggleFavorite,
  onTogglePrivate,
  onRenameDoc,
  onDuplicateDoc,
  onDownloadDoc,
  onSoftDeleteDocs,
  onRestoreDoc,
  onPermanentDeleteDoc,
  onAssignCollection,
  onCreateCollection,
  onDeleteCollection,
  onTriggerImportFiles,
  onTriggerImportFolder,
  onDropFiles,
}: LibraryViewProps) {
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [showTrash, setShowTrash] = useState(false);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [infoDoc, setInfoDoc] = useState<DocumentRecord | null>(null);
  const [renamingDoc, setRenamingDoc] = useState<DocumentRecord | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [newColName, setNewColName] = useState('');
  const [showColForm, setShowColForm] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [batchCollectionId, setBatchCollectionId] = useState('');
  const [confirmPermanentIds, setConfirmPermanentIds] = useState<string[] | null>(null);

  const trashedDocs = useMemo(() => documents.filter((d) => Boolean(d.deletedAt)), [documents]);

  const filteredDocs = useMemo(() => {
    const base = showTrash ? trashedDocs : documents.filter((d) => !d.deletedAt);
    const q = searchQuery.trim().toLowerCase();

    const matches = base.filter((doc) => {
      if (q) {
        const hay = `${doc.title} ${doc.fileName} ${doc.author ?? ''} ${doc.extension} ${doc.folderPath ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (showTrash) return true;
      if (filter === 'all') return true;
      if (filter === 'favorites') return doc.isFavorite;
      if (filter === 'private') return doc.isPrivate;
      if (filter === 'recent_opened') return Boolean(doc.lastOpenedAt);
      if (filter === 'recent_added') return true;
      if (filter.startsWith('collection:')) {
        const cid = filter.slice('collection:'.length);
        return doc.collectionIds.includes(cid);
      }
      return doc.category === filter;
    });

    const sorted = [...matches].sort((a, b) => {
      if (filter === 'recent_added') return b.addedAt - a.addedAt;
      if (sortBy === 'name') return a.title.localeCompare(b.title);
      if (sortBy === 'size') return b.size - a.size;
      if (sortBy === 'date') return b.modifiedAt - a.modifiedAt;
      return (b.lastOpenedAt ?? b.addedAt) - (a.lastOpenedAt ?? a.addedAt);
    });
    return sorted;
  }, [documents, trashedDocs, showTrash, filter, searchQuery, sortBy]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreateCol = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newColName.trim();
    if (!trimmed) return;
    onCreateCollection({
      id: makeId('col'),
      name: trimmed,
      color: collections.length % 2 === 0 ? '#10b981' : '#c9a96e',
      createdAt: Date.now(),
    });
    setNewColName('');
    setShowColForm(false);
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (renamingDoc && renameDraft.trim()) {
      onRenameDoc(renamingDoc, renameDraft.trim());
    }
    setRenamingDoc(null);
  };

  return (
    <div
      className="space-y-6 pb-10"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const dropped = Array.from(e.dataTransfer.files);
        if (dropped.length) onDropFiles(dropped);
      }}
    >
      {/* Drag overlay */}
      {isDragging && (
        <div className="pointer-events-none fixed inset-4 z-40 flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[var(--dv-accent)] bg-[var(--dv-canvas)]/90 backdrop-blur-sm">
          <Upload className="h-10 w-10 text-[var(--dv-accent)]" />
          <p className="mt-3 font-display text-2xl font-semibold text-[var(--dv-text)]">
            Drop files to import offline
          </p>
          <p className="mt-1 text-sm text-[var(--dv-text-muted)]">
            PDF, EPUB, DOCX, XLSX, CSV, PPTX, TXT, and images
          </p>
        </div>
      )}

      {/* Header & actions */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--dv-text)]">
            {showTrash ? 'Trash' : 'Document Library'}
          </h1>
          <p className="mt-1 text-sm text-[var(--dv-text-muted)]">
            {filteredDocs.length} {filteredDocs.length === 1 ? 'item' : 'items'} · Stored locally in your browser
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onTriggerImportFiles}
            className="flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--dv-accent)] px-3 text-xs font-medium text-white transition-colors hover:bg-[var(--dv-accent-hover)] sm:gap-2 sm:px-4 sm:text-sm dark:text-[#041C14]"
          >
            <FilePlus2 className="h-4 w-4 shrink-0" />
            Import Files
          </button>
          <button
            type="button"
            onClick={onTriggerImportFolder}
            className="flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface)] px-3 text-xs font-medium text-[var(--dv-text)] transition-colors hover:border-[var(--dv-accent)] sm:gap-2 sm:px-4 sm:text-sm"
          >
            <FolderOpen className="h-4 w-4 shrink-0" />
            Scan Folder
          </button>
          <button
            type="button"
            onClick={() => {
              setShowTrash((v) => !v);
              setSelectedIds(new Set());
            }}
            className={`flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-medium transition-colors sm:gap-2 sm:px-3.5 sm:text-sm ${
              showTrash
                ? 'border-[var(--dv-gold)] bg-[var(--dv-gold-soft)] text-[var(--dv-gold)]'
                : 'border-[var(--dv-border)] bg-[var(--dv-surface)] text-[var(--dv-text-muted)] hover:text-[var(--dv-text)]'
            }`}
          >
            <Trash2 className="h-4 w-4 shrink-0" />
            Trash ({trashedDocs.length})
          </button>
        </div>
      </div>

      {/* Live scanning progress */}
      {scanProgress && (
        <div className="rounded-xl border border-[var(--dv-accent)]/40 bg-[var(--dv-accent-soft)] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--dv-text)]">
            <span className="truncate pr-4">Scanning: {scanProgress.fileName}</span>
            <span className="font-mono-num shrink-0">
              {scanProgress.current} / {scanProgress.total}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--dv-surface)]">
            <div
              className="h-full bg-[var(--dv-accent)] transition-all"
              style={{
                width: `${Math.round((scanProgress.current / Math.max(1, scanProgress.total)) * 100)}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Search, Sort & View Controls */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1 md:max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dv-text-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter by title, author, folder, or extension..."
            className="h-10 w-full rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface)] pl-10 pr-8 text-sm text-[var(--dv-text)] placeholder:text-[var(--dv-text-muted)] focus:border-[var(--dv-accent)] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--dv-text-muted)] hover:text-[var(--dv-text)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Sort documents"
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as SortOption)}
            className="h-10 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface)] px-3 text-sm text-[var(--dv-text)] focus:border-[var(--dv-accent)] focus:outline-none"
          >
            <option value="recent">Sort: Recently opened</option>
            <option value="name">Sort: Name (A–Z)</option>
            <option value="date">Sort: Date modified</option>
            <option value="size">Sort: File size</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setMultiSelectMode((v) => !v);
              setSelectedIds(new Set());
            }}
            className={`flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-sm font-medium transition-colors ${
              multiSelectMode
                ? 'border-[var(--dv-accent)] bg-[var(--dv-accent-soft)] text-[var(--dv-accent)]'
                : 'border-[var(--dv-border)] bg-[var(--dv-surface)] text-[var(--dv-text-muted)] hover:text-[var(--dv-text)]'
            }`}
          >
            <CheckSquare className="h-4 w-4" />
            Select
          </button>

          <div className="flex items-center rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-1">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                viewMode === 'grid'
                  ? 'bg-[var(--dv-surface-alt)] text-[var(--dv-text)]'
                  : 'text-[var(--dv-text-muted)] hover:text-[var(--dv-text)]'
              }`}
            >
              <Grid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                viewMode === 'list'
                  ? 'bg-[var(--dv-surface-alt)] text-[var(--dv-text)]'
                  : 'text-[var(--dv-text-muted)] hover:text-[var(--dv-text)]'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Category tabs & Collections */}
      {!showTrash && (
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {FILTER_TABS.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onFilterChange(tab.id)}
                  className={`h-9 shrink-0 whitespace-nowrap rounded-lg px-3.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[var(--dv-accent)] text-white dark:text-[#041C14]'
                      : 'text-[var(--dv-text-muted)] hover:bg-[var(--dv-surface)] hover:text-[var(--dv-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--dv-border)] pt-3">
            <span className="mr-1 text-xs font-medium text-[var(--dv-text-muted)]">
              Collections:
            </span>
            {collections.map((col) => {
              const key: LibraryFilter = `collection:${col.id}`;
              const active = filter === key;
              return (
                <div key={col.id} className="flex items-center">
                  <button
                    type="button"
                    onClick={() => onFilterChange(active ? 'all' : key)}
                    className={`h-8 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[var(--dv-accent)] bg-[var(--dv-accent-soft)] text-[var(--dv-accent)]'
                        : 'border-[var(--dv-border)] bg-[var(--dv-surface)] text-[var(--dv-text)] hover:border-[var(--dv-border-strong)]'
                    }`}
                  >
                    {col.name}
                  </button>
                  {active && (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteCollection(col.id);
                        onFilterChange('all');
                      }}
                      aria-label={`Delete collection ${col.name}`}
                      className="ml-1 rounded p-1 text-[var(--dv-text-muted)] hover:text-rose-500"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
            {showColForm ? (
              <form onSubmit={handleCreateCol} className="flex items-center gap-1.5">
                <input
                  type="text"
                  autoFocus
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  placeholder="Collection name"
                  className="h-8 w-36 rounded-lg border border-[var(--dv-accent)] bg-[var(--dv-surface)] px-2.5 text-xs text-[var(--dv-text)] focus:outline-none"
                />
                <button
                  type="submit"
                  className="h-8 rounded-lg bg-[var(--dv-accent)] px-2.5 text-xs font-medium text-white dark:text-[#041C14]"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setShowColForm(false)}
                  className="h-8 rounded-lg px-2 text-xs text-[var(--dv-text-muted)]"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setShowColForm(true)}
                className="flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-dashed border-[var(--dv-border-strong)] px-2.5 text-xs text-[var(--dv-text-muted)] hover:border-[var(--dv-accent)] hover:text-[var(--dv-accent)]"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                New
              </button>
            )}
          </div>
        </div>
      )}

      {/* Multi-select action bar */}
      {multiSelectMode && selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--dv-accent)]/40 bg-[var(--dv-surface)] px-4 py-3">
          <span className="text-sm font-medium text-[var(--dv-text)]">
            {selectedIds.size} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {collections.length > 0 && !showTrash && (
              <div className="flex items-center gap-1.5">
                <select
                  value={batchCollectionId}
                  onChange={(e) => setBatchCollectionId(e.target.value)}
                  className="h-9 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-2.5 text-xs text-[var(--dv-text)]"
                >
                  <option value="">Assign collection...</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {batchCollectionId && (
                  <button
                    type="button"
                    onClick={() => {
                      onAssignCollection(Array.from(selectedIds), batchCollectionId);
                      setBatchCollectionId('');
                      setSelectedIds(new Set());
                      setMultiSelectMode(false);
                    }}
                    className="h-9 rounded-lg bg-[var(--dv-accent)] px-3 text-xs font-medium text-white dark:text-[#041C14]"
                  >
                    Apply
                  </button>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                if (showTrash) {
                  setConfirmPermanentIds(Array.from(selectedIds));
                } else {
                  onSoftDeleteDocs(Array.from(selectedIds));
                  setSelectedIds(new Set());
                  setMultiSelectMode(false);
                }
              }}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-rose-500/40 px-3 text-xs font-medium text-rose-500 hover:bg-rose-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {showTrash ? 'Delete Forever' : 'Move to Trash'}
            </button>
          </div>
        </div>
      )}

      {/* Empty state */}
      {filteredDocs.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--dv-border-strong)] bg-[var(--dv-surface)] px-6 py-16 text-center">
          <p className="font-display text-xl text-[var(--dv-text)]">
            {showTrash ? 'Trash is empty' : 'No matching documents'}
          </p>
          <p className="mt-1.5 max-w-md text-sm text-[var(--dv-text-muted)]">
            {showTrash
              ? 'Removed documents rest here safely so you can restore them anytime.'
              : 'Try a different filter or drop PDF, EPUB, Office, text, or image files right into this window.'}
          </p>
          {!showTrash && (
            <button
              type="button"
              onClick={onTriggerImportFiles}
              className="mt-5 h-10 rounded-xl bg-[var(--dv-accent)] px-5 text-sm font-medium text-white dark:text-[#041C14]"
            >
              Import Files
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredDocs.map((doc) => {
            const isSelected = selectedIds.has(doc.id);
            return (
              <article
                key={doc.id}
                className={`group flex flex-col overflow-hidden rounded-2xl border bg-[var(--dv-surface)] transition-colors ${
                  isSelected
                    ? 'border-[var(--dv-accent)]'
                    : 'border-[var(--dv-border)] hover:border-[var(--dv-border-strong)]'
                }`}
              >
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => (multiSelectMode ? toggleSelect(doc.id) : showTrash ? undefined : onOpenDoc(doc))}
                    className="block aspect-[4/3] w-full overflow-hidden text-left"
                  >
                    <DocCover doc={doc} className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]" />
                  </button>
                  {multiSelectMode && (
                    <button
                      type="button"
                      onClick={() => toggleSelect(doc.id)}
                      aria-label="Select document"
                      className="absolute left-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg bg-black/70 text-white"
                    >
                      {isSelected ? <CheckSquare className="h-4 w-4 text-[#10B981]" /> : <Square className="h-4 w-4" />}
                    </button>
                  )}
                  {!showTrash && (
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(doc)}
                      aria-label={doc.isFavorite ? 'Remove favorite' : 'Favorite'}
                      className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg bg-black/55 text-white/85 backdrop-blur-sm hover:text-[#C9A96E]"
                    >
                      <Star
                        className={`h-4 w-4 ${doc.isFavorite ? 'fill-[#C9A96E] text-[#C9A96E]' : ''}`}
                      />
                    </button>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => (showTrash ? undefined : onOpenDoc(doc))}
                      className="line-clamp-2 text-left text-sm font-semibold text-[var(--dv-text)] hover:text-[var(--dv-accent)]"
                    >
                      {doc.title}
                    </button>
                    <p className="mt-1 text-xs text-[var(--dv-text-muted)]">
                      {CATEGORY_LABELS[doc.category]} · {formatBytes(doc.size)} ·{' '}
                      {formatRelativeDate(doc.lastOpenedAt ?? doc.addedAt)}
                      {doc.isPrivate ? ' · Private' : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--dv-border)] pt-2.5">
                    {showTrash ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onRestoreDoc(doc.id)}
                          className="flex items-center gap-1.5 text-xs font-medium text-[var(--dv-accent)] hover:underline"
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmPermanentIds([doc.id])}
                          className="flex items-center gap-1.5 text-xs font-medium text-rose-500 hover:underline"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenDoc(doc)}
                          className="text-xs font-medium text-[var(--dv-accent)] hover:underline"
                        >
                          Open
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingDoc(doc);
                              setRenameDraft(doc.title);
                            }}
                            title="Rename"
                            className="rounded-md p-1.5 text-[var(--dv-text-muted)] hover:bg-[var(--dv-surface-alt)] hover:text-[var(--dv-text)]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDownloadDoc(doc)}
                            title="Export / Share file"
                            className="rounded-md p-1.5 text-[var(--dv-text-muted)] hover:bg-[var(--dv-surface-alt)] hover:text-[var(--dv-text)]"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setInfoDoc(doc)}
                            title="Document info"
                            className="rounded-md p-1.5 text-[var(--dv-text-muted)] hover:bg-[var(--dv-surface-alt)] hover:text-[var(--dv-text)]"
                          >
                            <Info className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onSoftDeleteDocs([doc.id])}
                            title="Move to Trash"
                            className="rounded-md p-1.5 text-[var(--dv-text-muted)] hover:bg-rose-500/10 hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)]">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--dv-border)] text-xs font-medium text-[var(--dv-text-muted)]">
                {multiSelectMode && <th className="w-10 px-4 py-3" />}
                <th className="px-4 py-3">Document</th>
                <th className="px-4 py-3">Format</th>
                <th className="px-4 py-3 text-right">Size</th>
                <th className="px-4 py-3 text-right">Modified</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--dv-border)]">
              {filteredDocs.map((doc) => {
                const isSelected = selectedIds.has(doc.id);
                return (
                  <tr key={doc.id} className="hover:bg-[var(--dv-surface-alt)]">
                    {multiSelectMode && (
                      <td className="px-4 py-2.5">
                        <button type="button" onClick={() => toggleSelect(doc.id)}>
                          {isSelected ? (
                            <CheckSquare className="h-4 w-4 text-[var(--dv-accent)]" />
                          ) : (
                            <Square className="h-4 w-4 text-[var(--dv-text-muted)]" />
                          )}
                        </button>
                      </td>
                    )}
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => (showTrash ? undefined : onOpenDoc(doc))}
                        className="flex items-center gap-3 text-left"
                      >
                        <DocCover doc={doc} compact className="h-9 w-7 shrink-0 rounded" />
                        <span className="max-w-xs truncate font-medium text-[var(--dv-text)] hover:text-[var(--dv-accent)]">
                          {doc.title}
                        </span>
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[var(--dv-text-muted)]">
                      {doc.extension.toUpperCase()}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num text-xs text-[var(--dv-text-muted)]">
                      {formatBytes(doc.size)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs text-[var(--dv-text-muted)]">
                      {formatRelativeDate(doc.modifiedAt)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        {showTrash ? (
                          <>
                            <button
                              type="button"
                              onClick={() => onRestoreDoc(doc.id)}
                              className="rounded p-1.5 text-[var(--dv-accent)] hover:bg-[var(--dv-surface)]"
                              title="Restore"
                            >
                              <RotateCcw className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmPermanentIds([doc.id])}
                              className="rounded p-1.5 text-rose-500 hover:bg-rose-500/10"
                              title="Delete forever"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onToggleFavorite(doc)}
                              className="rounded p-1.5 text-[var(--dv-text-muted)] hover:text-[var(--dv-gold)]"
                              title="Favorite"
                            >
                              <Star
                                className={`h-4 w-4 ${doc.isFavorite ? 'fill-[var(--dv-gold)] text-[var(--dv-gold)]' : ''}`}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateDoc(doc)}
                              className="rounded p-1.5 text-[var(--dv-text-muted)] hover:text-[var(--dv-text)]"
                              title="Duplicate copy"
                            >
                              <Copy className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setInfoDoc(doc)}
                              className="rounded p-1.5 text-[var(--dv-text-muted)] hover:text-[var(--dv-text)]"
                              title="Info"
                            >
                              <Info className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onSoftDeleteDocs([doc.id])}
                              className="rounded p-1.5 text-[var(--dv-text-muted)] hover:text-rose-500"
                              title="Move to Trash"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Rename Modal */}
      {renamingDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleRenameSubmit}
            className="w-full max-w-md rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-6"
          >
            <h3 className="font-display text-lg font-semibold text-[var(--dv-text)]">
              Rename Document
            </h3>
            <p className="mt-1 text-xs text-[var(--dv-text-muted)]">
              Updates the library title without altering the original file content.
            </p>
            <input
              type="text"
              autoFocus
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              className="mt-4 h-11 w-full rounded-xl border border-[var(--dv-border-strong)] bg-[var(--dv-surface-alt)] px-3.5 text-sm text-[var(--dv-text)] focus:border-[var(--dv-accent)] focus:outline-none"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenamingDoc(null)}
                className="h-10 rounded-xl border border-[var(--dv-border)] px-4 text-sm text-[var(--dv-text-muted)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-10 rounded-xl bg-[var(--dv-accent)] px-5 text-sm font-medium text-white dark:text-[#041C14]"
              >
                Save Name
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Document Info Drawer / Modal */}
      {infoDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-[var(--dv-text-muted)]">Document Information</p>
                <h3 className="mt-1 font-display text-xl font-semibold text-[var(--dv-text)]">
                  {infoDoc.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInfoDoc(null)}
                className="rounded-lg p-1.5 text-[var(--dv-text-muted)] hover:bg-[var(--dv-surface-alt)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="mt-5 divide-y divide-[var(--dv-border)] text-sm">
              {[
                ['File Name', infoDoc.fileName],
                ['Category', `${CATEGORY_LABELS[infoDoc.category]} (.${infoDoc.extension})`],
                ['Size', formatBytes(infoDoc.size)],
                ['Pages / Chapters', String(infoDoc.pageCount)],
                ['Author', infoDoc.author || 'Not specified'],
                ['Source Folder', infoDoc.folderPath || 'Direct import'],
                ['Times Opened', String(infoDoc.openCount)],
                ['Added', new Date(infoDoc.addedAt).toLocaleString()],
                ['Fingerprint', infoDoc.fingerprint],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[var(--dv-text-muted)]">{k}</dt>
                  <dd className="truncate font-mono-num text-xs text-[var(--dv-text)]">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 flex flex-wrap justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onTogglePrivate(infoDoc);
                  setInfoDoc({ ...infoDoc, isPrivate: !infoDoc.isPrivate });
                }}
                className="flex h-10 items-center gap-2 rounded-xl border border-[var(--dv-border)] px-4 text-xs font-medium text-[var(--dv-text)] hover:border-[var(--dv-gold)]"
              >
                <Lock className="h-3.5 w-3.5" />
                {infoDoc.isPrivate ? 'Remove from Private' : 'Mark Private'}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDownloadDoc(infoDoc)}
                  className="h-10 rounded-xl border border-[var(--dv-border)] px-4 text-xs font-medium text-[var(--dv-text)]"
                >
                  Export Copy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = infoDoc;
                    setInfoDoc(null);
                    onOpenDoc(target);
                  }}
                  className="h-10 rounded-xl bg-[var(--dv-accent)] px-5 text-xs font-medium text-white dark:text-[#041C14]"
                >
                  Open Reader
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {confirmPermanentIds && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-6">
            <h3 className="font-display text-xl font-semibold text-[var(--dv-text)]">
              Delete Permanently?
            </h3>
            <p className="mt-2 text-sm text-[var(--dv-text-muted)]">
              {confirmPermanentIds.length === 1
                ? 'This document and its bookmarks and annotations will be permanently deleted from local storage.'
                : `These ${confirmPermanentIds.length} documents and their annotations will be permanently deleted from local storage.`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmPermanentIds(null)}
                className="h-10 rounded-xl border border-[var(--dv-border)] px-4 text-sm text-[var(--dv-text-muted)] hover:text-[var(--dv-text)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  confirmPermanentIds.forEach((id) => onPermanentDeleteDoc(id));
                  setConfirmPermanentIds(null);
                  setSelectedIds(new Set());
                  setMultiSelectMode(false);
                }}
                className="h-10 rounded-xl bg-rose-600 px-5 text-sm font-medium text-white hover:bg-rose-700"
              >
                Delete Forever
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
