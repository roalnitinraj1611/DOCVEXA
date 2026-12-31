import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  FileImage,
  FilePlus2,
  FolderOpen,
  Layers,
  RotateCw,
  Scissors,
  Search,
  Star,
  Stamp,
  Minimize2,
} from 'lucide-react';
import {
  DocCategory,
  DocumentRecord,
  LibraryFilter,
  ReadingSessionRecord,
  ToolId,
  ViewRoute,
} from '../types/docvexa';
import {
  CATEGORY_LABELS,
  computeReadingStreak,
  formatBytes,
  formatDuration,
  formatRelativeDate,
} from '../lib/format';
import { ASSET_COVERS } from '../lib/sampleLibrary';
import { DocCover } from './DocCover';

interface HomeViewProps {
  documents: DocumentRecord[];
  sessions: ReadingSessionRecord[];
  onOpenDoc: (doc: DocumentRecord) => void;
  onNavigate: (route: ViewRoute, filter?: LibraryFilter) => void;
  onOpenTool: (tool: ToolId) => void;
  onTriggerImportFiles: () => void;
  onTriggerImportFolder: () => void;
  onToggleFavorite: (doc: DocumentRecord) => void;
  onGlobalSearch: (query: string) => void;
}

const QUICK_TOOLS: Array<{ id: ToolId; title: string; subtitle: string; icon: typeof Layers }> = [
  { id: 'merge', title: 'Merge PDFs', subtitle: 'Combine packets', icon: Layers },
  { id: 'split', title: 'Split Pages', subtitle: 'Single or ranges', icon: Scissors },
  { id: 'compress', title: 'Compress', subtitle: 'Trim file size', icon: Minimize2 },
  { id: 'rotate', title: 'Rotate', subtitle: 'Fix orientation', icon: RotateCw },
  { id: 'images_to_pdf', title: 'Images to PDF', subtitle: 'Bundle scans', icon: FileImage },
  { id: 'watermark', title: 'Watermark', subtitle: 'Stamp drafts', icon: Stamp },
];

export function HomeView({
  documents,
  sessions,
  onOpenDoc,
  onNavigate,
  onOpenTool,
  onTriggerImportFiles,
  onTriggerImportFolder,
  onToggleFavorite,
  onGlobalSearch,
}: HomeViewProps) {
  const [searchText, setSearchText] = useState('');
  const [heroErr, setHeroErr] = useState(false);

  const activeDocs = useMemo(() => documents.filter((d) => !d.deletedAt), [documents]);

  const stats = useMemo(() => {
    const totalBytes = activeDocs.reduce((acc, d) => acc + d.size, 0);
    const totalSec = sessions.reduce((acc, s) => acc + s.durationSec, 0);
    const streak = computeReadingStreak(sessions.map((s) => s.startedAt));
    return {
      totalDocs: activeDocs.length,
      totalBytes,
      totalSec,
      streak,
      favorites: activeDocs.filter((d) => d.isFavorite).length,
    };
  }, [activeDocs, sessions]);

  const continueReading = useMemo(() => {
    return [...activeDocs]
      .filter((d) => d.lastOpenedAt)
      .sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0))[0] ?? activeDocs[0];
  }, [activeDocs]);

  const recentlyOpened = useMemo(
    () =>
      [...activeDocs]
        .filter((d) => d.lastOpenedAt)
        .sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0))
        .slice(0, 4),
    [activeDocs]
  );

  const recentlyAdded = useMemo(
    () => [...activeDocs].sort((a, b) => b.addedAt - a.addedAt).slice(0, 4),
    [activeDocs]
  );

  const favorites = useMemo(() => activeDocs.filter((d) => d.isFavorite).slice(0, 4), [activeDocs]);

  const categoryCounts = useMemo(() => {
    const order: DocCategory[] = ['pdf', 'epub', 'word', 'excel', 'ppt', 'image', 'text'];
    return order.map((cat) => ({
      cat,
      label: CATEGORY_LABELS[cat],
      count: activeDocs.filter((d) => d.category === cat).length,
    }));
  }, [activeDocs]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onGlobalSearch(searchText.trim());
  };

  return (
    <div className="space-y-10 pb-10">
      {/* Editorial Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] dark:bg-[#0B0E0D]">
        {!heroErr && (
          <img
            src={ASSET_COVERS.library}
            alt="Quiet private reading library"
            referrerPolicy="no-referrer"
            onError={() => setHeroErr(true)}
            className="absolute inset-0 h-full w-full object-cover opacity-15 transition-opacity dark:opacity-55"
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#FBFBF8]/95 via-[#F6F5F1]/90 to-[#F6F5F1]/55 dark:from-[#0B0E0D]/95 dark:via-[#0B0E0D]/78 dark:to-[#0B0E0D]/30" />

        <div className="relative flex flex-col gap-5 p-5 sm:p-8 xl:flex-row xl:items-end xl:justify-between xl:p-10">
          <div className="min-w-0 flex-1 max-w-xl space-y-4">
            <p className="text-xs font-medium tracking-wider text-[var(--dv-gold)]">
              Read · Manage · Organize · Create
            </p>
            <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight text-[var(--dv-text)] [text-wrap:balance] sm:text-4xl dark:text-white">
              Your private offline reading room
            </h1>
            <p className="text-sm leading-relaxed text-[var(--dv-text-muted)] sm:text-base dark:text-white/75">
              Open PDFs, EPUB books, Office files, and notes directly on your device. Annotate safely and transform documents with zero cloud uploads.
            </p>

            {/* Search bar */}
            <form onSubmit={handleSearchSubmit} className="flex flex-col gap-2.5 pt-1 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dv-text-muted)] dark:text-white/50" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search titles, authors, or formats..."
                  className="h-11 w-full rounded-xl border border-[var(--dv-border-strong)] bg-[var(--dv-surface)]/95 pl-10 pr-4 text-sm text-[var(--dv-text)] placeholder:text-[var(--dv-text-muted)] backdrop-blur-sm focus:border-[var(--dv-accent)] focus:outline-none dark:border-white/15 dark:bg-black/45 dark:text-white dark:placeholder:text-white/45 dark:focus:border-[#10B981]"
                />
              </div>
              <button
                type="submit"
                className="h-11 shrink-0 whitespace-nowrap rounded-xl bg-[var(--dv-accent)] px-5 text-sm font-medium text-white transition-colors hover:bg-[var(--dv-accent-hover)] dark:text-[#041C14]"
              >
                Search Library
              </button>
            </form>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onTriggerImportFiles}
              className="flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-[var(--dv-border-strong)] bg-[var(--dv-surface)]/90 px-4 text-sm font-medium text-[var(--dv-text)] backdrop-blur-sm transition-colors hover:bg-[var(--dv-surface-alt)] dark:border-white/20 dark:bg-white/10 dark:text-white dark:hover:bg-white/18"
            >
              <FilePlus2 className="h-4 w-4 shrink-0" />
              Import Files
            </button>
            <button
              type="button"
              onClick={onTriggerImportFolder}
              className="flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)]/90 px-4 text-sm font-medium text-[var(--dv-text)] backdrop-blur-sm transition-colors hover:border-[var(--dv-border-strong)] dark:border-white/15 dark:bg-black/35 dark:text-white/90 dark:hover:bg-white/10"
            >
              <FolderOpen className="h-4 w-4 shrink-0" />
              Scan Folder
            </button>
          </div>
        </div>
      </section>

      {/* Real Database Metrics Strip — full width, hairline divided, zero pill soup */}
      <section className="grid grid-cols-2 divide-y divide-[var(--dv-border)] rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="p-5">
          <p className="text-xs text-[var(--dv-text-muted)]">Total documents</p>
          <p className="mt-1.5 font-mono-num text-2xl font-semibold text-[var(--dv-text)]">
            {stats.totalDocs}
          </p>
        </div>
        <div className="border-l border-[var(--dv-border)] p-5 sm:border-l-0">
          <p className="text-xs text-[var(--dv-text-muted)]">Local storage</p>
          <p className="mt-1.5 font-mono-num text-2xl font-semibold text-[var(--dv-text)]">
            {formatBytes(stats.totalBytes)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[var(--dv-text-muted)]">Reading time</p>
          <p className="mt-1.5 font-mono-num text-2xl font-semibold text-[var(--dv-text)]">
            {formatDuration(stats.totalSec)}
          </p>
        </div>
        <div className="border-l border-[var(--dv-border)] p-5 sm:border-l-0">
          <p className="text-xs text-[var(--dv-text-muted)]">Current streak</p>
          <p className="mt-1.5 font-mono-num text-2xl font-semibold text-[var(--dv-gold)]">
            {stats.streak} {stats.streak === 1 ? 'day' : 'days'}
          </p>
        </div>
      </section>

      {/* Continue Reading + Quick Tools split */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
        <section className="flex flex-col lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 className="font-display text-xl font-semibold text-[var(--dv-text)]">
              Continue Reading
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('library', 'recent_opened')}
              className="flex items-center gap-1 whitespace-nowrap text-xs font-medium text-[var(--dv-accent)] hover:underline"
            >
              View history <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {continueReading ? (
            <div className="group flex flex-1 flex-col gap-5 rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-5 transition-colors hover:border-[var(--dv-border-strong)] sm:flex-row">
              <button
                type="button"
                onClick={() => onOpenDoc(continueReading)}
                className="h-44 w-full shrink-0 overflow-hidden rounded-xl text-left sm:h-auto sm:w-36"
              >
                <DocCover doc={continueReading} className="h-full w-full" />
              </button>
              <div className="flex min-w-0 flex-1 flex-col justify-between gap-4">
                <div>
                  <p className="text-xs text-[var(--dv-text-muted)]">
                    {CATEGORY_LABELS[continueReading.category]} ·{' '}
                    {continueReading.pageCount}{' '}
                    {continueReading.category === 'epub' ? 'chapters' : 'pages'} ·{' '}
                    {formatBytes(continueReading.size)}
                  </p>
                  <h3 className="mt-2 font-display text-2xl font-semibold leading-snug text-[var(--dv-text)] line-clamp-2">
                    {continueReading.title}
                  </h3>
                  {continueReading.author && (
                    <p className="mt-1 text-sm text-[var(--dv-text-muted)]">
                      {continueReading.author}
                    </p>
                  )}
                  <p className="mt-3 text-xs text-[var(--dv-text-muted)]">
                    Last opened {formatRelativeDate(continueReading.lastOpenedAt)}
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs text-[var(--dv-text-muted)]">
                      <span>
                        {continueReading.category === 'epub'
                          ? `Chapter ${(continueReading.currentChapter ?? 0) + 1} of ${continueReading.pageCount}`
                          : `Page ${continueReading.currentPage} of ${continueReading.pageCount}`}
                      </span>
                      <span className="font-mono-num">
                        {Math.round((continueReading.scrollProgress || 0) * 100)}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--dv-surface-alt)]">
                      <div
                        className="h-full rounded-full bg-[var(--dv-accent)]"
                        style={{
                          width: `${Math.max(4, Math.min(100, Math.round((continueReading.scrollProgress || 0) * 100)))}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenDoc(continueReading)}
                      className="flex h-10 items-center gap-2 whitespace-nowrap rounded-xl bg-[var(--dv-accent)] px-5 text-sm font-medium text-white transition-colors hover:bg-[var(--dv-accent-hover)] dark:text-[#041C14]"
                    >
                      <BookOpen className="h-4 w-4" />
                      Resume Reading
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(continueReading)}
                      aria-label={continueReading.isFavorite ? 'Remove favorite' : 'Add to favorites'}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--dv-border)] text-[var(--dv-text-muted)] transition-colors hover:border-[var(--dv-gold)] hover:text-[var(--dv-gold)]"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          continueReading.isFavorite
                            ? 'fill-[var(--dv-gold)] text-[var(--dv-gold)]'
                            : ''
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--dv-border-strong)] bg-[var(--dv-surface)] p-10 text-center">
              <p className="font-display text-lg text-[var(--dv-text)]">No documents yet</p>
              <p className="mt-1 text-sm text-[var(--dv-text-muted)]">
                Import a PDF, EPUB, Office file, or folder to start reading offline.
              </p>
              <button
                type="button"
                onClick={onTriggerImportFiles}
                className="mt-5 h-10 rounded-xl bg-[var(--dv-accent)] px-5 text-sm font-medium text-white dark:text-[#041C14]"
              >
                Import First Document
              </button>
            </div>
          )}
        </section>

        {/* Quick PDF Tools */}
        <section className="flex flex-col lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 className="font-display text-xl font-semibold text-[var(--dv-text)]">
              Quick PDF Tools
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('tools')}
              className="flex items-center gap-1 whitespace-nowrap text-xs font-medium text-[var(--dv-accent)] hover:underline"
            >
              All 17 tools <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid flex-1 grid-cols-2 gap-3">
            {QUICK_TOOLS.map(({ id, title, subtitle, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onOpenTool(id)}
                className="flex flex-col items-start justify-between rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-4 text-left transition-colors hover:border-[var(--dv-accent)]"
              >
                <Icon className="h-5 w-5 text-[var(--dv-accent)]" />
                <div className="mt-3">
                  <p className="text-sm font-semibold text-[var(--dv-text)]">{title}</p>
                  <p className="text-xs text-[var(--dv-text-muted)]">{subtitle}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Document Categories Strip */}
      <section>
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="font-display text-xl font-semibold text-[var(--dv-text)]">
            Browse by Format
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('library', 'all')}
            className="flex items-center gap-1 whitespace-nowrap text-xs font-medium text-[var(--dv-accent)] hover:underline"
          >
            Open library <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {categoryCounts.map((item) => (
            <button
              key={item.cat}
              type="button"
              onClick={() => onNavigate('library', item.cat)}
              className="flex items-baseline justify-between rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface)] px-4 py-3.5 text-left transition-colors hover:border-[var(--dv-accent)]"
            >
              <span className="text-sm font-medium text-[var(--dv-text)]">{item.label}</span>
              <span className="font-mono-num text-sm text-[var(--dv-text-muted)]">
                {item.count}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Recently Opened */}
      {recentlyOpened.length > 0 && (
        <section>
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 className="font-display text-xl font-semibold text-[var(--dv-text)]">
              Recently Opened
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('library', 'recent_opened')}
              className="text-xs font-medium text-[var(--dv-accent)] hover:underline"
            >
              See all
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {recentlyOpened.map((doc) => (
              <div
                key={doc.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] transition-colors hover:border-[var(--dv-border-strong)]"
              >
                <button
                  type="button"
                  onClick={() => onOpenDoc(doc)}
                  className="aspect-[4/3] w-full overflow-hidden text-left"
                >
                  <DocCover doc={doc} className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]" />
                </button>
                <div className="flex flex-1 flex-col justify-between gap-2 p-4">
                  <div>
                    <button
                      type="button"
                      onClick={() => onOpenDoc(doc)}
                      className="line-clamp-1 text-left text-sm font-semibold text-[var(--dv-text)] hover:text-[var(--dv-accent)]"
                    >
                      {doc.title}
                    </button>
                    <p className="mt-1 text-xs text-[var(--dv-text-muted)]">
                      {CATEGORY_LABELS[doc.category]} · {formatBytes(doc.size)} ·{' '}
                      {formatRelativeDate(doc.lastOpenedAt)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Favorites & Recently Added compact rows */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-[var(--dv-text)]">
              Favorites
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('library', 'favorites')}
              className="text-xs font-medium text-[var(--dv-accent)] hover:underline"
            >
              {stats.favorites} saved
            </button>
          </div>
          <div className="divide-y divide-[var(--dv-border)] rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)]">
            {favorites.length === 0 ? (
              <p className="p-6 text-sm text-[var(--dv-text-muted)]">
                Star any document to pin it here for quick offline access.
              </p>
            ) : (
              favorites.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => onOpenDoc(doc)}
                  className="flex w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-[var(--dv-surface-alt)]"
                >
                  <DocCover doc={doc} compact className="h-11 w-9 shrink-0 rounded-md" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[var(--dv-text)]">
                      {doc.title}
                    </p>
                    <p className="text-xs text-[var(--dv-text-muted)]">
                      {CATEGORY_LABELS[doc.category]} · {doc.pageCount}{' '}
                      {doc.category === 'epub' ? 'ch' : 'pages'} · {formatBytes(doc.size)}
                    </p>
                  </div>
                  <Star className="h-4 w-4 shrink-0 fill-[var(--dv-gold)] text-[var(--dv-gold)]" />
                </button>
              ))
            )}
          </div>
        </section>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-[var(--dv-text)]">
              Recently Added
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('library', 'recent_added')}
              className="text-xs font-medium text-[var(--dv-accent)] hover:underline"
            >
              View all
            </button>
          </div>
          <div className="divide-y divide-[var(--dv-border)] rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)]">
            {recentlyAdded.length === 0 ? (
              <p className="p-6 text-sm text-[var(--dv-text-muted)]">
                Added documents will appear here automatically.
              </p>
            ) : (
              recentlyAdded.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => onOpenDoc(doc)}
                  className="flex w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-[var(--dv-surface-alt)]"
                >
                  <DocCover doc={doc} compact className="h-11 w-9 shrink-0 rounded-md" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[var(--dv-text)]">
                      {doc.title}
                    </p>
                    <p className="text-xs text-[var(--dv-text-muted)]">
                      {doc.extension.toUpperCase()} · {formatBytes(doc.size)} · Added{' '}
                      {formatRelativeDate(doc.addedAt)}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
