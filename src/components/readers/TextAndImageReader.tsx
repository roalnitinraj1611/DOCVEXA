import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Download,
  Minus,
  Plus,
  RotateCw,
  Search,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DocumentRecord, ReaderTheme } from '../../types/docvexa';
import { formatBytes, triggerDownload } from '../../lib/format';
import { isTtsSupported, speakText, stopSpeaking } from '../../lib/tts';

interface TextAndImageReaderProps {
  doc: DocumentRecord;
  data: ArrayBuffer;
  initialTheme: ReaderTheme;
  onBack: () => void;
  onPrevDoc?: () => void;
  onNextDoc?: () => void;
  onToast: (tone: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

export function TextAndImageReader({
  doc,
  data,
  initialTheme,
  onBack,
  onPrevDoc,
  onNextDoc,
  onToast,
}: TextAndImageReaderProps) {
  const [theme, setTheme] = useState<ReaderTheme>(initialTheme);
  const [fontSize, setFontSize] = useState(15);
  const [searchQuery, setSearchQuery] = useState('');
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipedRef = useRef(false);

  const isImage = doc.category === 'image';

  useEffect(() => () => stopSpeaking(), []);

  useEffect(() => {
    if (!isImage) return;
    const blob = new Blob([data.slice(0)], { type: doc.mimeType || 'image/png' });
    const url = URL.createObjectURL(blob);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [data, doc.mimeType, isImage]);

  const textContent = useMemo(() => {
    if (isImage) return '';
    try {
      return new TextDecoder('utf-8').decode(data);
    } catch {
      return 'Unable to decode text file.';
    }
  }, [data, isImage]);

  const lines = useMemo(() => {
    const raw = textContent.split(/\r?\n/);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter((line) => line.toLowerCase().includes(q));
  }, [textContent, searchQuery]);

  const paperStyles =
    theme === 'sepia'
      ? { bg: '#F4ECD8', fg: '#3A2E20', border: '#E0D3B8', accent: '#047857' }
      : theme === 'light'
        ? { bg: '#FAF9F6', fg: '#171C19', border: '#E3E1D8', accent: '#047857' }
        : { bg: '#0E1311', fg: '#ECEFE9', border: '#232D28', accent: '#10B981' };

  return (
    <div
      className="relative flex h-[100dvh] flex-col transition-colors"
      style={{ backgroundColor: paperStyles.bg, color: paperStyles.fg }}
    >
      {chromeVisible && (
        <header
          className="z-20 flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b px-2.5 py-1.5 sm:px-4 sm:py-2.5"
          style={{ borderColor: paperStyles.border }}
        >
          <div className="flex min-w-0 shrink items-center gap-2">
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
              <h1 className="truncate font-display text-sm font-semibold sm:text-base">{doc.title}</h1>
              <p className="font-mono-num text-[10px] opacity-70 sm:text-[11px]">
                {doc.extension.toUpperCase()} · {formatBytes(doc.size)}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {!isImage && (
              <>
                <div className="relative hidden sm:block">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-50" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter lines..."
                    className="h-9 w-44 rounded-lg border bg-transparent pl-8 pr-2 text-xs focus:border-[#10b981] focus:outline-none"
                    style={{ borderColor: paperStyles.border }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setFontSize((s) => Math.max(12, s - 1))}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border sm:h-9 sm:w-9"
                  style={{ borderColor: paperStyles.border }}
                  aria-label="Decrease font size"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setFontSize((s) => Math.min(26, s + 1))}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border sm:h-9 sm:w-9"
                  style={{ borderColor: paperStyles.border }}
                  aria-label="Increase font size"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (speaking) {
                      stopSpeaking();
                      setSpeaking(false);
                      return;
                    }
                    if (!isTtsSupported()) {
                      onToast('info', 'Read aloud unavailable');
                      return;
                    }
                    const ok = speakText(textContent.slice(0, 12000), {
                      onEnd: () => setSpeaking(false),
                      onError: () => setSpeaking(false),
                    });
                    setSpeaking(ok);
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border sm:h-9 sm:w-9"
                  style={{
                    borderColor: speaking ? paperStyles.accent : paperStyles.border,
                    color: speaking ? paperStyles.accent : undefined,
                  }}
                  aria-label={speaking ? 'Stop reading aloud' : 'Read text aloud'}
                  title={speaking ? 'Stop Read Aloud' : 'Read Aloud (Offline)'}
                >
                  {speaking ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(textContent);
                    onToast('success', 'Copied text to clipboard');
                  }}
                  className="flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg border text-xs sm:h-9 sm:w-auto sm:px-3"
                  style={{ borderColor: paperStyles.border }}
                  aria-label="Copy text"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Copy</span>
                </button>
              </>
            )}

            {isImage && (
              <>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border sm:h-9 sm:w-9"
                  style={{ borderColor: paperStyles.border }}
                  aria-label="Zoom out"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="hidden font-mono-num text-xs opacity-75 sm:inline">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border sm:h-9 sm:w-9"
                  style={{ borderColor: paperStyles.border }}
                  aria-label="Zoom in"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg border text-xs sm:h-9 sm:w-auto sm:px-3"
                  style={{ borderColor: paperStyles.border }}
                  aria-label="Rotate image"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Rotate</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'sepia' : t === 'sepia' ? 'light' : 'dark'))}
              className="flex h-8 w-8 items-center justify-center gap-1 rounded-lg border text-xs capitalize sm:h-9 sm:w-auto sm:px-2.5"
              style={{ borderColor: paperStyles.border }}
              aria-label="Switch paper tone"
            >
              <Sun className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{theme}</span>
            </button>

            <button
              type="button"
              onClick={() => triggerDownload(data, doc.fileName, doc.mimeType)}
              className="flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg border text-xs sm:h-9 sm:w-auto sm:px-3"
              style={{ borderColor: paperStyles.border }}
              aria-label="Export file"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export</span>
            </button>
          </div>
        </header>
      )}

      <main
        className={`min-h-0 flex-1 overflow-auto p-3 sm:p-10 ${isImage && zoom <= 1.05 ? 'touch-pan-y select-none' : ''}`}
        onClick={() => {
          if (swipedRef.current) {
            swipedRef.current = false;
            return;
          }
          setChromeVisible((v) => !v);
        }}
        onTouchStart={(e) => {
          swipedRef.current = false;
          if (e.touches.length !== 1) return;
          if (isImage && zoom > 1.05) return;
          swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }}
        onTouchEnd={(e) => {
          const start = swipeStartRef.current;
          swipeStartRef.current = null;
          if (!start) return;
          const end = e.changedTouches[0];
          if (!end) return;
          const dx = end.clientX - start.x;
          const dy = end.clientY - start.y;
          if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            if (isImage && dx < 0 && onNextDoc) {
              swipedRef.current = true;
              onNextDoc();
            } else if (isImage && dx > 0 && onPrevDoc) {
              swipedRef.current = true;
              onPrevDoc();
            } else if (start.x < 36 && dx > 75) {
              swipedRef.current = true;
              onBack();
            }
          }
        }}
      >
        {isImage ? (
          <div className="flex min-h-full w-full items-center justify-center">
            {imageUrl && (
              <img
                src={imageUrl}
                alt={doc.title}
                className={`m-auto rounded-lg shadow-2xl transition-all duration-150 ${
                  zoom > 1.01 ? 'max-h-none max-w-none' : 'max-h-full max-w-full'
                }`}
                style={
                  zoom > 1.01
                    ? {
                        width: `${Math.round(zoom * 100)}%`,
                        transform: rotation ? `rotate(${rotation}deg)` : undefined,
                      }
                    : { transform: rotation ? `rotate(${rotation}deg)` : undefined }
                }
              />
            )}
          </div>
        ) : (
          <pre
            className="mx-auto max-w-3xl whitespace-pre-wrap break-words font-mono-num leading-relaxed"
            style={{ fontSize }}
          >
            {lines.length === 0 ? 'No lines match your filter.' : lines.join('\n')}
          </pre>
        )}
      </main>

      {!chromeVisible && (
        <button
          type="button"
          onClick={() => setChromeVisible(true)}
          className="absolute bottom-3 right-3 z-30 rounded-lg bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white/90 backdrop-blur-sm"
        >
          Controls
        </button>
      )}
    </div>
  );
}
