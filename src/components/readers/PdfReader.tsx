import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ArrowLeft,
  Bookmark,
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Circle,
  Columns2,
  Download,
  Eraser,
  Eye,
  Highlighter,
  Lightbulb,
  Maximize2,
  MessageSquare,
  Minimize2,
  Minus,
  MoreVertical,
  MousePointer2,
  Pen,
  Plus,
  Printer,
  Rows2,
  Search,
  Square,
  Strikethrough,
  Sun,
  Trash2,
  Underline,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AnnotationRecord,
  AnnotationTool,
  BookmarkRecord,
  DocumentRecord,
  NormalizedPoint,
  PdfScrollMode,
  ReaderTheme,
} from '../../types/docvexa';
import { closePdfDocument, openPdfDocument } from '../../lib/pdfjsSetup';
import { flattenAnnotationsToPdf } from '../../lib/pdfTools';
import { makeId, sanitizeFileName, triggerDownload } from '../../lib/format';
import { isTtsSupported, speakText, stopSpeaking } from '../../lib/tts';
import { useWakeLock } from '../../hooks/useWakeLock';

interface PdfReaderProps {
  doc: DocumentRecord;
  data: ArrayBuffer;
  bookmarks: BookmarkRecord[];
  annotations: AnnotationRecord[];
  initialTheme: ReaderTheme;
  initialMode: PdfScrollMode;
  onBack: () => void;
  onProgress: (page: number, totalPages: number) => void;
  onAddBookmark: (bm: BookmarkRecord) => void;
  onDeleteBookmark: (id: string) => void;
  onSaveAnnotation: (ann: AnnotationRecord) => void;
  onDeleteAnnotation: (id: string) => void;
  onClearAnnotations: () => void;
  onToast: (tone: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

interface OutlineItem {
  title: string;
  pageNumber: number;
}

interface PdfPageCanvasProps {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  theme: ReaderTheme;
  brightness: number;
  annotations: AnnotationRecord[];
  activeTool: AnnotationTool;
  color: string;
  strokeWidth: number;
  onCreateAnnotation: (ann: AnnotationRecord) => void;
  onDeleteAnnotation: (id: string) => void;
  docId: string;
  lazy?: boolean;
  registerRef?: (pageNumber: number, el: HTMLDivElement | null) => void;
}

const TOOL_COLORS = ['#10b981', '#f59e0b', '#ef4444', '#3b82f6', '#c9a96e', '#111827'];

function PdfPageCanvas({
  pdf,
  pageNumber,
  zoom,
  theme,
  brightness,
  annotations,
  activeTool,
  color,
  strokeWidth,
  onCreateAnnotation,
  onDeleteAnnotation,
  docId,
  lazy = false,
  registerRef,
}: PdfPageCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: Math.round(595 * zoom * 1.5), height: Math.round(842 * zoom * 1.5) });
  const [shouldRender, setShouldRender] = useState(!lazy || pageNumber <= 2);
  const [draftPoints, setDraftPoints] = useState<NormalizedPoint[] | null>(null);
  const [draftRect, setDraftRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [dragOrigin, setDragOrigin] = useState<NormalizedPoint | null>(null);
  const [noteDraft, setNoteDraft] = useState<{ x: number; y: number } | null>(null);
  const [noteText, setNoteText] = useState('');
  const [openNoteId, setOpenNoteId] = useState<string | null>(null);

  useEffect(() => {
    if (!lazy) {
      setShouldRender(true);
      return;
    }
    const node = wrapperRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setShouldRender(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        const isNear = entries.some((entry) => entry.isIntersecting);
        if (isNear) {
          setShouldRender(true);
        }
      },
      { rootMargin: '900px 0px' }
    );
    io.observe(node);
    return () => io.disconnect();
  }, [lazy]);

  useEffect(() => {
    if (!shouldRender) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    (async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;
        const vp = page.getViewport({ scale: zoom * 1.5 });
        const rawDpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const maxSide = Math.max(vp.width, vp.height, 1);
        const dpr = Math.min(rawDpr, 4096 / maxSide);
        const safeDpr = Math.max(1, dpr);
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.max(1, Math.floor(vp.width * safeDpr));
        canvas.height = Math.max(1, Math.floor(vp.height * safeDpr));
        canvas.style.width = `${vp.width}px`;
        canvas.style.height = `${vp.height}px`;
        setSize({ width: vp.width, height: vp.height });

        ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, vp.width, vp.height);

        renderTask = page.render({ canvas, canvasContext: ctx, viewport: vp });
        await renderTask.promise;
      } catch {
        // render cancelled during fast zoom/page jump
      }
    })();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // noop
      }
    };
  }, [pdf, pageNumber, zoom, shouldRender]);

  const toNorm = (e: React.PointerEvent): NormalizedPoint => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const w = rect.width || 1;
    const h = rect.height || 1;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / w)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / h)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activeTool === 'select' || activeTool === 'eraser') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toNorm(e);

    if (activeTool === 'note') {
      setNoteDraft(pt);
      setNoteText('');
      return;
    }

    if (activeTool === 'pen' || activeTool === 'highlighter') {
      setDraftPoints([pt]);
    } else {
      setDragOrigin(pt);
      setDraftRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activeTool === 'pen' || activeTool === 'highlighter') {
      if (!draftPoints) return;
      const pt = toNorm(e);
      setDraftPoints((prev) => (prev ? [...prev, pt] : [pt]));
    } else if (dragOrigin) {
      const pt = toNorm(e);
      const x = Math.min(dragOrigin.x, pt.x);
      const y = Math.min(dragOrigin.y, pt.y);
      const w = Math.abs(pt.x - dragOrigin.x);
      const h = Math.abs(pt.y - dragOrigin.y);
      setDraftRect({ x, y, w, h });
    }
  };

  const handlePointerUp = () => {
    if ((activeTool === 'pen' || activeTool === 'highlighter') && draftPoints && draftPoints.length > 1) {
      onCreateAnnotation({
        id: makeId('ann'),
        documentId: docId,
        page: pageNumber,
        type: activeTool,
        color,
        strokeWidth: activeTool === 'highlighter' ? Math.max(12, strokeWidth * 4) : strokeWidth,
        opacity: activeTool === 'highlighter' ? 0.36 : 0.95,
        points: draftPoints,
        createdAt: Date.now(),
      });
    } else if (
      dragOrigin &&
      draftRect &&
      (draftRect.w > 0.01 || draftRect.h > 0.01) &&
      activeTool !== 'select' &&
      activeTool !== 'eraser' &&
      activeTool !== 'pen' &&
      activeTool !== 'highlighter' &&
      activeTool !== 'note'
    ) {
      onCreateAnnotation({
        id: makeId('ann'),
        documentId: docId,
        page: pageNumber,
        type: activeTool,
        color,
        strokeWidth: activeTool === 'underline' || activeTool === 'strikethrough' ? strokeWidth : Math.max(2, strokeWidth),
        opacity: activeTool === 'underline' || activeTool === 'strikethrough' ? 0.9 : 0.95,
        rect: draftRect,
        createdAt: Date.now(),
      });
    }
    setDraftPoints(null);
    setDraftRect(null);
    setDragOrigin(null);
  };

  const filterStyle = useMemo(() => {
    const b = `brightness(${brightness}%)`;
    if (theme === 'dark') return `invert(0.88) hue-rotate(180deg) ${b}`;
    if (theme === 'sepia') return `sepia(0.32) contrast(0.96) ${b}`;
    return b;
  }, [theme, brightness]);

  const pointsToPath = (pts: NormalizedPoint[]) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x * size.width} ${p.y * size.height}`).join(' ');

  const pageAnns = annotations.filter((a) => a.page === pageNumber);

  const isZoomed = zoom > 1.01;
  return (
    <div
      ref={(el) => {
        wrapperRef.current = el;
        registerRef?.(pageNumber, el);
      }}
      className={`relative mx-auto shrink-0 overflow-hidden rounded-none border-y shadow-md sm:rounded-lg sm:border sm:shadow-xl ${
        theme === 'dark'
          ? 'border-white/10 bg-[#121614]'
          : theme === 'sepia'
            ? 'border-black/15 bg-[#F4ECD8]'
            : 'border-black/10 bg-white sm:border-black/15'
      }`}
      style={{
        width: size.width,
        maxWidth: isZoomed ? 'none' : '100%',
        minHeight: shouldRender ? undefined : Math.min(size.height, 920),
        aspectRatio: shouldRender ? undefined : `${size.width} / ${size.height}`,
      }}
    >
      <canvas
        ref={canvasRef}
        className={isZoomed ? 'block' : 'block max-w-full'}
        style={{ filter: filterStyle, height: 'auto' }}
      />

      {/* Non-destructive annotation overlay */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${size.width} ${size.height}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className={`absolute inset-0 h-full w-full touch-none ${
          activeTool === 'select'
            ? 'pointer-events-none'
            : activeTool === 'eraser'
              ? 'cursor-pointer'
              : activeTool === 'note'
                ? 'cursor-copy'
                : 'cursor-crosshair'
        }`}
      >
        {pageAnns.map((ann) => {
          const eraseProps =
            activeTool === 'eraser'
              ? {
                  style: { cursor: 'pointer', pointerEvents: 'auto' as const },
                  onClick: (ev: React.MouseEvent) => {
                    ev.stopPropagation();
                    onDeleteAnnotation(ann.id);
                  },
                }
              : { style: { pointerEvents: ann.type === 'note' ? ('auto' as const) : ('none' as const) } };

          if ((ann.type === 'pen' || ann.type === 'highlighter') && ann.points) {
            return (
              <path
                key={ann.id}
                d={pointsToPath(ann.points)}
                fill="none"
                stroke={ann.color}
                strokeWidth={ann.strokeWidth}
                strokeOpacity={ann.opacity}
                strokeLinecap="round"
                strokeLinejoin="round"
                {...eraseProps}
              />
            );
          }
          if (ann.type === 'rect' && ann.rect) {
            return (
              <rect
                key={ann.id}
                x={ann.rect.x * size.width}
                y={ann.rect.y * size.height}
                width={ann.rect.w * size.width}
                height={ann.rect.h * size.height}
                fill="transparent"
                stroke={ann.color}
                strokeWidth={ann.strokeWidth}
                strokeOpacity={ann.opacity}
                {...eraseProps}
              />
            );
          }
          if (ann.type === 'circle' && ann.rect) {
            return (
              <ellipse
                key={ann.id}
                cx={(ann.rect.x + ann.rect.w / 2) * size.width}
                cy={(ann.rect.y + ann.rect.h / 2) * size.height}
                rx={(ann.rect.w / 2) * size.width}
                ry={(ann.rect.h / 2) * size.height}
                fill="transparent"
                stroke={ann.color}
                strokeWidth={ann.strokeWidth}
                strokeOpacity={ann.opacity}
                {...eraseProps}
              />
            );
          }
          if ((ann.type === 'underline' || ann.type === 'strikethrough') && ann.rect) {
            const y = (ann.rect.y + ann.rect.h / 2) * size.height;
            return (
              <line
                key={ann.id}
                x1={ann.rect.x * size.width}
                y1={y}
                x2={(ann.rect.x + ann.rect.w) * size.width}
                y2={y}
                stroke={ann.color}
                strokeWidth={Math.max(2, ann.strokeWidth)}
                strokeOpacity={ann.opacity}
                {...eraseProps}
              />
            );
          }
          if (ann.type === 'note' && ann.rect) {
            const nx = ann.rect.x * size.width;
            const ny = ann.rect.y * size.height;
            return (
              <g
                key={ann.id}
                onClick={(ev) => {
                  ev.stopPropagation();
                  if (activeTool === 'eraser') onDeleteAnnotation(ann.id);
                  else setOpenNoteId((prev) => (prev === ann.id ? null : ann.id));
                }}
                style={{ cursor: 'pointer', pointerEvents: 'auto' }}
              >
                <circle cx={nx} cy={ny} r={12} fill={ann.color} stroke="#ffffff" strokeWidth={2} />
                <text
                  x={nx}
                  y={ny + 4}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fill="#ffffff"
                >
                  N
                </text>
              </g>
            );
          }
          return null;
        })}

        {/* Active drawing preview */}
        {draftPoints && draftPoints.length > 1 && (
          <path
            d={pointsToPath(draftPoints)}
            fill="none"
            stroke={color}
            strokeWidth={activeTool === 'highlighter' ? Math.max(12, strokeWidth * 4) : strokeWidth}
            strokeOpacity={activeTool === 'highlighter' ? 0.36 : 0.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {draftRect && activeTool === 'rect' && (
          <rect
            x={draftRect.x * size.width}
            y={draftRect.y * size.height}
            width={draftRect.w * size.width}
            height={draftRect.h * size.height}
            fill="transparent"
            stroke={color}
            strokeWidth={strokeWidth}
          />
        )}
        {draftRect && activeTool === 'circle' && (
          <ellipse
            cx={(draftRect.x + draftRect.w / 2) * size.width}
            cy={(draftRect.y + draftRect.h / 2) * size.height}
            rx={(draftRect.w / 2) * size.width}
            ry={(draftRect.h / 2) * size.height}
            fill="transparent"
            stroke={color}
            strokeWidth={strokeWidth}
          />
        )}
        {draftRect && (activeTool === 'underline' || activeTool === 'strikethrough') && (
          <line
            x1={draftRect.x * size.width}
            y1={(draftRect.y + draftRect.h / 2) * size.height}
            x2={(draftRect.x + draftRect.w) * size.width}
            y2={(draftRect.y + draftRect.h / 2) * size.height}
            stroke={color}
            strokeWidth={Math.max(2, strokeWidth)}
          />
        )}
      </svg>

      {/* Open pinned note popover */}
      {openNoteId && (() => {
        const ann = pageAnns.find((a) => a.id === openNoteId);
        if (!ann || !ann.rect) return null;
        return (
          <div
            className="absolute z-20 w-60 rounded-xl border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] p-3 shadow-2xl"
            style={{
              left: `${Math.min(62, Math.max(4, ann.rect.x * 100))}%`,
              top: `${Math.min(72, Math.max(4, ann.rect.y * 100 + 3))}%`,
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs leading-relaxed text-[var(--dv-text)]">{ann.text}</p>
              <button
                type="button"
                onClick={() => setOpenNoteId(null)}
                className="text-[var(--dv-text-muted)] hover:text-[var(--dv-text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                onDeleteAnnotation(ann.id);
                setOpenNoteId(null);
              }}
              className="mt-2 text-[11px] font-medium text-rose-500 hover:underline"
            >
              Delete note
            </button>
          </div>
        );
      })()}

      {/* Note creation composer */}
      {noteDraft && (
        <div
          className="absolute z-30 w-64 rounded-xl border border-[var(--dv-accent)] bg-[var(--dv-surface)] p-3 shadow-2xl"
          style={{
            left: `${Math.min(58, Math.max(4, noteDraft.x * 100))}%`,
            top: `${Math.min(68, Math.max(4, noteDraft.y * 100))}%`,
          }}
        >
          <textarea
            autoFocus
            rows={3}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Write a margin note..."
            className="w-full resize-none rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] p-2 text-xs text-[var(--dv-text)] focus:outline-none"
          />
          <div className="mt-2 flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setNoteDraft(null)}
              className="rounded-md px-2.5 py-1 text-xs text-[var(--dv-text-muted)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (noteText.trim()) {
                  onCreateAnnotation({
                    id: makeId('ann'),
                    documentId: docId,
                    page: pageNumber,
                    type: 'note',
                    color,
                    strokeWidth: 2,
                    opacity: 1,
                    rect: { x: noteDraft.x, y: noteDraft.y, w: 0.02, h: 0.02 },
                    text: noteText.trim(),
                    createdAt: Date.now(),
                  });
                }
                setNoteDraft(null);
              }}
              className="rounded-md bg-[var(--dv-accent)] px-2.5 py-1 text-xs font-medium text-white dark:text-[#041C14]"
            >
              Pin Note
            </button>
          </div>
        </div>
      )}

      <span className="pointer-events-none absolute bottom-2 right-2.5 rounded bg-black/55 px-2 py-0.5 font-mono-num text-[10px] text-white/85">
        {pageNumber}
      </span>
    </div>
  );
}

export function PdfReader({
  doc,
  data,
  bookmarks,
  annotations,
  initialTheme,
  initialMode,
  onBack,
  onProgress,
  onAddBookmark,
  onDeleteBookmark,
  onSaveAnnotation,
  onDeleteAnnotation,
  onClearAnnotations,
  onToast,
}: PdfReaderProps) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(doc.pageCount || 1);
  const [currentPage, setCurrentPage] = useState(Math.max(1, doc.currentPage || 1));
  const [zoom, setZoom] = useState(1);
  const [mode, setMode] = useState<PdfScrollMode>(initialMode);
  const [theme, setTheme] = useState<ReaderTheme>(initialTheme);
  const [brightness, setBrightness] = useState(100);
  const [drawerTab, setDrawerTab] = useState<'none' | 'thumbs' | 'toc' | 'bookmarks' | 'search'>('none');
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<Array<{ page: number; snippet: string }>>([]);
  const [searching, setSearching] = useState(false);

  // Annotation toolbar state
  const [showAnnotate, setShowAnnotate] = useState(false);
  const [activeTool, setActiveTool] = useState<AnnotationTool>('select');
  const [color, setColor] = useState(TOOL_COLORS[0]);
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [fullscreen, setFullscreen] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [flipDir, setFlipDir] = useState<'next' | 'prev' | null>(null);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const wakeLock = useWakeLock();

  const rootRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipedRef = useRef(false);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  useEffect(() => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
    }
  }, [currentPage]);

  useEffect(() => {
    let active = true;
    let instance: PDFDocumentProxy | null = null;
    setError(null);

    (async () => {
      try {
        instance = await openPdfDocument(data);
        if (!active) {
          await closePdfDocument(instance);
          return;
        }
        setPdf(instance);
        setNumPages(instance.numPages);
        const startPage = Math.min(Math.max(1, doc.currentPage || 1), instance.numPages);
        setCurrentPage(startPage);

        // Extract outline / TOC safely
        try {
          const rawOutline = await instance.getOutline();
          if (rawOutline && rawOutline.length) {
            const pdfInstance = instance;
            const parsed = await Promise.all(
              rawOutline.slice(0, 40).map(async (item): Promise<OutlineItem> => {
                let pageNumber = 1;
                try {
                  if (typeof item.dest === 'string') {
                    const dest = await pdfInstance.getDestination(item.dest);
                    if (dest?.[0]) pageNumber = (await pdfInstance.getPageIndex(dest[0])) + 1;
                  } else if (Array.isArray(item.dest) && item.dest[0]) {
                    pageNumber = (await pdfInstance.getPageIndex(item.dest[0])) + 1;
                  }
                } catch {
                  pageNumber = 1;
                }
                return { title: item.title, pageNumber };
              })
            );
            if (active) setOutline(parsed);
          }
        } catch {
          // outline optional
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to open PDF file.';
        if (active) {
          if (/password/i.test(msg)) {
            setError('This PDF is password-protected. Unlock it with a PDF tool before opening.');
          } else {
            setError(`This PDF could not be rendered (${msg}). The file may be corrupted.`);
          }
        }
      }
    })();

    return () => {
      active = false;
      void closePdfDocument(instance);
    };
  }, [data, doc.id]);

  // Lazy thumbnail rendering when thumbnail drawer opens
  useEffect(() => {
    if (!pdf || drawerTab !== 'thumbs') return;
    let cancelled = false;
    (async () => {
      const limit = Math.min(numPages, 40);
      for (let i = 1; i <= limit; i++) {
        if (cancelled || thumbs[i]) continue;
        try {
          const p = await pdf.getPage(i);
          const vp = p.getViewport({ scale: 0.24 });
          const c = document.createElement('canvas');
          c.width = Math.ceil(vp.width);
          c.height = Math.ceil(vp.height);
          const ctx = c.getContext('2d');
          if (!ctx) continue;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, c.width, c.height);
          await p.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
          if (!cancelled) {
            setThumbs((prev) => ({ ...prev, [i]: c.toDataURL('image/jpeg', 0.72) }));
          }
        } catch {
          // skip failed thumbnail
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdf, drawerTab, numPages]);

  const jumpToPage = useCallback(
    (p: number) => {
      const target = Math.max(1, Math.min(numPages, p));
      if (target !== currentPage) {
        setFlipDir(target > currentPage ? 'next' : 'prev');
      }
      setCurrentPage(target);
      onProgress(target, numPages);
      if (mode === 'vertical') {
        pageRefs.current[target]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [currentPage, numPages, mode, onProgress]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') jumpToPage(currentPage + (mode === 'dual' ? 2 : 1));
      if (e.key === 'ArrowLeft') jumpToPage(currentPage - (mode === 'dual' ? 2 : 1));
      if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))));
      if (e.key === '-') setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))));
      if (e.key.toLowerCase() === 'f') toggleFullscreen();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentPage, mode, jumpToPage]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && rootRef.current) {
        await rootRef.current.requestFullscreen();
        setFullscreen(true);
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
        setFullscreen(false);
      }
    } catch {
      setFullscreen((v) => !v);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdf || !searchQuery.trim()) return;
    setSearching(true);
    setSearchHits([]);
    const q = searchQuery.trim().toLowerCase();
    const hits: Array<{ page: number; snippet: string }> = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      try {
        const p = await pdf.getPage(i);
        const content = await p.getTextContent();
        const text = content.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ');
        const idx = text.toLowerCase().indexOf(q);
        if (idx !== -1) {
          const start = Math.max(0, idx - 32);
          const snippet = text.slice(start, Math.min(text.length, idx + q.length + 48));
          hits.push({ page: i, snippet });
        }
      } catch {
        // skip
      }
    }
    setSearchHits(hits);
    setSearching(false);
  };

  const handleExportFlattened = async () => {
    try {
      const flattened = await flattenAnnotationsToPdf(data, annotations);
      triggerDownload(flattened, `${sanitizeFileName(doc.title)}_annotated.pdf`, 'application/pdf');
      onToast('success', 'Annotated copy exported', 'Original document remains untouched.');
    } catch (err) {
      onToast('error', 'Export failed', err instanceof Error ? err.message : 'Unable to flatten PDF.');
    }
  };

  const handlePrint = () => {
    const blob = new Blob([data.slice(0)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.src = url;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        iframe.remove();
        URL.revokeObjectURL(url);
      }, 60000);
    };
  };

  const handleToggleTts = async () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    if (!isTtsSupported()) {
      onToast('info', 'Read aloud unavailable', 'Your browser does not support offline speech synthesis.');
      return;
    }
    if (!pdf) return;
    try {
      const page = await pdf.getPage(currentPage);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .trim();
      if (!text) {
        onToast('info', 'No selectable text on page', 'Scanned image pages have no embedded text to read aloud.');
        return;
      }
      const started = speakText(text, {
        rate: 1.0,
        onEnd: () => setSpeaking(false),
        onError: () => setSpeaking(false),
      });
      setSpeaking(started);
      if (started) onToast('info', `Reading page ${currentPage} aloud`);
    } catch {
      onToast('error', 'Unable to read page text');
    }
  };

  const handleToggleWakeLock = async () => {
    const res = await wakeLock.toggle();
    if (res === 'on') onToast('success', 'Screen awake enabled', 'Display will stay on while reading.');
    else if (res === 'off') onToast('info', 'Screen awake disabled');
    else onToast('info', 'Wake lock unavailable', 'This browser context does not allow screen lock override.');
  };

  const pagesToDisplay = useMemo(() => {
    if (mode === 'vertical') return Array.from({ length: numPages }, (_, i) => i + 1);
    if (mode === 'dual') {
      const list = [currentPage];
      if (currentPage + 1 <= numPages) list.push(currentPage + 1);
      return list;
    }
    return [currentPage];
  }, [mode, currentPage, numPages]);

  const isBookmarked = bookmarks.some((b) => b.page === currentPage);
  const canvasBg =
    theme === 'dark' ? 'bg-[#0B0E0D]' : theme === 'sepia' ? 'bg-[#EFE6D2]' : 'bg-[#E9E8E3]';

  const isZoomed = zoom > 1.05;
  return (
    <div ref={rootRef} className={`relative flex h-[100dvh] flex-col ${canvasBg}`}>
      {/* Top Reader Toolbar */}
      {chromeVisible && (
        <header className="z-20 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--dv-border)] bg-[var(--dv-surface)] px-2.5 py-1.5 sm:px-4 sm:py-2">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--dv-border)] text-[var(--dv-text)] hover:border-[var(--dv-accent)] sm:h-9 sm:w-9"
              aria-label="Back to library"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-sm font-semibold text-[var(--dv-text)] sm:text-base">
                {doc.title}
              </h1>
              <p className="font-mono-num text-[10px] text-[var(--dv-text-muted)] sm:text-[11px]">
                Page {currentPage} / {numPages}
                {annotations.length > 0 ? ` · ${annotations.length} markups` : ''}
              </p>
            </div>
          </div>

          {/* Center controls (desktop / tablet) */}
          <div className="hidden items-center gap-1.5 sm:flex">
            <button
              type="button"
              onClick={() => jumpToPage(currentPage - (mode === 'dual' ? 2 : 1))}
              disabled={currentPage <= 1}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--dv-border)] text-[var(--dv-text)] disabled:opacity-35"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="number"
              min={1}
              max={numPages}
              value={currentPage}
              onChange={(e) => jumpToPage(Number(e.target.value) || 1)}
              aria-label="Page number"
              className="h-9 w-14 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] text-center font-mono-num text-xs text-[var(--dv-text)]"
            />
            <button
              type="button"
              onClick={() => jumpToPage(currentPage + (mode === 'dual' ? 2 : 1))}
              disabled={currentPage >= numPages}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--dv-border)] text-[var(--dv-text)] disabled:opacity-35"
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <div className="mx-1 h-5 w-px bg-[var(--dv-border)]" />

            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--dv-border)] text-[var(--dv-text)]"
              aria-label="Zoom out"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="h-9 min-w-[52px] rounded-lg border border-[var(--dv-border)] px-2 font-mono-num text-xs text-[var(--dv-text)]"
              title="Reset zoom"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--dv-border)] text-[var(--dv-text)]"
              aria-label="Zoom in"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setMode((m) => (m === 'vertical' ? 'single' : m === 'single' ? 'dual' : 'vertical'))}
              className="hidden h-9 items-center gap-1.5 rounded-lg border border-[var(--dv-border)] px-2.5 text-xs text-[var(--dv-text)] lg:flex"
              title="Switch Vertical / Horizontal / Dual reading mode"
            >
              {mode === 'vertical' ? <Rows2 className="h-3.5 w-3.5" /> : <Columns2 className="h-3.5 w-3.5" />}
              {mode === 'vertical' ? 'Vertical' : mode === 'dual' ? 'Dual' : 'Horizontal'}
            </button>

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'sepia' : t === 'sepia' ? 'light' : 'dark'))}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-[var(--dv-border)] px-2.5 text-xs capitalize text-[var(--dv-text)]"
              title="Switch paper tone"
            >
              <Sun className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">{theme}</span>
            </button>
          </div>

          {/* Right utility controls */}
          <div className="relative flex shrink-0 items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => setShowAnnotate((v) => !v)}
              className={`flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors sm:h-9 sm:w-auto sm:px-3 ${
                showAnnotate
                  ? 'border-[var(--dv-accent)] bg-[var(--dv-accent-soft)] text-[var(--dv-accent)]'
                  : 'border-[var(--dv-border)] text-[var(--dv-text)]'
              }`}
              aria-label="Toggle annotations"
            >
              <Pen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Annotate</span>
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab((t) => (t === 'search' ? 'none' : 'search'))}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--dv-border)] text-[var(--dv-text)] sm:h-9 sm:w-9"
              aria-label="Search text"
            >
              <Search className="h-4 w-4" />
            </button>

            {/* Mobile overflow menu so header title never overlaps icons */}
            <div className="relative sm:hidden">
              <button
                type="button"
                onClick={() => setShowMoreMenu((v) => !v)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--dv-border)] text-[var(--dv-text)]"
                aria-label="More reading tools"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
              {showMoreMenu && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setShowMoreMenu(false)}
                  />
                  <div className="absolute right-0 top-10 z-40 w-48 rounded-xl border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] p-1.5 shadow-2xl">
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        if (isBookmarked) {
                          const match = bookmarks.find((b) => b.page === currentPage);
                          if (match) onDeleteBookmark(match.id);
                        } else {
                          onAddBookmark({
                            id: makeId('bm'),
                            documentId: doc.id,
                            label: `Page ${currentPage}`,
                            page: currentPage,
                            createdAt: Date.now(),
                          });
                        }
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--dv-text)] hover:bg-[var(--dv-surface-alt)]"
                    >
                      {isBookmarked ? (
                        <Bookmark className="h-4 w-4 fill-[var(--dv-gold)] text-[var(--dv-gold)]" />
                      ) : (
                        <BookmarkPlus className="h-4 w-4" />
                      )}
                      <span>{isBookmarked ? 'Remove Bookmark' : 'Add Bookmark'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setTheme((t) => (t === 'dark' ? 'sepia' : t === 'sepia' ? 'light' : 'dark'));
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs capitalize text-[var(--dv-text)] hover:bg-[var(--dv-surface-alt)]"
                    >
                      <Sun className="h-4 w-4" />
                      <span>Paper: {theme}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setDrawerTab((t) => (t === 'thumbs' ? 'none' : 'thumbs'));
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--dv-text)] hover:bg-[var(--dv-surface-alt)]"
                    >
                      <Columns2 className="h-4 w-4" />
                      <span>Pages & Contents</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        void handleToggleTts();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--dv-text)] hover:bg-[var(--dv-surface-alt)]"
                    >
                      {speaking ? <VolumeX className="h-4 w-4 text-[var(--dv-accent)]" /> : <Volume2 className="h-4 w-4" />}
                      <span>{speaking ? 'Stop Read Aloud' : 'Read Page Aloud'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        void handleToggleWakeLock();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--dv-text)] hover:bg-[var(--dv-surface-alt)]"
                    >
                      <Lightbulb className={`h-4 w-4 ${wakeLock.active ? 'text-[var(--dv-gold)]' : ''}`} />
                      <span>{wakeLock.active ? 'Screen Awake: ON' : 'Keep Screen On'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setChromeVisible(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--dv-text)] hover:bg-[var(--dv-surface-alt)]"
                    >
                      <Eye className="h-4 w-4" />
                      <span>Clean Reading Mode</span>
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Desktop / Tablet inline controls */}
            <button
              type="button"
              onClick={() => {
                if (isBookmarked) {
                  const match = bookmarks.find((b) => b.page === currentPage);
                  if (match) onDeleteBookmark(match.id);
                } else {
                  onAddBookmark({
                    id: makeId('bm'),
                    documentId: doc.id,
                    label: `Page ${currentPage}`,
                    page: currentPage,
                    createdAt: Date.now(),
                  });
                }
              }}
              className="hidden h-9 w-9 items-center justify-center rounded-lg border border-[var(--dv-border)] text-[var(--dv-text)] sm:flex"
              aria-label="Toggle bookmark"
            >
              {isBookmarked ? (
                <Bookmark className="h-4 w-4 fill-[var(--dv-gold)] text-[var(--dv-gold)]" />
              ) : (
                <BookmarkPlus className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab((t) => (t === 'thumbs' ? 'none' : 'thumbs'))}
              className="hidden h-9 rounded-lg border border-[var(--dv-border)] px-2.5 text-xs text-[var(--dv-text)] sm:block"
            >
              Pages
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="hidden h-9 w-9 items-center justify-center rounded-lg border border-[var(--dv-border)] text-[var(--dv-text)] sm:flex"
              aria-label="Print PDF"
            >
              <Printer className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleToggleTts}
              className={`hidden h-9 w-9 items-center justify-center rounded-lg border sm:flex ${
                speaking
                  ? 'border-[var(--dv-accent)] bg-[var(--dv-accent-soft)] text-[var(--dv-accent)]'
                  : 'border-[var(--dv-border)] text-[var(--dv-text)]'
              }`}
              aria-label={speaking ? 'Stop reading aloud' : 'Read page aloud'}
              title={speaking ? 'Stop Read Aloud' : 'Read Aloud (Offline)'}
            >
              {speaking ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={handleToggleWakeLock}
              className={`hidden h-9 w-9 items-center justify-center rounded-lg border sm:flex ${
                wakeLock.active
                  ? 'border-[var(--dv-gold)] bg-[var(--dv-gold)]/15 text-[var(--dv-gold)]'
                  : 'border-[var(--dv-border)] text-[var(--dv-text)]'
              }`}
              aria-label="Keep screen awake"
              title={wakeLock.active ? 'Screen Awake: ON' : 'Keep Screen On'}
            >
              <Lightbulb className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="hidden h-9 w-9 items-center justify-center rounded-lg border border-[var(--dv-border)] text-[var(--dv-text)] sm:flex"
              aria-label="Fullscreen"
            >
              {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </header>
      )}

      {/* Optional Annotation Toolbar (single scrollable row on mobile) */}
      {chromeVisible && showAnnotate && (
        <div className="z-20 flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-[var(--dv-border)] bg-[var(--dv-surface)] px-2.5 py-1.5 sm:flex-wrap sm:gap-3 sm:px-4 sm:py-2">
          <div className="flex shrink-0 items-center gap-1">
            {(
              [
                ['select', 'Pointer', MousePointer2],
                ['pen', 'Pen', Pen],
                ['highlighter', 'Highlight', Highlighter],
                ['underline', 'Underline', Underline],
                ['strikethrough', 'Strike', Strikethrough],
                ['rect', 'Box', Square],
                ['circle', 'Circle', Circle],
                ['note', 'Note', MessageSquare],
                ['eraser', 'Erase', Eraser],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTool(id)}
                className={`flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors sm:px-2.5 ${
                  activeTool === id
                    ? 'bg-[var(--dv-accent)] text-white dark:text-[#041C14]'
                    : 'text-[var(--dv-text-muted)] hover:bg-[var(--dv-surface-alt)] hover:text-[var(--dv-text)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{label}</span>
              </button>
            ))}
          </div>

          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            <div className="flex items-center gap-1.5">
              {TOOL_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Color ${c}`}
                  className={`h-5 w-5 shrink-0 rounded-full border-2 transition-transform ${
                    color === c
                      ? 'scale-110 border-transparent ring-2 ring-[var(--dv-text)] ring-offset-1 ring-offset-[var(--dv-surface)]'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <label className="hidden items-center gap-1.5 text-xs text-[var(--dv-text-muted)] sm:flex">
              Width
              <input
                type="range"
                min={1}
                max={8}
                value={strokeWidth}
                onChange={(e) => setStrokeWidth(Number(e.target.value))}
                className="w-16 accent-[#10b981]"
              />
            </label>
            <label className="hidden items-center gap-1.5 text-xs text-[var(--dv-text-muted)] lg:flex">
              Light
              <input
                type="range"
                min={70}
                max={120}
                value={brightness}
                onChange={(e) => setBrightness(Number(e.target.value))}
                className="w-16 accent-[#10b981]"
              />
            </label>
            <button
              type="button"
              onClick={handleExportFlattened}
              className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--dv-accent)] px-2.5 text-xs font-medium text-[var(--dv-accent)] hover:bg-[var(--dv-accent-soft)] sm:px-3"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export Copy</span>
            </button>
            {annotations.length > 0 && (
              <button
                type="button"
                onClick={onClearAnnotations}
                className="flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs text-rose-500 hover:bg-rose-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Clear</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Reader Area */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Mobile backdrop for drawer */}
        {drawerTab !== 'none' && (
          <div
            className="fixed inset-0 z-30 bg-black/50 sm:hidden"
            onClick={() => setDrawerTab('none')}
          />
        )}
        {/* Optional Side Drawer (overlay sheet on mobile, sidebar on desktop) */}
        {drawerTab !== 'none' && (
          <aside className="fixed inset-y-0 left-0 z-40 flex w-[82vw] max-w-xs shrink-0 flex-col border-r border-[var(--dv-border)] bg-[var(--dv-surface)] shadow-2xl sm:static sm:z-auto sm:w-72 sm:max-w-none sm:shadow-none">
            <div className="flex items-center justify-between border-b border-[var(--dv-border)] px-3 py-2">
              <div className="flex items-center gap-1">
                {(['thumbs', 'toc', 'bookmarks', 'search'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setDrawerTab(t)}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium capitalize ${
                      drawerTab === t
                        ? 'bg-[var(--dv-accent-soft)] text-[var(--dv-accent)]'
                        : 'text-[var(--dv-text-muted)]'
                    }`}
                  >
                    {t === 'thumbs' ? 'Pages' : t === 'toc' ? 'Contents' : t}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setDrawerTab('none')}
                className="rounded p-1 text-[var(--dv-text-muted)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {drawerTab === 'thumbs' && (
                <div className="grid grid-cols-2 gap-2.5">
                  {Array.from({ length: numPages }, (_, i) => i + 1).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => jumpToPage(p)}
                      className={`overflow-hidden rounded-lg border p-1 transition-colors ${
                        currentPage === p
                          ? 'border-[var(--dv-accent)] bg-[var(--dv-accent-soft)]'
                          : 'border-[var(--dv-border)]'
                      }`}
                    >
                      {thumbs[p] ? (
                        <img src={thumbs[p]} alt={`Page ${p}`} className="w-full rounded bg-white" />
                      ) : (
                        <div className="flex aspect-[3/4] items-center justify-center bg-[var(--dv-surface-alt)] font-mono-num text-xs text-[var(--dv-text-muted)]">
                          {p}
                        </div>
                      )}
                      <span className="mt-1 block font-mono-num text-[10px] text-[var(--dv-text-muted)]">
                        Page {p}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {drawerTab === 'toc' && (
                <div className="space-y-1">
                  {outline.length === 0 ? (
                    <p className="p-2 text-xs text-[var(--dv-text-muted)]">
                      No embedded table of contents in this PDF.
                    </p>
                  ) : (
                    outline.map((item, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => jumpToPage(item.pageNumber)}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--dv-text)] hover:bg-[var(--dv-surface-alt)]"
                      >
                        <span className="truncate">{item.title}</span>
                        <span className="font-mono-num text-[11px] text-[var(--dv-text-muted)]">
                          {item.pageNumber}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}

              {drawerTab === 'bookmarks' && (
                <div className="space-y-2">
                  {bookmarks.length === 0 ? (
                    <p className="p-2 text-xs text-[var(--dv-text-muted)]">
                      No bookmarks yet. Tap the bookmark button to save the current page.
                    </p>
                  ) : (
                    bookmarks.map((bm) => (
                      <div
                        key={bm.id}
                        className="flex items-start justify-between gap-2 rounded-lg border border-[var(--dv-border)] p-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => jumpToPage(bm.page)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="truncate text-xs font-medium text-[var(--dv-text)]">
                            {bm.label}
                          </p>
                          <p className="font-mono-num text-[11px] text-[var(--dv-text-muted)]">
                            Page {bm.page}
                          </p>
                          {bm.note && (
                            <p className="mt-1 text-[11px] text-[var(--dv-text-muted)]">{bm.note}</p>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteBookmark(bm.id)}
                          className="text-[var(--dv-text-muted)] hover:text-rose-500"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {drawerTab === 'search' && (
                <div className="space-y-3">
                  <form onSubmit={handleSearch} className="flex gap-1.5">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Find text in PDF..."
                      className="h-9 flex-1 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-2.5 text-xs text-[var(--dv-text)] focus:border-[var(--dv-accent)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="h-9 rounded-lg bg-[var(--dv-accent)] px-3 text-xs font-medium text-white dark:text-[#041C14]"
                    >
                      Go
                    </button>
                  </form>
                  {searching && (
                    <p className="text-xs text-[var(--dv-text-muted)]">Searching pages...</p>
                  )}
                  {!searching && searchHits.length === 0 && searchQuery && (
                    <p className="text-xs text-[var(--dv-text-muted)]">No matches found.</p>
                  )}
                  <div className="space-y-2">
                    {searchHits.map((hit, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => jumpToPage(hit.page)}
                        className="w-full rounded-lg border border-[var(--dv-border)] p-2.5 text-left hover:border-[var(--dv-accent)]"
                      >
                        <p className="font-mono-num text-[11px] font-medium text-[var(--dv-accent)]">
                          Page {hit.page}
                        </p>
                        <p className="mt-1 line-clamp-3 text-xs text-[var(--dv-text-muted)]">
                          …{hit.snippet}…
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Subtle book spine edge inside reader viewport only (never overlaps header/bottom bar) */}
        {mode === 'single' && !isZoomed && pdf && !error && (
          <div
            aria-hidden="true"
            className="dv-book-spine-shadow pointer-events-none absolute inset-y-0 left-0 z-10 w-7"
          />
        )}

        {/* Viewport (tap page to toggle chrome; swipe left/right to turn pages when at 1x zoom) */}
        <main
          className={`min-h-0 flex-1 overflow-auto p-1 sm:p-8 ${
            mode !== 'vertical' && activeTool === 'select' && !isZoomed ? 'touch-pan-y select-none' : ''
          }`}
          onClick={() => {
            if (swipedRef.current) {
              swipedRef.current = false;
              return;
            }
            if (activeTool === 'select' && drawerTab === 'none') {
              setChromeVisible((v) => !v);
            }
          }}
          onTouchStart={(e) => {
            swipedRef.current = false;
            if (activeTool !== 'select' || isZoomed || e.touches.length !== 1) return;
            touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
          }}
          onTouchEnd={(e) => {
            const start = touchStartRef.current;
            touchStartRef.current = null;
            if (!start || activeTool !== 'select' || isZoomed) return;
            const end = e.changedTouches[0];
            if (!end) return;
            const dx = end.clientX - start.x;
            const dy = end.clientY - start.y;
            const minSwipe = mode === 'vertical' ? 75 : 42;
            const ratio = mode === 'vertical' ? 1.8 : 1.2;
            if (Math.abs(dx) > minSwipe && Math.abs(dx) > Math.abs(dy) * ratio) {
              swipedRef.current = true;
              const step = mode === 'dual' ? 2 : 1;
              if (dx < 0 && currentPage < numPages) jumpToPage(Math.min(numPages, currentPage + step));
              if (dx > 0 && currentPage > 1) jumpToPage(Math.max(1, currentPage - step));
            }
          }}
          onPointerDown={(e) => {
            if (e.pointerType !== 'mouse' || e.button !== 0) return;
            swipedRef.current = false;
            if (mode === 'vertical' || activeTool !== 'select' || isZoomed) return;
            touchStartRef.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={(e) => {
            if (e.pointerType !== 'mouse') return;
            const start = touchStartRef.current;
            touchStartRef.current = null;
            if (!start || mode === 'vertical' || activeTool !== 'select' || isZoomed) return;
            const dx = e.clientX - start.x;
            const dy = e.clientY - start.y;
            if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.25) {
              swipedRef.current = true;
              const step = mode === 'dual' ? 2 : 1;
              if (dx < 0 && currentPage < numPages) jumpToPage(Math.min(numPages, currentPage + step));
              if (dx > 0 && currentPage > 1) jumpToPage(Math.max(1, currentPage - step));
            }
          }}
        >
          {error ? (
            <div className="mx-auto max-w-md rounded-2xl border border-rose-500/30 bg-[var(--dv-surface)] p-8 text-center">
              <h2 className="font-display text-xl font-semibold text-[var(--dv-text)]">
                Unable to Open PDF
              </h2>
              <p className="mt-2 text-sm text-[var(--dv-text-muted)]">{error}</p>
              <button
                type="button"
                onClick={onBack}
                className="mt-5 h-10 rounded-xl bg-[var(--dv-accent)] px-5 text-sm font-medium text-white dark:text-[#041C14]"
              >
                Return to Library
              </button>
            </div>
          ) : !pdf ? (
            <div className="flex h-full items-center justify-center">
              <p className="text-sm text-[var(--dv-text-muted)]">Loading document pages…</p>
            </div>
          ) : (
            <div className={`${mode !== 'vertical' && !isZoomed ? 'dv-book-stage' : ''} relative ${isZoomed ? 'w-max min-w-full' : 'w-full'}`}>
              <div
                key={mode === 'vertical' ? 'vertical-scroll' : `${mode}-${currentPage}`}
                data-zoomed={isZoomed ? 'true' : undefined}
                className={
                  mode === 'dual'
                    ? `dv-dual-spread mx-auto flex flex-col items-center justify-center gap-3 sm:gap-6 lg:flex-row lg:items-start ${
                        isZoomed ? 'lg:gap-4' : 'lg:gap-0'
                      } ${
                        !isZoomed && flipDir === 'next' ? 'dv-page-flip-next' : !isZoomed && flipDir === 'prev' ? 'dv-page-flip-prev' : ''
                      }`
                    : mode === 'single'
                      ? `mx-auto flex flex-col items-center gap-3 sm:gap-6 ${
                          !isZoomed && flipDir === 'next' ? 'dv-page-flip-next' : !isZoomed && flipDir === 'prev' ? 'dv-page-flip-prev' : ''
                        }`
                      : 'mx-auto flex flex-col items-center gap-3 sm:gap-6'
                }
              >
                {pagesToDisplay.map((pNum) => (
                  <PdfPageCanvas
                    key={pNum}
                    pdf={pdf}
                    pageNumber={pNum}
                    zoom={zoom}
                    theme={theme}
                    brightness={brightness}
                    annotations={annotations}
                    activeTool={activeTool}
                    color={color}
                    strokeWidth={strokeWidth}
                    docId={doc.id}
                    lazy={mode === 'vertical'}
                    onCreateAnnotation={onSaveAnnotation}
                    onDeleteAnnotation={onDeleteAnnotation}
                    registerRef={(n, el) => {
                      pageRefs.current[n] = el;
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Compact single-row bottom dock on mobile (fits cleanly down to 320px) */}
      {chromeVisible && (
        <div className="z-20 flex shrink-0 items-center justify-between gap-1 border-t border-[var(--dv-border)] bg-[var(--dv-surface)] px-2 py-1.5 sm:hidden">
          <div className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              onClick={() => jumpToPage(currentPage - 1)}
              disabled={currentPage <= 1}
              className="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--dv-border)] text-[var(--dv-text)] disabled:opacity-35"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="number"
              min={1}
              max={numPages}
              value={currentPage}
              onChange={(e) => jumpToPage(Number(e.target.value) || 1)}
              aria-label="Page number"
              className="h-8 w-10 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] text-center font-mono-num text-[11px] text-[var(--dv-text)]"
            />
            <span className="font-mono-num text-[10px] text-[var(--dv-text-muted)]">/{numPages}</span>
            <button
              type="button"
              onClick={() => jumpToPage(currentPage + 1)}
              disabled={currentPage >= numPages}
              className="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--dv-border)] text-[var(--dv-text)] disabled:opacity-35"
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setMode((m) => (m === 'vertical' ? 'single' : 'vertical'))}
              className={`flex h-8 items-center gap-1 rounded-lg border px-1.5 text-[11px] font-medium ${
                mode === 'single'
                  ? 'border-[var(--dv-accent)] bg-[var(--dv-accent-soft)] text-[var(--dv-accent)]'
                  : 'border-[var(--dv-border)] text-[var(--dv-text)]'
              }`}
              aria-label={mode === 'vertical' ? 'Switch to horizontal swipe' : 'Switch to vertical scroll'}
              title={mode === 'vertical' ? 'Vertical scroll' : 'Horizontal swipe'}
            >
              {mode === 'vertical' ? <Rows2 className="h-3.5 w-3.5" /> : <Columns2 className="h-3.5 w-3.5" />}
              <span>{mode === 'vertical' ? 'V' : 'H'}</span>
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
              className="flex h-8 w-7 items-center justify-center rounded-lg border border-[var(--dv-border)] text-[var(--dv-text)]"
              aria-label="Zoom out"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="h-8 rounded-lg border border-[var(--dv-border)] px-1.5 font-mono-num text-[10px] text-[var(--dv-text)]"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
              className="flex h-8 w-7 items-center justify-center rounded-lg border border-[var(--dv-border)] text-[var(--dv-text)]"
              aria-label="Zoom in"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Subtle tap-to-restore indicator when chrome is hidden */}
      {!chromeVisible && (
        <button
          type="button"
          onClick={() => setChromeVisible(true)}
          className="absolute bottom-3 right-3 z-30 rounded-lg bg-black/60 px-2.5 py-1 font-mono-num text-[11px] text-white/90 backdrop-blur-sm"
          aria-label="Show reading controls"
        >
          {currentPage} / {numPages}
        </button>
      )}

      {/* Razor-thin persistent reading progress bar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-40 h-[2px] bg-black/10 dark:bg-white/10">
        <div
          className="h-full bg-[var(--dv-accent)] transition-all duration-200"
          style={{ width: `${Math.min(100, Math.round((currentPage / Math.max(1, numPages)) * 100))}%` }}
        />
      </div>
    </div>
  );
}
