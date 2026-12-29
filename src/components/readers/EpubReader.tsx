import { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  ArrowLeft,
  Bookmark,
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  List,
  MoreVertical,
  Search,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AppSettings,
  BookmarkRecord,
  DocumentRecord,
  ReaderTheme,
} from '../../types/docvexa';
import { makeId } from '../../lib/format';
import { isTtsSupported, speakText, stopSpeaking } from '../../lib/tts';
import { useWakeLock } from '../../hooks/useWakeLock';

interface EpubReaderProps {
  doc: DocumentRecord;
  data: ArrayBuffer;
  bookmarks: BookmarkRecord[];
  settings: AppSettings;
  onBack: () => void;
  onProgress: (chapterIndex: number, totalChapters: number) => void;
  onAddBookmark: (bm: BookmarkRecord) => void;
  onDeleteBookmark: (id: string) => void;
  onUpdateSettings: (next: AppSettings) => void;
}

interface ParsedBlock {
  tag: 'h1' | 'h2' | 'h3' | 'p' | 'blockquote' | 'li';
  text: string;
}

interface ParsedChapter {
  id: string;
  title: string;
  blocks: ParsedBlock[];
  plainText: string;
}

function resolveZipPath(baseDir: string, href: string): string {
  const cleanHref = href.split('#')[0];
  if (!baseDir) return cleanHref.replace(/^\/+/, '');
  const parts = (baseDir + cleanHref).split('/');
  const out: string[] = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') out.pop();
    else out.push(p);
  }
  return out.join('/');
}

function extractSafeBlocks(xhtml: string): { title?: string; blocks: ParsedBlock[]; plainText: string } {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(xhtml, 'text/html');
  const title = parsed.querySelector('h1, h2, title')?.textContent?.trim();
  const body = parsed.body;
  const blocks: ParsedBlock[] = [];

  if (body) {
    const nodes = body.querySelectorAll('h1, h2, h3, p, blockquote, li');
    nodes.forEach((node) => {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!text) return;
      const tagName = node.tagName.toLowerCase();
      if (tagName === 'h1' || tagName === 'h2' || tagName === 'h3' || tagName === 'blockquote' || tagName === 'li') {
        blocks.push({ tag: tagName, text });
      } else {
        blocks.push({ tag: 'p', text });
      }
    });
  }
  if (blocks.length === 0 && body?.textContent?.trim()) {
    blocks.push({ tag: 'p', text: body.textContent.replace(/\s+/g, ' ').trim() });
  }
  return { title, blocks, plainText: blocks.map((b) => b.text).join(' ') };
}

export function EpubReader({
  doc,
  data,
  bookmarks,
  settings,
  onBack,
  onProgress,
  onAddBookmark,
  onDeleteBookmark,
  onUpdateSettings,
}: EpubReaderProps) {
  const [chapters, setChapters] = useState<ParsedChapter[]>([]);
  const [chapterIdx, setChapterIdx] = useState(doc.currentChapter ?? 0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState<'none' | 'toc' | 'typography' | 'search'>('none');
  const [theme, setTheme] = useState<ReaderTheme>(settings.defaultReaderTheme);
  const [searchQuery, setSearchQuery] = useState('');
  const [chromeVisible, setChromeVisible] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [flipDir, setFlipDir] = useState<'next' | 'prev' | null>(null);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const wakeLock = useWakeLock();
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipedRef = useRef(false);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  useEffect(() => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
    }
  }, [chapterIdx]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const zip = await JSZip.loadAsync(data.slice(0));
        if (zip.file('META-INF/encryption.xml')) {
          const encXml = await zip.file('META-INF/encryption.xml')!.async('string');
          if (/EncryptedData/i.test(encXml) && !/font-odttf|deobfuscation/i.test(encXml)) {
            throw new Error('This EPUB appears to be DRM-protected. DOCVEXA only opens authorized DRM-free books.');
          }
        }

        const containerXml = await zip.file('META-INF/container.xml')?.async('string');
        const parser = new DOMParser();
        let opfPath = '';
        if (containerXml) {
          const cDoc = parser.parseFromString(containerXml, 'application/xml');
          opfPath = cDoc.querySelector('rootfile')?.getAttribute('full-path') ?? '';
        }
        if (!opfPath) {
          opfPath = Object.keys(zip.files).find((k) => k.endsWith('.opf')) ?? '';
        }
        if (!opfPath || !zip.file(opfPath)) {
          throw new Error('Missing package manifest (.opf) in this EPUB archive.');
        }

        const baseDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
        const opfStr = await zip.file(opfPath)!.async('string');
        const opfDoc = parser.parseFromString(opfStr, 'application/xml');

        const manifest = new Map<string, string>();
        opfDoc.querySelectorAll('manifest > item').forEach((item) => {
          const id = item.getAttribute('id');
          const href = item.getAttribute('href');
          if (id && href) manifest.set(id, href);
        });

        const spineIds = Array.from(opfDoc.querySelectorAll('spine > itemref'))
          .map((el) => el.getAttribute('idref') ?? '')
          .filter(Boolean);

        // Try extracting readable titles from toc.ncx
        const ncxTitles = new Map<string, string>();
        const ncxEntry = Array.from(manifest.entries()).find(([, h]) => h.toLowerCase().endsWith('.ncx'));
        if (ncxEntry) {
          const ncxFile = zip.file(resolveZipPath(baseDir, ncxEntry[1]));
          if (ncxFile) {
            const ncxXml = await ncxFile.async('string');
            const ncxDoc = parser.parseFromString(ncxXml, 'application/xml');
            ncxDoc.querySelectorAll('navPoint').forEach((np) => {
              const label = np.querySelector('navLabel > text')?.textContent?.trim();
              const src = np.querySelector('content')?.getAttribute('src')?.split('#')[0];
              if (label && src) ncxTitles.set(src, label);
            });
          }
        }

        const loaded: ParsedChapter[] = [];
        for (const id of spineIds) {
          const href = manifest.get(id);
          if (!href) continue;
          const fullPath = resolveZipPath(baseDir, href);
          const file = zip.file(fullPath);
          if (!file) continue;
          const raw = await file.async('string');
          const extracted = extractSafeBlocks(raw);
          if (!extracted.blocks.length) continue;
          loaded.push({
            id,
            title: ncxTitles.get(href) || extracted.title || `Chapter ${loaded.length + 1}`,
            blocks: extracted.blocks,
            plainText: extracted.plainText,
          });
        }

        if (!loaded.length) {
          throw new Error('No readable chapters were found inside this EPUB.');
        }

        if (active) {
          setChapters(loaded);
          const safeIdx = Math.min(Math.max(0, doc.currentChapter ?? 0), loaded.length - 1);
          setChapterIdx(safeIdx);
          setLoading(false);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to parse EPUB book.');
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [data, doc.id]);

  const goChapter = (idx: number) => {
    const safe = Math.max(0, Math.min(chapters.length - 1, idx));
    if (safe !== chapterIdx) {
      setFlipDir(safe > chapterIdx ? 'next' : 'prev');
    }
    setChapterIdx(safe);
    onProgress(safe, chapters.length || 1);
  };

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return chapters
      .map((ch, idx) => {
        const pos = ch.plainText.toLowerCase().indexOf(q);
        if (pos === -1) return null;
        return {
          idx,
          title: ch.title,
          snippet: ch.plainText.slice(Math.max(0, pos - 30), pos + q.length + 70),
        };
      })
      .filter((x): x is { idx: number; title: string; snippet: string } => Boolean(x));
  }, [chapters, searchQuery]);

  const current = chapters[chapterIdx];
  const isBookmarked = bookmarks.some((b) => b.chapterIndex === chapterIdx);

  const paperStyles =
    theme === 'sepia'
      ? { bg: '#F4ECD8', fg: '#3A2E20', muted: '#7A6852', border: '#E0D3B8', accent: '#047857', accentFg: '#FFFFFF', gold: '#9A7532' }
      : theme === 'light'
        ? { bg: '#FAF9F6', fg: '#171C19', muted: '#5B6660', border: '#E3E1D8', accent: '#047857', accentFg: '#FFFFFF', gold: '#9A7532' }
        : { bg: '#0E1311', fg: '#ECEFE9', muted: '#94A29B', border: '#232D28', accent: '#10B981', accentFg: '#041C14', gold: '#C9A96E' };

  return (
    <div
      className="relative flex h-[100dvh] flex-col transition-colors"
      style={{ backgroundColor: paperStyles.bg, color: paperStyles.fg }}
    >
      {chromeVisible && (
        <header
          className="z-20 flex shrink-0 items-center justify-between gap-2 border-b px-2.5 py-1.5 sm:px-4 sm:py-2.5"
          style={{ borderColor: paperStyles.border }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border sm:h-9 sm:w-9"
              style={{ borderColor: paperStyles.border }}
              aria-label="Back to library"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-sm font-semibold sm:text-base">
                {doc.title}
              </h1>
              <p className="font-mono-num text-[10px] sm:text-[11px]" style={{ color: paperStyles.muted }}>
                {chapters.length > 0 ? `Ch ${chapterIdx + 1} / ${chapters.length}` : 'Loading book'}
              </p>
            </div>
          </div>

          <div className="relative flex shrink-0 items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => setDrawerOpen((d) => (d === 'toc' ? 'none' : 'toc'))}
              className="flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg border text-xs font-medium sm:h-9 sm:w-auto sm:px-2.5"
              style={{ borderColor: paperStyles.border }}
              aria-label="Contents"
            >
              <List className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Contents</span>
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen((d) => (d === 'typography' ? 'none' : 'typography'))}
              className="flex h-8 items-center rounded-lg border px-2.5 text-xs font-semibold sm:h-9 sm:px-3"
              style={{ borderColor: paperStyles.border }}
            >
              Aa
            </button>

            {/* Mobile overflow menu so header title never overlaps buttons */}
            <div className="relative sm:hidden">
              <button
                type="button"
                onClick={() => setShowMoreMenu((v) => !v)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border"
                style={{ borderColor: paperStyles.border }}
                aria-label="More reading tools"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
              {showMoreMenu && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setShowMoreMenu(false)} />
                  <div
                    className="absolute right-0 top-10 z-40 w-48 rounded-xl border p-1.5 shadow-2xl"
                    style={{ backgroundColor: paperStyles.bg, borderColor: paperStyles.border }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setDrawerOpen((d) => (d === 'search' ? 'none' : 'search'));
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs"
                    >
                      <Search className="h-4 w-4" />
                      <span>Search Book</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        if (isBookmarked) {
                          const match = bookmarks.find((b) => b.chapterIndex === chapterIdx);
                          if (match) onDeleteBookmark(match.id);
                        } else if (current) {
                          onAddBookmark({
                            id: makeId('bm'),
                            documentId: doc.id,
                            label: current.title,
                            page: chapterIdx + 1,
                            chapterIndex: chapterIdx,
                            createdAt: Date.now(),
                          });
                        }
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs"
                    >
                      {isBookmarked ? (
                        <Bookmark className="h-4 w-4" style={{ fill: paperStyles.gold, color: paperStyles.gold }} />
                      ) : (
                        <BookmarkPlus className="h-4 w-4" />
                      )}
                      <span>{isBookmarked ? 'Remove Bookmark' : 'Bookmark Chapter'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        if (speaking) {
                          stopSpeaking();
                          setSpeaking(false);
                          return;
                        }
                        if (!isTtsSupported() || !current) return;
                        const ok = speakText(current.plainText, {
                          onEnd: () => setSpeaking(false),
                          onError: () => setSpeaking(false),
                        });
                        setSpeaking(ok);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs"
                    >
                      {speaking ? <VolumeX className="h-4 w-4" style={{ color: paperStyles.accent }} /> : <Volume2 className="h-4 w-4" />}
                      <span>{speaking ? 'Stop Read Aloud' : 'Read Chapter Aloud'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        void wakeLock.toggle();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs"
                    >
                      <Lightbulb className="h-4 w-4" style={{ color: wakeLock.active ? paperStyles.gold : undefined }} />
                      <span>{wakeLock.active ? 'Screen Awake: ON' : 'Keep Screen On'}</span>
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Desktop inline controls */}
            <button
              type="button"
              onClick={() => {
                if (speaking) {
                  stopSpeaking();
                  setSpeaking(false);
                  return;
                }
                if (!isTtsSupported() || !current) return;
                const ok = speakText(current.plainText, {
                  onEnd: () => setSpeaking(false),
                  onError: () => setSpeaking(false),
                });
                setSpeaking(ok);
              }}
              className="hidden h-9 w-9 items-center justify-center rounded-lg border sm:flex"
              style={{
                borderColor: speaking ? paperStyles.accent : paperStyles.border,
                color: speaking ? paperStyles.accent : undefined,
              }}
              aria-label={speaking ? 'Stop reading aloud' : 'Read chapter aloud'}
              title={speaking ? 'Stop Read Aloud' : 'Read Aloud (Offline)'}
            >
              {speaking ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => void wakeLock.toggle()}
              className="hidden h-9 w-9 items-center justify-center rounded-lg border sm:flex"
              style={{
                borderColor: wakeLock.active ? paperStyles.gold : paperStyles.border,
                color: wakeLock.active ? paperStyles.gold : undefined,
              }}
              aria-label="Keep screen on"
              title={wakeLock.active ? 'Screen Awake: ON' : 'Keep Screen On'}
            >
              <Lightbulb className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen((d) => (d === 'search' ? 'none' : 'search'))}
              className="hidden h-9 w-9 items-center justify-center rounded-lg border sm:flex"
              style={{ borderColor: paperStyles.border }}
              aria-label="Search book"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (isBookmarked) {
                  const match = bookmarks.find((b) => b.chapterIndex === chapterIdx);
                  if (match) onDeleteBookmark(match.id);
                } else if (current) {
                  onAddBookmark({
                    id: makeId('bm'),
                    documentId: doc.id,
                    label: current.title,
                    page: chapterIdx + 1,
                    chapterIndex: chapterIdx,
                    createdAt: Date.now(),
                  });
                }
              }}
              className="hidden h-9 w-9 items-center justify-center rounded-lg border sm:flex"
              style={{ borderColor: paperStyles.border }}
              aria-label="Bookmark chapter"
            >
              {isBookmarked ? (
                <Bookmark className="h-4 w-4" style={{ fill: paperStyles.gold, color: paperStyles.gold }} />
              ) : (
                <BookmarkPlus className="h-4 w-4" />
              )}
            </button>
          </div>
        </header>
      )}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {drawerOpen !== 'none' && (
          <div
            className="fixed inset-0 z-30 bg-black/50 sm:hidden"
            onClick={() => setDrawerOpen('none')}
          />
        )}
        {drawerOpen !== 'none' && (
          <aside
            className="fixed inset-y-0 left-0 z-40 w-[82vw] max-w-xs shrink-0 overflow-y-auto border-r p-4 shadow-2xl sm:static sm:z-auto sm:w-72 sm:max-w-none sm:shadow-none"
            style={{ backgroundColor: paperStyles.bg, borderColor: paperStyles.border }}
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: paperStyles.muted }}>
                {drawerOpen === 'toc' ? 'Chapters & Bookmarks' : drawerOpen === 'typography' ? 'Reading Style' : 'Search Book'}
              </span>
              <button type="button" onClick={() => setDrawerOpen('none')}>
                <X className="h-4 w-4" />
              </button>
            </div>

            {drawerOpen === 'toc' && (
              <div className="space-y-4">
                <div className="space-y-1">
                  {chapters.map((ch, idx) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => goChapter(idx)}
                      className={`w-full rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                        idx === chapterIdx
                          ? 'font-semibold'
                          : theme === 'dark'
                            ? 'hover:bg-white/10'
                            : 'hover:bg-black/5'
                      }`}
                      style={
                        idx === chapterIdx
                          ? { backgroundColor: `${paperStyles.accent}22`, color: paperStyles.accent }
                          : undefined
                      }
                    >
                      {ch.title}
                    </button>
                  ))}
                </div>
                {bookmarks.length > 0 && (
                  <div className="border-t pt-3" style={{ borderColor: paperStyles.border }}>
                    <p className="mb-2 text-[11px] font-medium" style={{ color: paperStyles.muted }}>
                      Saved Bookmarks
                    </p>
                    {bookmarks.map((bm) => (
                      <div key={bm.id} className="flex items-center justify-between py-1.5 text-xs">
                        <button
                          type="button"
                          onClick={() => goChapter(bm.chapterIndex ?? 0)}
                          className="truncate text-left hover:underline"
                        >
                          {bm.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteBookmark(bm.id)}
                          className="ml-2 opacity-60 hover:opacity-100"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {drawerOpen === 'typography' && (
              <div className="space-y-5 text-xs">
                <div>
                  <p className="mb-2 font-medium" style={{ color: paperStyles.muted }}>Theme</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['dark', 'sepia', 'light'] as ReaderTheme[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => {
                          setTheme(t);
                          onUpdateSettings({ ...settings, defaultReaderTheme: t });
                        }}
                        className={`rounded-lg border py-2 capitalize ${theme === t ? 'font-semibold' : ''}`}
                        style={{
                          borderColor: theme === t ? paperStyles.accent : paperStyles.border,
                          color: theme === t ? paperStyles.accent : undefined,
                        }}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-2 font-medium" style={{ color: paperStyles.muted }}>Typeface</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['serif', 'sans'] as const).map((ff) => (
                      <button
                        key={ff}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, epubFontFamily: ff })}
                        className="rounded-lg border py-2 capitalize"
                        style={{
                          borderColor: settings.epubFontFamily === ff ? paperStyles.accent : paperStyles.border,
                          fontFamily: ff === 'serif' ? 'Fraunces, Georgia, serif' : 'Plus Jakarta Sans, sans-serif',
                        }}
                      >
                        {ff}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block">
                  <div className="mb-1 flex justify-between">
                    <span style={{ color: paperStyles.muted }}>Font size</span>
                    <span className="font-mono-num">{settings.epubFontSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={14}
                    max={28}
                    value={settings.epubFontSize}
                    onChange={(e) => onUpdateSettings({ ...settings, epubFontSize: Number(e.target.value) })}
                    className="w-full accent-[#10b981]"
                  />
                </label>

                <label className="block">
                  <div className="mb-1 flex justify-between">
                    <span style={{ color: paperStyles.muted }}>Line spacing</span>
                    <span className="font-mono-num">{settings.epubLineHeight.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={1.3}
                    max={2.2}
                    step={0.05}
                    value={settings.epubLineHeight}
                    onChange={(e) => onUpdateSettings({ ...settings, epubLineHeight: Number(e.target.value) })}
                    className="w-full accent-[#10b981]"
                  />
                </label>

                <label className="block">
                  <div className="mb-1 flex justify-between">
                    <span style={{ color: paperStyles.muted }}>Margins</span>
                    <span className="font-mono-num">{settings.epubMargin}px</span>
                  </div>
                  <input
                    type="range"
                    min={16}
                    max={80}
                    step={4}
                    value={settings.epubMargin}
                    onChange={(e) => onUpdateSettings({ ...settings, epubMargin: Number(e.target.value) })}
                    className="w-full accent-[#10b981]"
                  />
                </label>
              </div>
            )}

            {drawerOpen === 'search' && (
              <div className="space-y-3">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search inside book..."
                  className="h-9 w-full rounded-lg border bg-transparent px-3 text-xs focus:border-[#10b981] focus:outline-none"
                  style={{ borderColor: paperStyles.border }}
                />
                {searchMatches.map((m) => (
                  <button
                    key={m.idx}
                    type="button"
                    onClick={() => goChapter(m.idx)}
                    className="w-full rounded-lg border p-2.5 text-left text-xs hover:border-[#10b981]"
                    style={{ borderColor: paperStyles.border }}
                  >
                    <p className="font-semibold" style={{ color: paperStyles.accent }}>{m.title}</p>
                    <p className="mt-1 line-clamp-3" style={{ color: paperStyles.muted }}>
                      …{m.snippet}…
                    </p>
                  </button>
                ))}
              </div>
            )}
          </aside>
        )}

        {/* Chapter body (tap anywhere to toggle clean reading mode) */}
        <main
          className="min-h-0 flex-1 overflow-y-auto touch-pan-y"
          onClick={() => {
            if (swipedRef.current) {
              swipedRef.current = false;
              return;
            }
            if (drawerOpen === 'none') setChromeVisible((v) => !v);
          }}
          onTouchStart={(e) => {
            swipedRef.current = false;
            if (drawerOpen !== 'none' || e.touches.length !== 1) return;
            swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
          }}
          onTouchEnd={(e) => {
            const start = swipeStartRef.current;
            swipeStartRef.current = null;
            if (!start || drawerOpen !== 'none' || !chapters.length) return;
            const end = e.changedTouches[0];
            if (!end) return;
            const dx = end.clientX - start.x;
            const dy = end.clientY - start.y;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              swipedRef.current = true;
              if (dx < 0 && chapterIdx < chapters.length - 1) goChapter(chapterIdx + 1);
              if (dx > 0 && chapterIdx > 0) goChapter(chapterIdx - 1);
            }
          }}
          onPointerDown={(e) => {
            if (e.pointerType !== 'mouse' || e.button !== 0 || drawerOpen !== 'none') return;
            swipedRef.current = false;
            swipeStartRef.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={(e) => {
            if (e.pointerType !== 'mouse') return;
            const start = swipeStartRef.current;
            swipeStartRef.current = null;
            if (!start || drawerOpen !== 'none' || !chapters.length) return;
            const dx = e.clientX - start.x;
            const dy = e.clientY - start.y;
            if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              swipedRef.current = true;
              if (dx < 0 && chapterIdx < chapters.length - 1) goChapter(chapterIdx + 1);
              if (dx > 0 && chapterIdx > 0) goChapter(chapterIdx - 1);
            }
          }}
        >
          {loading ? (
            <div className="flex h-full items-center justify-center text-sm" style={{ color: paperStyles.muted }}>
              Unpacking chapters…
            </div>
          ) : error ? (
            <div className="mx-auto mt-16 max-w-md rounded-2xl border border-rose-500/30 p-8 text-center">
              <h2 className="font-display text-xl font-semibold">Unable to Open EPUB</h2>
              <p className="mt-2 text-sm" style={{ color: paperStyles.muted }}>{error}</p>
              <button
                type="button"
                onClick={onBack}
                className="mt-5 h-10 rounded-xl px-5 text-sm font-medium"
                style={{ backgroundColor: paperStyles.accent, color: paperStyles.accentFg }}
              >
                Return to Library
              </button>
            </div>
          ) : current ? (
            <div className="dv-book-stage relative min-h-full w-full">
              <div
                aria-hidden="true"
                className="dv-book-spine-shadow pointer-events-none absolute inset-y-0 left-0 z-10 w-8"
              />
              <article
                key={chapterIdx}
                className={`mx-auto max-w-3xl rounded-xl border border-transparent py-6 sm:my-4 sm:border-black/10 sm:shadow-[0_18px_45px_rgba(0,0,0,0.14)] sm:py-12 dark:sm:border-white/10 dark:sm:shadow-[0_22px_55px_rgba(0,0,0,0.45)] ${
                  flipDir === 'next' ? 'dv-page-flip-next' : flipDir === 'prev' ? 'dv-page-flip-prev' : ''
                }`}
                style={{
                  paddingLeft: `clamp(16px, 4vw, ${settings.epubMargin}px)`,
                  paddingRight: `clamp(16px, 4vw, ${settings.epubMargin}px)`,
                  fontFamily: settings.epubFontFamily === 'serif' ? 'Fraunces, Georgia, serif' : 'Plus Jakarta Sans, sans-serif',
                  fontSize: settings.epubFontSize,
                  lineHeight: settings.epubLineHeight,
                }}
              >
              {current.blocks.map((b, i) => {
                if (b.tag === 'h1') {
                  return (
                    <h2 key={i} className="mb-8 font-display text-3xl font-semibold leading-tight">
                      {b.text}
                    </h2>
                  );
                }
                if (b.tag === 'h2' || b.tag === 'h3') {
                  return (
                    <h3 key={i} className="mt-8 mb-4 font-display text-xl font-semibold">
                      {b.text}
                    </h3>
                  );
                }
                if (b.tag === 'blockquote') {
                  return (
                    <blockquote
                      key={i}
                      className="my-6 rounded-xl border px-5 py-4 italic"
                      style={{ borderColor: paperStyles.border, color: paperStyles.muted }}
                    >
                      {b.text}
                    </blockquote>
                  );
                }
                if (b.tag === 'li') {
                  return (
                    <p key={i} className="mb-2 pl-4">
                      • {b.text}
                    </p>
                  );
                }
                return (
                  <p key={i} className="mb-5">
                    {b.text}
                  </p>
                );
              })}

              {/* Chapter pager */}
              <div
                className="mt-10 flex items-center justify-between border-t pt-5 text-sm sm:mt-14 sm:pt-6"
                style={{ borderColor: paperStyles.border }}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  disabled={chapterIdx <= 0}
                  onClick={() => goChapter(chapterIdx - 1)}
                  className="flex items-center gap-1.5 font-medium disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" /> Previous
                </button>
                <span className="font-mono-num text-xs" style={{ color: paperStyles.muted }}>
                  {Math.round(((chapterIdx + 1) / chapters.length) * 100)}%
                </span>
                <button
                  type="button"
                  disabled={chapterIdx >= chapters.length - 1}
                  onClick={() => goChapter(chapterIdx + 1)}
                  className="flex items-center gap-1.5 font-medium disabled:opacity-35"
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              </article>
            </div>
          ) : null}
        </main>
      </div>

      {!chromeVisible && chapters.length > 0 && (
        <button
          type="button"
          onClick={() => setChromeVisible(true)}
          className="absolute bottom-3 right-3 z-30 rounded-lg bg-black/60 px-2.5 py-1 font-mono-num text-[11px] text-white/90 backdrop-blur-sm"
          aria-label="Show reading controls"
        >
          Ch {chapterIdx + 1} / {chapters.length}
        </button>
      )}

      {chapters.length > 0 && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-40 h-[2px]"
          style={{ backgroundColor: theme === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)' }}
        >
          <div
            className="h-full transition-all duration-200"
            style={{
              width: `${Math.min(100, Math.round(((chapterIdx + 1) / chapters.length) * 100))}%`,
              backgroundColor: paperStyles.accent,
            }}
          />
        </div>
      )}
    </div>
  );
}
