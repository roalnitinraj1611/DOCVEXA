import { useEffect, useMemo, useRef, useState } from 'react';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Search,
} from 'lucide-react';
import { DocumentRecord } from '../../types/docvexa';
import { formatBytes, triggerDownload } from '../../lib/format';

interface OfficeReaderProps {
  doc: DocumentRecord;
  data: ArrayBuffer;
  onBack: () => void;
  onProgress: (page: number, total: number) => void;
}

interface DocxNode {
  tag: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'table';
  text?: string;
  rows?: string[][];
}

interface SlideData {
  index: number;
  title: string;
  body: string[];
}

export function OfficeReader({ doc, data, onBack, onProgress }: OfficeReaderProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');

  // DOCX state
  const [docxNodes, setDocxNodes] = useState<DocxNode[]>([]);

  // Spreadsheet state
  const [sheets, setSheets] = useState<Array<{ name: string; rows: string[][] }>>([]);
  const [activeSheet, setActiveSheet] = useState(0);

  // PPTX state
  const [slides, setSlides] = useState<SlideData[]>([]);
  const [slideIdx, setSlideIdx] = useState(0);
  const [slideFlipDir, setSlideFlipDir] = useState<'next' | 'prev' | null>(null);
  const [presenting, setPresenting] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const slideSwipeRef = useRef<{ x: number; y: number } | null>(null);

  const ext = doc.extension.toLowerCase();
  const isLegacyBinary = ext === 'doc' || ext === 'ppt';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    (async () => {
      try {
        if (isLegacyBinary) {
          if (active) setLoading(false);
          return;
        }

        if (doc.category === 'word') {
          const result = await mammoth.convertToHtml({ arrayBuffer: data.slice(0) });
          const parsed = new DOMParser().parseFromString(result.value, 'text/html');
          const nodes: DocxNode[] = [];
          Array.from(parsed.body.children).forEach((el) => {
            const tag = el.tagName.toLowerCase();
            if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'p') {
              const t = (el.textContent ?? '').trim();
              if (t) nodes.push({ tag, text: t });
            } else if (tag === 'ul' || tag === 'ol') {
              el.querySelectorAll('li').forEach((li) => {
                const t = (li.textContent ?? '').trim();
                if (t) nodes.push({ tag: 'li', text: t });
              });
            } else if (tag === 'table') {
              const rows: string[][] = [];
              el.querySelectorAll('tr').forEach((tr) => {
                const cells = Array.from(tr.querySelectorAll('th, td')).map((c) =>
                  (c.textContent ?? '').trim()
                );
                if (cells.length) rows.push(cells);
              });
              if (rows.length) nodes.push({ tag: 'table', rows });
            }
          });
          if (active) {
            setDocxNodes(nodes);
            onProgress(1, 1);
            setLoading(false);
          }
          return;
        }

        if (doc.category === 'excel') {
          const wb = XLSX.read(data.slice(0), { type: 'array' });
          const parsedSheets = wb.SheetNames.map((name) => {
            const ws = wb.Sheets[name];
            const matrix = XLSX.utils.sheet_to_json<Array<string | number | boolean | null>>(ws, {
              header: 1,
              defval: '',
            });
            return {
              name,
              rows: matrix.map((r) => r.map((cell) => String(cell ?? ''))),
            };
          });
          if (active) {
            setSheets(parsedSheets);
            setActiveSheet(0);
            onProgress(1, Math.max(1, parsedSheets.length));
            setLoading(false);
          }
          return;
        }

        if (doc.category === 'ppt') {
          const zip = await JSZip.loadAsync(data.slice(0));
          const slidePaths = Object.keys(zip.files)
            .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
            .sort((a, b) => {
              const na = parseInt(a.match(/slide(\d+)/i)?.[1] ?? '0', 10);
              const nb = parseInt(b.match(/slide(\d+)/i)?.[1] ?? '0', 10);
              return na - nb;
            });

          const parsedSlides: SlideData[] = [];
          const parser = new DOMParser();
          for (let i = 0; i < slidePaths.length; i++) {
            const xml = await zip.file(slidePaths[i])!.async('string');
            const xmlDoc = parser.parseFromString(xml, 'application/xml');
            const paragraphs = Array.from(xmlDoc.getElementsByTagNameNS('*', 'p'))
              .map((p) =>
                Array.from(p.getElementsByTagNameNS('*', 't'))
                  .map((t) => t.textContent ?? '')
                  .join('')
                  .trim()
              )
              .filter(Boolean);
            parsedSlides.push({
              index: i + 1,
              title: paragraphs[0] ?? `Slide ${i + 1}`,
              body: paragraphs.slice(1),
            });
          }

          if (active) {
            setSlides(parsedSlides);
            setSlideIdx(0);
            onProgress(1, Math.max(1, parsedSlides.length));
            setLoading(false);
          }
          return;
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to parse Office document.');
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [data, doc.id, doc.category, isLegacyBinary]);

  // Arrow key navigation for PPTX
  useEffect(() => {
    if (doc.category !== 'ppt' || !slides.length) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setSlideIdx((i) => {
          const next = Math.min(slides.length - 1, i + 1);
          onProgress(next + 1, slides.length);
          return next;
        });
      }
      if (e.key === 'ArrowLeft') {
        setSlideIdx((i) => {
          const prev = Math.max(0, i - 1);
          onProgress(prev + 1, slides.length);
          return prev;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doc.category, slides.length, onProgress]);

  const activeSheetData = sheets[activeSheet];
  const filteredRows = useMemo(() => {
    if (!activeSheetData) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeSheetData.rows;
    return activeSheetData.rows.filter((row, idx) =>
      idx === 0 || row.some((c) => c.toLowerCase().includes(q))
    );
  }, [activeSheetData, searchQuery]);

  const colLetter = (index: number) => {
    let s = '';
    let n = index;
    while (n >= 0) {
      s = String.fromCharCode((n % 26) + 65) + s;
      n = Math.floor(n / 26) - 1;
    }
    return s;
  };

  const togglePresent = async () => {
    try {
      if (!document.fullscreenElement && rootRef.current) {
        await rootRef.current.requestFullscreen();
        setPresenting(true);
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
        setPresenting(false);
      }
    } catch {
      setPresenting((v) => !v);
    }
  };

  return (
    <div ref={rootRef} className="flex h-[100dvh] flex-col bg-[var(--dv-canvas)] text-[var(--dv-text)]">
      {/* Header */}
      <header className="flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-[var(--dv-border)] bg-[var(--dv-surface)] px-2.5 py-1.5 sm:px-4 sm:py-2.5">
        <div className="flex min-w-0 shrink items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--dv-border)] hover:border-[var(--dv-accent)] sm:h-9 sm:w-9"
            aria-label="Back to library"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate font-display text-sm font-semibold sm:text-base">{doc.title}</h1>
            <p className="font-mono-num text-[11px] text-[var(--dv-text-muted)]">
              {doc.extension.toUpperCase()} · {formatBytes(doc.size)}
              {doc.category === 'ppt' && slides.length > 0
                ? ` · Slide ${slideIdx + 1} / ${slides.length}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {(doc.category === 'excel' || doc.category === 'word') && !isLegacyBinary && (
            <div className="relative hidden sm:block">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--dv-text-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                className="h-9 w-48 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] pl-8 pr-2.5 text-xs focus:border-[var(--dv-accent)] focus:outline-none"
              />
            </div>
          )}

          {!isLegacyBinary && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(2))))}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--dv-border)] sm:h-9 sm:w-9"
                aria-label="Zoom out"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--dv-border)] sm:h-9 sm:w-9"
                aria-label="Zoom in"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          {doc.category === 'ppt' && slides.length > 0 && (
            <button
              type="button"
              onClick={togglePresent}
              className="flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg border border-[var(--dv-accent)] text-xs font-medium text-[var(--dv-accent)] sm:h-9 sm:w-auto sm:px-3"
              aria-label="Present slides"
            >
              {presenting ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">Present</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => triggerDownload(data, doc.fileName, doc.mimeType)}
            className="flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg border border-[var(--dv-border)] text-xs font-medium hover:border-[var(--dv-accent)] sm:h-9 sm:w-auto sm:px-3"
            aria-label="Export file"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="min-h-0 flex-1 overflow-auto p-2 sm:p-8">
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-[var(--dv-text-muted)]">
            Reading document locally…
          </div>
        ) : isLegacyBinary ? (
          <div className="mx-auto mt-16 max-w-lg rounded-2xl border border-[var(--dv-gold)]/40 bg-[var(--dv-surface)] p-8 text-center">
            <h2 className="font-display text-2xl font-semibold">
              Legacy .{ext.toUpperCase()} Format
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--dv-text-muted)]">
              Binary .{ext} files from older Office suites cannot be safely rendered offline in the browser. Convert to .{ext === 'doc' ? 'docx' : 'pptx'} or PDF for full in-app reading, or download the intact original file below.
            </p>
            <button
              type="button"
              onClick={() => triggerDownload(data, doc.fileName, doc.mimeType)}
              className="mt-6 h-10 rounded-xl bg-[var(--dv-accent)] px-5 text-sm font-medium text-white dark:text-[#041C14]"
            >
              Download Original File
            </button>
          </div>
        ) : error ? (
          <div className="mx-auto mt-16 max-w-md rounded-2xl border border-rose-500/30 bg-[var(--dv-surface)] p-8 text-center">
            <h2 className="font-display text-xl font-semibold">Unable to Open File</h2>
            <p className="mt-2 text-sm text-[var(--dv-text-muted)]">{error}</p>
          </div>
        ) : doc.category === 'word' ? (
          <article
            className="mx-auto max-w-3xl rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-4 sm:rounded-2xl sm:p-12"
            style={{ fontSize: `${zoom * 15}px` }}
          >
            {docxNodes.length === 0 ? (
              <p className="text-sm text-[var(--dv-text-muted)]">No readable text found in this document.</p>
            ) : (
              docxNodes
                .filter((n) => !searchQuery.trim() || JSON.stringify(n).toLowerCase().includes(searchQuery.toLowerCase()))
                .map((node, i) => {
                  if (node.tag === 'h1') {
                    return (
                      <h2 key={i} className="mb-5 font-display text-2xl font-semibold">
                        {node.text}
                      </h2>
                    );
                  }
                  if (node.tag === 'h2' || node.tag === 'h3') {
                    return (
                      <h3 key={i} className="mt-6 mb-3 font-display text-lg font-semibold">
                        {node.text}
                      </h3>
                    );
                  }
                  if (node.tag === 'li') {
                    return (
                      <p key={i} className="mb-1.5 pl-4 leading-relaxed">
                        • {node.text}
                      </p>
                    );
                  }
                  if (node.tag === 'table' && node.rows) {
                    return (
                      <div key={i} className="my-5 overflow-x-auto rounded-lg border border-[var(--dv-border)]">
                        <table className="w-full border-collapse text-left text-sm">
                          <tbody>
                            {node.rows.map((r, rIdx) => (
                              <tr key={rIdx} className="border-b border-[var(--dv-border)] last:border-b-0">
                                {r.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className={`px-3 py-2 ${rIdx === 0 ? 'bg-[var(--dv-surface-alt)] font-semibold' : ''}`}
                                  >
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  }
                  return (
                    <p key={i} className="mb-4 leading-relaxed">
                      {node.text}
                    </p>
                  );
                })
            )}
          </article>
        ) : doc.category === 'excel' ? (
          <div className="flex h-full flex-col gap-3">
            {sheets.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {sheets.map((s, idx) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => {
                      setActiveSheet(idx);
                      onProgress(idx + 1, sheets.length);
                    }}
                    className={`h-9 shrink-0 rounded-lg border px-3.5 text-xs font-medium ${
                      activeSheet === idx
                        ? 'border-[var(--dv-accent)] bg-[var(--dv-accent-soft)] text-[var(--dv-accent)]'
                        : 'border-[var(--dv-border)] bg-[var(--dv-surface)] text-[var(--dv-text-muted)]'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-auto rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)]">
              {filteredRows.length === 0 ? (
                <p className="p-8 text-sm text-[var(--dv-text-muted)]">No matching rows found.</p>
              ) : (
                <table
                  className="w-full border-collapse text-left font-mono-num"
                  style={{ fontSize: `${Math.round(zoom * 12.5)}px` }}
                >
                  <thead className="sticky top-0 z-10 bg-[var(--dv-surface-alt)]">
                    <tr>
                      <th className="w-12 border-b border-r border-[var(--dv-border)] px-2 py-2 text-center text-[11px] text-[var(--dv-text-muted)]">
                        #
                      </th>
                      {Array.from({ length: filteredRows.reduce((m, r) => Math.max(m, r.length), 1) }).map((_, cIdx) => (
                        <th
                          key={cIdx}
                          className="border-b border-r border-[var(--dv-border)] px-3 py-2 text-[11px] font-medium text-[var(--dv-text-muted)]"
                        >
                          {colLetter(cIdx)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className={
                          rIdx === 0
                            ? 'bg-[var(--dv-surface-alt)]/55 font-semibold'
                            : 'hover:bg-[var(--dv-accent-soft)]'
                        }
                      >
                        <td className="border-b border-r border-[var(--dv-border)] bg-[var(--dv-surface-alt)]/40 px-2 py-2 text-center text-[11px] text-[var(--dv-text-muted)]">
                          {rIdx + 1}
                        </td>
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className="whitespace-nowrap border-b border-r border-[var(--dv-border)] px-3 py-2 text-[var(--dv-text)]"
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        ) : doc.category === 'ppt' ? (
          <div className="mx-auto flex h-full max-w-6xl flex-col gap-5 lg:flex-row">
            {/* Thumbnails */}
            <aside className="flex shrink-0 gap-2 overflow-x-auto lg:w-52 lg:flex-col lg:overflow-y-auto">
              {slides.map((s, idx) => (
                <button
                  key={s.index}
                  type="button"
                  onClick={() => {
                    setSlideIdx(idx);
                    onProgress(idx + 1, slides.length);
                  }}
                  className={`flex shrink-0 flex-col items-start rounded-xl border p-3 text-left transition-colors lg:w-full ${
                    slideIdx === idx
                      ? 'border-[var(--dv-accent)] bg-[var(--dv-accent-soft)]'
                      : 'border-[var(--dv-border)] bg-[var(--dv-surface)]'
                  }`}
                >
                  <span className="font-mono-num text-[10px] text-[var(--dv-text-muted)]">
                    Slide {s.index}
                  </span>
                  <span className="mt-1 line-clamp-2 max-w-[160px] text-xs font-medium text-[var(--dv-text)]">
                    {s.title}
                  </span>
                </button>
              ))}
            </aside>

            {/* Active Slide */}
            <div className="dv-book-stage flex min-h-0 flex-1 flex-col justify-between gap-4">
              {slides[slideIdx] && (
                <div
                  key={slideIdx}
                  className={`flex aspect-[16/9] w-full select-none flex-col justify-center rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-5 shadow-lg touch-pan-y sm:rounded-2xl sm:p-14 ${
                    slideFlipDir === 'next' ? 'dv-page-flip-next' : slideFlipDir === 'prev' ? 'dv-page-flip-prev' : ''
                  }`}
                  style={{ fontSize: `${zoom * 16}px` }}
                  onTouchStart={(e) => {
                    if (e.touches.length !== 1) return;
                    slideSwipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
                  }}
                  onTouchEnd={(e) => {
                    const start = slideSwipeRef.current;
                    slideSwipeRef.current = null;
                    if (!start) return;
                    const end = e.changedTouches[0];
                    if (!end) return;
                    const dx = end.clientX - start.x;
                    const dy = end.clientY - start.y;
                    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.25) {
                      if (dx < 0 && slideIdx < slides.length - 1) {
                        const next = slideIdx + 1;
                        setSlideFlipDir('next');
                        setSlideIdx(next);
                        onProgress(next + 1, slides.length);
                      } else if (dx > 0 && slideIdx > 0) {
                        const prev = slideIdx - 1;
                        setSlideFlipDir('prev');
                        setSlideIdx(prev);
                        onProgress(prev + 1, slides.length);
                      }
                    }
                  }}
                  onPointerDown={(e) => {
                    if (e.pointerType !== 'mouse' || e.button !== 0) return;
                    slideSwipeRef.current = { x: e.clientX, y: e.clientY };
                  }}
                  onPointerUp={(e) => {
                    if (e.pointerType !== 'mouse') return;
                    const start = slideSwipeRef.current;
                    slideSwipeRef.current = null;
                    if (!start) return;
                    const dx = e.clientX - start.x;
                    const dy = e.clientY - start.y;
                    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3) {
                      if (dx < 0 && slideIdx < slides.length - 1) {
                        const next = slideIdx + 1;
                        setSlideFlipDir('next');
                        setSlideIdx(next);
                        onProgress(next + 1, slides.length);
                      } else if (dx > 0 && slideIdx > 0) {
                        const prev = slideIdx - 1;
                        setSlideFlipDir('prev');
                        setSlideIdx(prev);
                        onProgress(prev + 1, slides.length);
                      }
                    }
                  }}
                >
                  <p className="font-mono-num text-xs text-[var(--dv-accent)]">
                    Slide {slides[slideIdx].index} of {slides.length}
                  </p>
                  <h2 className="mt-2 font-display text-2xl font-semibold leading-tight sm:mt-3 sm:text-4xl">
                    {slides[slideIdx].title}
                  </h2>
                  {slides[slideIdx].body.length > 0 && (
                    <ul className="mt-6 space-y-2.5 text-[var(--dv-text-muted)]">
                      {slides[slideIdx].body.map((line, i) => (
                        <li key={i} className="leading-relaxed">
                          • {line}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex items-center justify-center gap-4">
                <button
                  type="button"
                  disabled={slideIdx <= 0}
                  onClick={() => {
                    const prev = Math.max(0, slideIdx - 1);
                    setSlideFlipDir('prev');
                    setSlideIdx(prev);
                    onProgress(prev + 1, slides.length);
                  }}
                  className="flex h-10 items-center gap-1.5 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface)] px-4 text-sm disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" /> Previous
                </button>
                <span className="font-mono-num text-xs text-[var(--dv-text-muted)]">
                  {slideIdx + 1} / {slides.length}
                </span>
                <button
                  type="button"
                  disabled={slideIdx >= slides.length - 1}
                  onClick={() => {
                    const next = Math.min(slides.length - 1, slideIdx + 1);
                    setSlideFlipDir('next');
                    setSlideIdx(next);
                    onProgress(next + 1, slides.length);
                  }}
                  className="flex h-10 items-center gap-1.5 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface)] px-4 text-sm disabled:opacity-35"
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
