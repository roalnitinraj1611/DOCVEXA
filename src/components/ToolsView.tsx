import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Contrast,
  Copy,
  Download,
  FileImage,
  FileOutput,
  FileText,
  Hash,
  Image as ImageIcon,
  Info,
  Layers,
  LayoutGrid,
  ListOrdered,
  Lock,
  Minimize2,
  PenTool,
  RotateCw,
  Scissors,
  Stamp,
  Tag,
  Trash2,
  Unlock,
} from 'lucide-react';
import { DocumentRecord, ToolId } from '../types/docvexa';
import { db } from '../db/storage';
import {
  addPageNumbersToPdf,
  compressPdf,
  convertPdfToGrayscale,
  createNUpPdf,
  decryptVaultFile,
  encryptFileToVault,
  extractPdfPages,
  extractTextFromPdf,
  imagesToPdf,
  mergePdfs,
  pdfToImages,
  readPdfMetadata,
  reorderPdfPages,
  rotatePdfPages,
  signPdfWithImage,
  splitPdfIntoSinglePages,
  updatePdfMetadata,
  watermarkPdf,
} from '../lib/pdfTools';
import {
  CATEGORY_LABELS,
  formatBytes,
  parsePageRanges,
  sanitizeFileName,
  triggerDownload,
} from '../lib/format';

interface ToolsViewProps {
  documents: DocumentRecord[];
  activeTool: ToolId;
  onSelectTool: (t: ToolId) => void;
  onSaveGeneratedPdf: (bytes: Uint8Array, fileName: string, title: string, pageCount: number) => Promise<void>;
  onToast: (tone: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const TOOL_LIST: Array<{ id: ToolId; label: string; desc: string; icon: typeof Layers }> = [
  { id: 'merge', label: 'Merge PDF', desc: 'Combine multiple PDFs in order', icon: Layers },
  { id: 'split', label: 'Split PDF', desc: 'Break into single-page PDFs', icon: Scissors },
  { id: 'compress', label: 'Compress', desc: 'Optimize streams or rasterize', icon: Minimize2 },
  { id: 'rotate', label: 'Rotate Pages', desc: 'Turn selected or all pages', icon: RotateCw },
  { id: 'reorder', label: 'Reorder Pages', desc: 'Arrange or drop pages', icon: ListOrdered },
  { id: 'extract', label: 'Extract Pages', desc: 'Pull custom page ranges', icon: FileOutput },
  { id: 'images_to_pdf', label: 'Images to PDF', desc: 'Bundle photos into a PDF', icon: FileImage },
  { id: 'pdf_to_images', label: 'PDF to Images', desc: 'Render pages as PNG / JPG', icon: ImageIcon },
  { id: 'watermark', label: 'Watermark', desc: 'Add custom stamped text', icon: Stamp },
  { id: 'page_numbers', label: 'Page Numbers', desc: 'Stamp clean headers/footers', icon: Hash },
  { id: 'sign_pdf', label: 'Sign PDF', desc: 'Draw & stamp your signature', icon: PenTool },
  { id: 'grayscale', label: 'Grayscale', desc: 'Ink-saver B&W print mode', icon: Contrast },
  { id: 'nup_layout', label: 'Handout (N-Up)', desc: 'Fit 2 or 4 pages per sheet', icon: LayoutGrid },
  { id: 'pdf_to_text', label: 'PDF to Text', desc: 'Extract readable .txt copy', icon: FileText },
  { id: 'metadata', label: 'Metadata Editor', desc: 'Edit title, author & tags', icon: Tag },
  { id: 'vault_encrypt', label: 'Vault Seal', desc: 'AES-256-GCM lock & unlock', icon: Lock },
  { id: 'info', label: 'Document Info', desc: 'Inspect PDF structure', icon: Info },
];

export function ToolsView({
  documents,
  activeTool,
  onSelectTool,
  onSaveGeneratedPdf,
  onToast,
}: ToolsViewProps) {
  const activeDocs = useMemo(() => documents.filter((d) => !d.deletedAt), [documents]);
  const pdfDocs = useMemo(() => activeDocs.filter((d) => d.category === 'pdf'), [activeDocs]);

  const [selectedPdfId, setSelectedPdfId] = useState<string>('');
  const [mergeIds, setMergeIds] = useState<string[]>([]);
  const [rangeText, setRangeText] = useState('1-2');
  const [compressMode, setCompressMode] = useState<'lossless' | 'balanced' | 'compact'>('balanced');
  const [rotateAngle, setRotateAngle] = useState<90 | 180 | 270>(90);
  const [rotateRange, setRotateRange] = useState('');
  const [pageOrder, setPageOrder] = useState<number[]>([]);

  // Images to PDF
  const imgInputRef = useRef<HTMLInputElement>(null);
  const [imgFiles, setImgFiles] = useState<File[]>([]);
  const [imgPageSize, setImgPageSize] = useState<'a4' | 'letter' | 'fit'>('a4');
  const [imgMargin, setImgMargin] = useState(24);
  const [imgScanFilter, setImgScanFilter] = useState<'original' | 'magic_bw' | 'high_contrast'>('original');

  // PDF to images
  const [imgFormat, setImgFormat] = useState<'png' | 'jpeg'>('png');
  const [renderedImages, setRenderedImages] = useState<Array<{ pageNumber: number; dataUrl: string; blob: Blob }>>([]);

  // Watermark
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmOpacity, setWmOpacity] = useState(0.25);
  const [wmSize, setWmSize] = useState(42);
  const [wmAngle, setWmAngle] = useState(-35);
  const [wmColor, setWmColor] = useState('#10b981');
  const [wmPos, setWmPos] = useState<'center' | 'top' | 'bottom'>('center');

  // Metadata
  const [metaTitle, setMetaTitle] = useState('');
  const [metaAuthor, setMetaAuthor] = useState('');
  const [metaSubject, setMetaSubject] = useState('');
  const [metaKeywords, setMetaKeywords] = useState('');
  const [metaCreator, setMetaCreator] = useState('');

  // Page Numbers
  const [pgNumPos, setPgNumPos] = useState<'bottom-center' | 'bottom-right' | 'top-right'>('bottom-center');
  const [pgNumFormat, setPgNumFormat] = useState<'number' | 'page-of-total'>('page-of-total');
  const [pgNumStart, setPgNumStart] = useState(1);

  // Sign PDF
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const sigDrawingRef = useRef(false);
  const [sigHasInk, setSigHasInk] = useState(false);
  const [sigPage, setSigPage] = useState(1);
  const [sigPos, setSigPos] = useState<'bottom-right' | 'bottom-left' | 'bottom-center'>('bottom-right');
  const [sigWidthPt, setSigWidthPt] = useState(150);

  // Grayscale & N-Up & PDF to Text
  const [grayContrast, setGrayContrast] = useState(1.18);
  const [nupCount, setNupCount] = useState<2 | 4>(2);
  const [extractedText, setExtractedText] = useState('');

  // Vault Encrypt/Decrypt
  const [vaultPass, setVaultPass] = useState('');
  const [vaultDocId, setVaultDocId] = useState('');
  const decryptInputRef = useRef<HTMLInputElement>(null);

  // Output / Progress
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; label: string } | null>(null);
  const [resultNote, setResultNote] = useState<string | null>(null);
  const [saveToLibrary, setSaveToLibrary] = useState(true);

  const selectedPdf = pdfDocs.find((d) => d.id === selectedPdfId) ?? pdfDocs[0];

  useEffect(() => {
    if (!selectedPdfId && pdfDocs[0]) setSelectedPdfId(pdfDocs[0].id);
    if (!vaultDocId && activeDocs[0]) setVaultDocId(activeDocs[0].id);
  }, [pdfDocs, activeDocs, selectedPdfId, vaultDocId]);

  useEffect(() => {
    setResultNote(null);
    setRenderedImages([]);
  }, [activeTool, selectedPdfId]);

  // Populate page order and metadata when switching selected PDF
  useEffect(() => {
    if (!selectedPdf) return;
    setPageOrder(Array.from({ length: Math.max(1, selectedPdf.pageCount) }, (_, i) => i + 1));
    if (activeTool === 'metadata' || activeTool === 'info') {
      db.getDocumentBlob(selectedPdf.id).then((buf) => {
        if (!buf) return;
        readPdfMetadata(buf)
          .then((m) => {
            setMetaTitle(m.title ?? '');
            setMetaAuthor(m.author ?? '');
            setMetaSubject(m.subject ?? '');
            setMetaKeywords(m.keywords ?? '');
            setMetaCreator(m.creator ?? '');
          })
          .catch(() => undefined);
      });
    }
  }, [selectedPdf?.id, activeTool]);

  const finishPdf = async (bytes: Uint8Array, baseName: string, pageCount: number, note: string) => {
    const cleanName = `${sanitizeFileName(baseName)}.pdf`;
    if (saveToLibrary) {
      await onSaveGeneratedPdf(bytes, cleanName, baseName, pageCount);
    }
    triggerDownload(bytes, cleanName, 'application/pdf');
    setResultNote(note);
    onToast('success', 'Operation complete', note);
  };

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    setResultNote(null);
    setProgress({ pct: 10, label: 'Starting locally…' });
    try {
      await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Operation failed.';
      onToast('error', 'Tool error', msg);
      setResultNote(`Error: ${msg}`);
    } finally {
      setBusy(false);
      setTimeout(() => setProgress(null), 600);
    }
  };

  const handleMerge = () =>
    runAction(async () => {
      if (mergeIds.length < 2) throw new Error('Select at least 2 PDF files to merge.');
      const buffers: ArrayBuffer[] = [];
      for (const id of mergeIds) {
        const b = await db.getDocumentBlob(id);
        if (!b) throw new Error('One of the selected PDFs is missing from local storage.');
        buffers.push(b);
      }
      const { bytes, pageCount } = await mergePdfs(buffers, (pct, label) => setProgress({ pct, label }));
      await finishPdf(
        bytes,
        `Merged_${mergeIds.length}_Documents`,
        pageCount,
        `Merged ${mergeIds.length} PDFs into ${pageCount} pages (${formatBytes(bytes.byteLength)}).`
      );
    });

  const handleSplit = () =>
    runAction(async () => {
      if (!selectedPdf) throw new Error('Select a PDF first.');
      const buf = await db.getDocumentBlob(selectedPdf.id);
      if (!buf) throw new Error('PDF data not found.');
      const pages = rangeText.trim()
        ? parsePageRanges(rangeText, selectedPdf.pageCount)
        : undefined;
      const parts = await splitPdfIntoSinglePages(buf, pages, (pct, label) => setProgress({ pct, label }));
      for (const p of parts) {
        triggerDownload(p.bytes, `${sanitizeFileName(selectedPdf.title)}_page_${p.pageNumber}.pdf`, 'application/pdf');
      }
      const msg = `Exported ${parts.length} individual PDF file(s).`;
      setResultNote(msg);
      onToast('success', 'Split complete', msg);
    });

  const handleCompress = () =>
    runAction(async () => {
      if (!selectedPdf) throw new Error('Select a PDF first.');
      const buf = await db.getDocumentBlob(selectedPdf.id);
      if (!buf) throw new Error('PDF data not found.');
      const { bytes, pageCount, originalSize } = await compressPdf(buf, compressMode, (pct, label) =>
        setProgress({ pct, label })
      );
      const savedPct = Math.round(((originalSize - bytes.byteLength) / Math.max(1, originalSize)) * 100);
      await finishPdf(
        bytes,
        `${selectedPdf.title}_optimized`,
        pageCount,
        `Original ${formatBytes(originalSize)} → Output ${formatBytes(bytes.byteLength)} (${savedPct >= 0 ? `${savedPct}% smaller` : 'stream rewritten'}).`
      );
    });

  const handleRotate = () =>
    runAction(async () => {
      if (!selectedPdf) throw new Error('Select a PDF first.');
      const buf = await db.getDocumentBlob(selectedPdf.id);
      if (!buf) throw new Error('PDF data not found.');
      const targets = rotateRange.trim() ? parsePageRanges(rotateRange, selectedPdf.pageCount) : undefined;
      const { bytes, pageCount } = await rotatePdfPages(buf, rotateAngle, targets);
      await finishPdf(bytes, `${selectedPdf.title}_rotated`, pageCount, `Rotated by ${rotateAngle}° clockwise.`);
    });

  const handleReorder = () =>
    runAction(async () => {
      if (!selectedPdf) throw new Error('Select a PDF first.');
      if (!pageOrder.length) throw new Error('Keep at least one page.');
      const buf = await db.getDocumentBlob(selectedPdf.id);
      if (!buf) throw new Error('PDF data not found.');
      const { bytes, pageCount } = await reorderPdfPages(buf, pageOrder);
      await finishPdf(bytes, `${selectedPdf.title}_reordered`, pageCount, `Saved new order with ${pageCount} pages.`);
    });

  const handleExtract = () =>
    runAction(async () => {
      if (!selectedPdf) throw new Error('Select a PDF first.');
      const buf = await db.getDocumentBlob(selectedPdf.id);
      if (!buf) throw new Error('PDF data not found.');
      const pages = parsePageRanges(rangeText, selectedPdf.pageCount);
      if (!pages.length) throw new Error(`Enter valid page numbers between 1 and ${selectedPdf.pageCount}.`);
      const { bytes, pageCount } = await extractPdfPages(buf, pages, (pct, label) => setProgress({ pct, label }));
      await finishPdf(bytes, `${selectedPdf.title}_extract`, pageCount, `Extracted pages ${pages.join(', ')}.`);
    });

  const handleImagesToPdf = () =>
    runAction(async () => {
      if (!imgFiles.length) throw new Error('Add one or more images first.');
      const { bytes, pageCount } = await imagesToPdf(
        imgFiles,
        { pageSize: imgPageSize, margin: imgMargin, scanFilter: imgScanFilter },
        (pct, label) => setProgress({ pct, label })
      );
      await finishPdf(bytes, `Images_Bundle_${imgFiles.length}`, pageCount, `Created ${pageCount}-page PDF from images.`);
    });

  const handlePdfToImages = () =>
    runAction(async () => {
      if (!selectedPdf) throw new Error('Select a PDF first.');
      const buf = await db.getDocumentBlob(selectedPdf.id);
      if (!buf) throw new Error('PDF data not found.');
      const pages = rangeText.trim() ? parsePageRanges(rangeText, selectedPdf.pageCount) : undefined;
      const imgs = await pdfToImages(buf, { format: imgFormat, scale: 1.6, pages }, (pct, label) =>
        setProgress({ pct, label })
      );
      setRenderedImages(imgs);
      setResultNote(`Rendered ${imgs.length} page(s) as ${imgFormat.toUpperCase()}. Download individually below.`);
      onToast('success', 'Pages rendered', `${imgs.length} image(s) ready.`);
    });

  const handleWatermark = () =>
    runAction(async () => {
      if (!selectedPdf) throw new Error('Select a PDF first.');
      if (!wmText.trim()) throw new Error('Enter watermark text.');
      const buf = await db.getDocumentBlob(selectedPdf.id);
      if (!buf) throw new Error('PDF data not found.');
      const { bytes, pageCount } = await watermarkPdf(buf, {
        text: wmText.trim(),
        opacity: wmOpacity,
        fontSize: wmSize,
        angle: wmAngle,
        colorHex: wmColor,
        position: wmPos,
      });
      await finishPdf(bytes, `${selectedPdf.title}_watermarked`, pageCount, `Stamped "${wmText.trim()}" across ${pageCount} pages.`);
    });

  const handleMetadataSave = () =>
    runAction(async () => {
      if (!selectedPdf) throw new Error('Select a PDF first.');
      const buf = await db.getDocumentBlob(selectedPdf.id);
      if (!buf) throw new Error('PDF data not found.');
      const { bytes, pageCount } = await updatePdfMetadata(buf, {
        title: metaTitle,
        author: metaAuthor,
        subject: metaSubject,
        keywords: metaKeywords,
        creator: metaCreator,
      });
      await finishPdf(bytes, metaTitle || `${selectedPdf.title}_meta`, pageCount, 'Updated embedded PDF metadata.');
    });

  const handleVaultEncrypt = () =>
    runAction(async () => {
      const target = activeDocs.find((d) => d.id === vaultDocId);
      if (!target) throw new Error('Select a document to seal.');
      if (vaultPass.length < 4) throw new Error('Use a passphrase of at least 4 characters.');
      const buf = await db.getDocumentBlob(target.id);
      if (!buf) throw new Error('Document data not found.');
      setProgress({ pct: 55, label: 'Encrypting with AES-256-GCM…' });
      const sealed = await encryptFileToVault(buf, target.fileName, vaultPass);
      triggerDownload(sealed, `${sanitizeFileName(target.title)}.dvxlock`, 'application/octet-stream');
      setResultNote(`Encrypted "${target.fileName}" into a standalone .dvxlock vault file.`);
      onToast('success', 'Vault file created', 'Keep your passphrase safe — it cannot be recovered.');
    });

  const handleVaultDecryptFile = (file: File) =>
    runAction(async () => {
      if (!vaultPass) throw new Error('Enter the passphrase before selecting a .dvxlock file.');
      setProgress({ pct: 55, label: 'Decrypting vault file…' });
      const buf = await file.arrayBuffer();
      const { fileName, data } = await decryptVaultFile(buf, vaultPass);
      triggerDownload(data, fileName, 'application/octet-stream');
      setResultNote(`Decrypted and downloaded "${fileName}".`);
      onToast('success', 'Vault unlocked', fileName);
    });

  const handlePageNumbers = () =>
    runAction(async () => {
      if (!selectedPdf) throw new Error('Select a PDF first.');
      const buf = await db.getDocumentBlob(selectedPdf.id);
      if (!buf) throw new Error('PDF data not found.');
      const { bytes, pageCount } = await addPageNumbersToPdf(buf, {
        position: pgNumPos,
        format: pgNumFormat,
        startAt: Math.max(1, pgNumStart),
        fontSize: 10,
      });
      await finishPdf(bytes, `${selectedPdf.title}_numbered`, pageCount, `Added page numbers to ${pageCount} pages.`);
    });

  const handleSignPdf = () =>
    runAction(async () => {
      if (!selectedPdf) throw new Error('Select a PDF first.');
      if (!sigCanvasRef.current || !sigHasInk) throw new Error('Draw your signature first.');
      const buf = await db.getDocumentBlob(selectedPdf.id);
      if (!buf) throw new Error('PDF data not found.');
      const dataUrl = sigCanvasRef.current.toDataURL('image/png');
      const { bytes, pageCount } = await signPdfWithImage(buf, dataUrl, {
        pageNumber1Based: sigPage,
        position: sigPos,
        widthPt: sigWidthPt,
      });
      await finishPdf(bytes, `${selectedPdf.title}_signed`, pageCount, `Stamped signature onto page ${sigPage}.`);
    });

  const handleGrayscale = () =>
    runAction(async () => {
      if (!selectedPdf) throw new Error('Select a PDF first.');
      const buf = await db.getDocumentBlob(selectedPdf.id);
      if (!buf) throw new Error('PDF data not found.');
      const { bytes, pageCount } = await convertPdfToGrayscale(buf, grayContrast, (pct, label) =>
        setProgress({ pct, label })
      );
      await finishPdf(bytes, `${selectedPdf.title}_grayscale`, pageCount, `Converted ${pageCount} pages to print-saver grayscale.`);
    });

  const handleNUp = () =>
    runAction(async () => {
      if (!selectedPdf) throw new Error('Select a PDF first.');
      const buf = await db.getDocumentBlob(selectedPdf.id);
      if (!buf) throw new Error('PDF data not found.');
      const { bytes, pageCount } = await createNUpPdf(buf, nupCount, (pct, label) =>
        setProgress({ pct, label })
      );
      await finishPdf(bytes, `${selectedPdf.title}_${nupCount}up_handout`, pageCount, `Packed ${selectedPdf.pageCount} pages into ${pageCount} handout sheet(s).`);
    });

  const handlePdfToText = () =>
    runAction(async () => {
      if (!selectedPdf) throw new Error('Select a PDF first.');
      const buf = await db.getDocumentBlob(selectedPdf.id);
      if (!buf) throw new Error('PDF data not found.');
      const text = await extractTextFromPdf(buf, (pct, label) => setProgress({ pct, label }));
      setExtractedText(text);
      setResultNote(`Extracted ${text.length.toLocaleString()} characters across ${selectedPdf.pageCount} page(s).`);
      onToast('success', 'Text extracted', 'Copy or download as .txt below.');
    });

  const clearSignaturePad = () => {
    const c = sigCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx?.clearRect(0, 0, c.width, c.height);
    setSigHasInk(false);
  };

  const getSigPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
    };
  };

  const needsSinglePdf = [
    'split',
    'compress',
    'rotate',
    'reorder',
    'extract',
    'pdf_to_images',
    'watermark',
    'page_numbers',
    'sign_pdf',
    'grayscale',
    'nup_layout',
    'pdf_to_text',
    'metadata',
    'info',
  ].includes(activeTool);

  const activeMeta = TOOL_LIST.find((t) => t.id === activeTool)!;

  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--dv-text)]">
          Offline PDF Studio
        </h1>
        <p className="mt-1 text-sm text-[var(--dv-text-muted)]">
          Every operation runs locally inside your browser. Original source documents are never overwritten.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Tool Picker */}
        <nav className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2 lg:col-span-4 lg:flex lg:flex-col">
          {TOOL_LIST.map(({ id, label, desc, icon: Icon }) => {
            const active = activeTool === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTool(id)}
                className={`flex min-w-0 items-start gap-2 rounded-xl border p-2.5 text-left transition-colors sm:gap-3 sm:p-3.5 ${
                  active
                    ? 'border-[var(--dv-accent)] bg-[var(--dv-accent-soft)]'
                    : 'border-[var(--dv-border)] bg-[var(--dv-surface)] hover:border-[var(--dv-border-strong)]'
                }`}
              >
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    active ? 'text-[var(--dv-accent)]' : 'text-[var(--dv-text-muted)]'
                  }`}
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[var(--dv-text)] sm:text-sm">{label}</p>
                  <p className="hidden text-xs text-[var(--dv-text-muted)] sm:block">{desc}</p>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Active Tool Panel */}
        <section className="min-w-0 rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-4 sm:p-6 lg:col-span-8">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-3 border-b border-[var(--dv-border)] pb-4">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[var(--dv-text)]">
                {activeMeta.label}
              </h2>
              <p className="mt-1 text-sm text-[var(--dv-text-muted)]">{activeMeta.desc}</p>
            </div>
            {needsSinglePdf && activeTool !== 'info' && activeTool !== 'pdf_to_images' && activeTool !== 'split' && (
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--dv-text-muted)]">
                <input
                  type="checkbox"
                  checked={saveToLibrary}
                  onChange={(e) => setSaveToLibrary(e.target.checked)}
                  className="accent-[#10b981]"
                />
                Also save copy to Library
              </label>
            )}
          </div>

          {/* Source PDF picker */}
          {needsSinglePdf && (
            <div className="mb-6">
              <label className="mb-2 block text-xs font-medium text-[var(--dv-text-muted)]">
                Source PDF Document
              </label>
              {pdfDocs.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--dv-border-strong)] p-4 text-sm text-[var(--dv-text-muted)]">
                  Import a PDF into your Library first to use this tool.
                </p>
              ) : (
                <select
                  value={selectedPdf?.id ?? ''}
                  onChange={(e) => setSelectedPdfId(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3.5 text-sm text-[var(--dv-text)] focus:border-[var(--dv-accent)] focus:outline-none"
                >
                  {pdfDocs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title} ({d.pageCount} pages · {formatBytes(d.size)})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {/* Tool-specific controls */}
          {activeTool === 'merge' && (
            <div className="space-y-4">
              <p className="text-xs text-[var(--dv-text-muted)]">
                Select two or more PDFs below, then arrange their merge order.
              </p>
              <div className="max-h-56 divide-y divide-[var(--dv-border)] overflow-y-auto rounded-xl border border-[var(--dv-border)]">
                {pdfDocs.map((d) => {
                  const checked = mergeIds.includes(d.id);
                  return (
                    <label
                      key={d.id}
                      className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--dv-surface-alt)]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setMergeIds((prev) =>
                              checked ? prev.filter((x) => x !== d.id) : [...prev, d.id]
                            )
                          }
                          className="accent-[#10b981]"
                        />
                        <span className="truncate text-sm text-[var(--dv-text)]">{d.title}</span>
                      </div>
                      <span className="font-mono-num text-xs text-[var(--dv-text-muted)]">
                        {d.pageCount}p
                      </span>
                    </label>
                  );
                })}
              </div>

              {mergeIds.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-[var(--dv-text-muted)]">Merge order:</p>
                  {mergeIds.map((id, idx) => {
                    const d = pdfDocs.find((x) => x.id === id);
                    if (!d) return null;
                    return (
                      <div
                        key={id}
                        className="flex items-center justify-between rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 py-2 text-xs"
                      >
                        <span className="truncate font-mono-num">
                          {idx + 1}. {d.title}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setMergeIds((arr) => {
                                const c = [...arr];
                                [c[idx - 1], c[idx]] = [c[idx], c[idx - 1]];
                                return c;
                              })
                            }
                            className="p-1 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === mergeIds.length - 1}
                            onClick={() =>
                              setMergeIds((arr) => {
                                const c = [...arr];
                                [c[idx + 1], c[idx]] = [c[idx], c[idx + 1]];
                                return c;
                              })
                            }
                            className="p-1 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                disabled={busy || mergeIds.length < 2}
                onClick={handleMerge}
                className="h-11 rounded-xl bg-[var(--dv-accent)] px-6 text-sm font-medium text-white disabled:opacity-40 dark:text-[#041C14]"
              >
                Merge {mergeIds.length} PDFs
              </button>
            </div>
          )}

          {(activeTool === 'split' || activeTool === 'extract') && selectedPdf && (
            <div className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-[var(--dv-text-muted)]">
                  Page range (e.g. 1, 3-5) {activeTool === 'split' ? '— leave blank for all pages' : ''}
                </span>
                <input
                  type="text"
                  value={rangeText}
                  onChange={(e) => setRangeText(e.target.value)}
                  placeholder={`1-${selectedPdf.pageCount}`}
                  className="h-11 w-full rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3.5 font-mono-num text-sm text-[var(--dv-text)] focus:border-[var(--dv-accent)] focus:outline-none"
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={activeTool === 'split' ? handleSplit : handleExtract}
                className="h-11 rounded-xl bg-[var(--dv-accent)] px-6 text-sm font-medium text-white disabled:opacity-40 dark:text-[#041C14]"
              >
                {activeTool === 'split' ? 'Split Into Single Pages' : 'Extract Selected Pages'}
              </button>
            </div>
          )}

          {activeTool === 'compress' && selectedPdf && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {(
                  [
                    ['lossless', 'Lossless Rewrite', 'Preserves sharp vector text & links'],
                    ['balanced', 'Balanced', 'Optimizes scanned & heavy pages cleanly'],
                    ['compact', 'Compact', 'Maximum size reduction for sharing'],
                  ] as const
                ).map(([id, title, desc]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCompressMode(id)}
                    className={`rounded-xl border p-4 text-left ${
                      compressMode === id
                        ? 'border-[var(--dv-accent)] bg-[var(--dv-accent-soft)]'
                        : 'border-[var(--dv-border)] bg-[var(--dv-surface-alt)]'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[var(--dv-text)]">{title}</p>
                    <p className="mt-1 text-xs text-[var(--dv-text-muted)]">{desc}</p>
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleCompress}
                className="h-11 rounded-xl bg-[var(--dv-accent)] px-6 text-sm font-medium text-white disabled:opacity-40 dark:text-[#041C14]"
              >
                Optimize PDF
              </button>
            </div>
          )}

          {activeTool === 'rotate' && selectedPdf && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {([90, 180, 270] as const).map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => setRotateAngle(deg)}
                    className={`h-10 rounded-xl border px-4 font-mono-num text-sm ${
                      rotateAngle === deg
                        ? 'border-[var(--dv-accent)] bg-[var(--dv-accent-soft)] text-[var(--dv-accent)]'
                        : 'border-[var(--dv-border)] text-[var(--dv-text)]'
                    }`}
                  >
                    +{deg}° Clockwise
                  </button>
                ))}
              </div>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-[var(--dv-text-muted)]">
                  Target pages (optional, blank rotates all {selectedPdf.pageCount} pages)
                </span>
                <input
                  type="text"
                  value={rotateRange}
                  onChange={(e) => setRotateRange(e.target.value)}
                  placeholder="All pages"
                  className="h-11 w-full rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3.5 font-mono-num text-sm text-[var(--dv-text)]"
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={handleRotate}
                className="h-11 rounded-xl bg-[var(--dv-accent)] px-6 text-sm font-medium text-white dark:text-[#041C14]"
              >
                Apply Rotation
              </button>
            </div>
          )}

          {activeTool === 'reorder' && selectedPdf && (
            <div className="space-y-4">
              <p className="text-xs text-[var(--dv-text-muted)]">
                Reorder or remove pages below, then export a fresh PDF copy.
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {pageOrder.map((pNum, idx) => (
                  <div
                    key={`${pNum}_${idx}`}
                    className="flex items-center justify-between rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3.5 py-2.5 text-sm"
                  >
                    <span className="font-mono-num">
                      Position {idx + 1} · Original p.{pNum}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          setPageOrder((arr) => {
                            const c = [...arr];
                            [c[idx - 1], c[idx]] = [c[idx], c[idx - 1]];
                            return c;
                          })
                        }
                        className="rounded p-1 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === pageOrder.length - 1}
                        onClick={() =>
                          setPageOrder((arr) => {
                            const c = [...arr];
                            [c[idx + 1], c[idx]] = [c[idx], c[idx + 1]];
                            return c;
                          })
                        }
                        className="rounded p-1 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={pageOrder.length <= 1}
                        onClick={() => setPageOrder((arr) => arr.filter((_, i) => i !== idx))}
                        className="rounded p-1 text-rose-500 disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleReorder}
                className="h-11 rounded-xl bg-[var(--dv-accent)] px-6 text-sm font-medium text-white dark:text-[#041C14]"
              >
                Save Reordered PDF
              </button>
            </div>
          )}

          {activeTool === 'images_to_pdf' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => imgInputRef.current?.click()}
                  className="h-10 rounded-xl border border-[var(--dv-border-strong)] bg-[var(--dv-surface-alt)] px-4 text-sm font-medium text-[var(--dv-text)] hover:border-[var(--dv-accent)]"
                >
                  Choose Images ({imgFiles.length})
                </button>
                <input
                  ref={imgInputRef}
                  type="file"
                  multiple
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) setImgFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
                    e.target.value = '';
                  }}
                />
                <select
                  value={imgPageSize}
                  onChange={(e) => setImgPageSize(e.target.value as 'a4' | 'letter' | 'fit')}
                  className="h-10 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 text-sm"
                >
                  <option value="a4">Page: A4</option>
                  <option value="letter">Page: US Letter</option>
                  <option value="fit">Page: Fit Image</option>
                </select>
                <select
                  value={imgScanFilter}
                  onChange={(e) => setImgScanFilter(e.target.value as 'original' | 'magic_bw' | 'high_contrast')}
                  className="h-10 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 text-sm"
                >
                  <option value="original">Filter: Original</option>
                  <option value="magic_bw">Filter: Magic B&amp;W Scan</option>
                  <option value="high_contrast">Filter: High Contrast</option>
                </select>
                <label className="flex items-center gap-2 text-xs text-[var(--dv-text-muted)]">
                  Margin {imgMargin}pt
                  <input
                    type="range"
                    min={0}
                    max={60}
                    value={imgMargin}
                    onChange={(e) => setImgMargin(Number(e.target.value))}
                    className="w-20 accent-[#10b981]"
                  />
                </label>
              </div>
              {imgFiles.length > 0 && (
                <div className="divide-y divide-[var(--dv-border)] rounded-xl border border-[var(--dv-border)]">
                  {imgFiles.map((f, idx) => (
                    <div key={`${f.name}_${idx}`} className="flex items-center justify-between px-3.5 py-2 text-xs">
                      <span className="truncate">{f.name} · {formatBytes(f.size)}</span>
                      <button
                        type="button"
                        onClick={() => setImgFiles((arr) => arr.filter((_, i) => i !== idx))}
                        className="text-rose-500"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                disabled={busy || imgFiles.length === 0}
                onClick={handleImagesToPdf}
                className="h-11 rounded-xl bg-[var(--dv-accent)] px-6 text-sm font-medium text-white disabled:opacity-40 dark:text-[#041C14]"
              >
                Create PDF
              </button>
            </div>
          )}

          {activeTool === 'pdf_to_images' && selectedPdf && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-3">
                <input
                  type="text"
                  value={rangeText}
                  onChange={(e) => setRangeText(e.target.value)}
                  placeholder={`Pages (blank = all ${selectedPdf.pageCount})`}
                  className="h-10 flex-1 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3.5 font-mono-num text-sm"
                />
                <select
                  value={imgFormat}
                  onChange={(e) => setImgFormat(e.target.value as 'png' | 'jpeg')}
                  className="h-10 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 text-sm"
                >
                  <option value="png">PNG (Sharp)</option>
                  <option value="jpeg">JPG (Compact)</option>
                </select>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handlePdfToImages}
                className="h-11 rounded-xl bg-[var(--dv-accent)] px-6 text-sm font-medium text-white dark:text-[#041C14]"
              >
                Render Pages
              </button>

              {renderedImages.length > 0 && (
                <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-3">
                  {renderedImages.map((img) => (
                    <div key={img.pageNumber} className="overflow-hidden rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] p-2">
                      <img src={img.dataUrl} alt={`Page ${img.pageNumber}`} className="w-full rounded bg-white" />
                      <button
                        type="button"
                        onClick={() =>
                          triggerDownload(
                            img.blob,
                            `${sanitizeFileName(selectedPdf.title)}_p${img.pageNumber}.${imgFormat}`,
                            imgFormat === 'png' ? 'image/png' : 'image/jpeg'
                          )
                        }
                        className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--dv-border-strong)] py-1.5 text-xs font-medium hover:border-[var(--dv-accent)]"
                      >
                        <Download className="h-3 w-3" /> Page {img.pageNumber}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTool === 'watermark' && selectedPdf && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs text-[var(--dv-text-muted)]">Watermark text</span>
                  <input
                    type="text"
                    value={wmText}
                    onChange={(e) => setWmText(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-[var(--dv-text-muted)]">Position</span>
                  <select
                    value={wmPos}
                    onChange={(e) => setWmPos(e.target.value as 'center' | 'top' | 'bottom')}
                    className="h-10 w-full rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 text-sm"
                  >
                    <option value="center">Center diagonal</option>
                    <option value="top">Top header</option>
                    <option value="bottom">Bottom footer</option>
                  </select>
                </label>
                <label className="block text-xs text-[var(--dv-text-muted)]">
                  Opacity ({Math.round(wmOpacity * 100)}%)
                  <input
                    type="range"
                    min={0.08}
                    max={0.85}
                    step={0.02}
                    value={wmOpacity}
                    onChange={(e) => setWmOpacity(Number(e.target.value))}
                    className="mt-1.5 w-full accent-[#10b981]"
                  />
                </label>
                <label className="block text-xs text-[var(--dv-text-muted)]">
                  Angle ({wmAngle}°)
                  <input
                    type="range"
                    min={-90}
                    max={90}
                    value={wmAngle}
                    onChange={(e) => setWmAngle(Number(e.target.value))}
                    className="mt-1.5 w-full accent-[#10b981]"
                  />
                </label>
                <label className="block text-xs text-[var(--dv-text-muted)]">
                  Font size ({wmSize}pt)
                  <input
                    type="range"
                    min={16}
                    max={80}
                    value={wmSize}
                    onChange={(e) => setWmSize(Number(e.target.value))}
                    className="mt-1.5 w-full accent-[#10b981]"
                  />
                </label>
                <label className="flex items-center gap-3 text-xs text-[var(--dv-text-muted)]">
                  Stamp color
                  <input
                    type="color"
                    value={wmColor}
                    onChange={(e) => setWmColor(e.target.value)}
                    className="h-9 w-12 cursor-pointer rounded border border-[var(--dv-border)] bg-transparent"
                  />
                </label>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleWatermark}
                className="h-11 rounded-xl bg-[var(--dv-accent)] px-6 text-sm font-medium text-white dark:text-[#041C14]"
              >
                Stamp Watermark
              </button>
            </div>
          )}

          {activeTool === 'metadata' && selectedPdf && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  ['Title', metaTitle, setMetaTitle],
                  ['Author', metaAuthor, setMetaAuthor],
                  ['Subject', metaSubject, setMetaSubject],
                  ['Keywords (comma separated)', metaKeywords, setMetaKeywords],
                  ['Creator', metaCreator, setMetaCreator],
                ].map(([label, val, setter]) => (
                  <label key={label as string} className="block">
                    <span className="mb-1 block text-xs text-[var(--dv-text-muted)]">{label as string}</span>
                    <input
                      type="text"
                      value={val as string}
                      onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                      className="h-10 w-full rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 text-sm"
                    />
                  </label>
                ))}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleMetadataSave}
                className="h-11 rounded-xl bg-[var(--dv-accent)] px-6 text-sm font-medium text-white dark:text-[#041C14]"
              >
                Save Metadata Copy
              </button>
            </div>
          )}

          {activeTool === 'vault_encrypt' && (
            <div className="space-y-5">
              <p className="rounded-xl border border-[var(--dv-gold)]/30 bg-[var(--dv-gold-soft)] p-3.5 text-xs leading-relaxed text-[var(--dv-text)]">
                Client-side Web Crypto performs true <strong>AES-256-GCM</strong> authenticated encryption (PBKDF2 120k iterations), wrapping any document into a portable <code>.dvxlock</code> file. Standard PDF user-password headers are not natively supported by pure-JS <code>pdf-lib</code>, so DOCVEXA uses real cryptographic sealing instead of a weak placeholder.
              </p>
              <div className="space-y-3">
                <label className="block">
                  <span className="mb-1 block text-xs text-[var(--dv-text-muted)]">Document to seal</span>
                  <select
                    value={vaultDocId}
                    onChange={(e) => setVaultDocId(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 text-sm"
                  >
                    {activeDocs.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title} ({CATEGORY_LABELS[d.category]} · {formatBytes(d.size)})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-[var(--dv-text-muted)]">Encryption / Decryption Passphrase</span>
                  <input
                    type="password"
                    value={vaultPass}
                    onChange={(e) => setVaultPass(e.target.value)}
                    placeholder="Enter strong passphrase"
                    className="h-11 w-full rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3.5 text-sm"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={busy || !vaultDocId || vaultPass.length < 4}
                  onClick={handleVaultEncrypt}
                  className="flex h-11 items-center gap-2 rounded-xl bg-[var(--dv-accent)] px-5 text-sm font-medium text-white disabled:opacity-40 dark:text-[#041C14]"
                >
                  <Lock className="h-4 w-4" /> Seal to .dvxlock
                </button>
                <button
                  type="button"
                  disabled={busy || !vaultPass}
                  onClick={() => decryptInputRef.current?.click()}
                  className="flex h-11 items-center gap-2 rounded-xl border border-[var(--dv-border-strong)] px-5 text-sm font-medium text-[var(--dv-text)] disabled:opacity-40"
                >
                  <Unlock className="h-4 w-4" /> Unlock .dvxlock File
                </button>
                <input
                  ref={decryptInputRef}
                  type="file"
                  accept=".dvxlock"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleVaultDecryptFile(f);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>
          )}

          {activeTool === 'page_numbers' && selectedPdf && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <label className="block">
                  <span className="mb-1 block text-xs text-[var(--dv-text-muted)]">Position</span>
                  <select
                    value={pgNumPos}
                    onChange={(e) => setPgNumPos(e.target.value as 'bottom-center' | 'bottom-right' | 'top-right')}
                    className="h-10 w-full rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 text-sm"
                  >
                    <option value="bottom-center">Bottom center</option>
                    <option value="bottom-right">Bottom right</option>
                    <option value="top-right">Top right</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-[var(--dv-text-muted)]">Style</span>
                  <select
                    value={pgNumFormat}
                    onChange={(e) => setPgNumFormat(e.target.value as 'number' | 'page-of-total')}
                    className="h-10 w-full rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 text-sm"
                  >
                    <option value="page-of-total">Page 1 of N</option>
                    <option value="number">1, 2, 3…</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-[var(--dv-text-muted)]">Start number</span>
                  <input
                    type="number"
                    min={1}
                    value={pgNumStart}
                    onChange={(e) => setPgNumStart(Math.max(1, Number(e.target.value) || 1))}
                    className="h-10 w-full rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 font-mono-num text-sm"
                  />
                </label>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handlePageNumbers}
                className="h-11 rounded-xl bg-[var(--dv-accent)] px-6 text-sm font-medium text-white dark:text-[#041C14]"
              >
                Stamp Page Numbers
              </button>
            </div>
          )}

          {activeTool === 'sign_pdf' && selectedPdf && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--dv-text-muted)]">
                  <span>Draw your signature below</span>
                  <button type="button" onClick={clearSignaturePad} className="text-[var(--dv-accent)] hover:underline">
                    Clear pad
                  </button>
                </div>
                <canvas
                  ref={sigCanvasRef}
                  width={560}
                  height={160}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    const ctx = e.currentTarget.getContext('2d');
                    if (!ctx) return;
                    const pt = getSigPoint(e);
                    ctx.strokeStyle = '#111827';
                    ctx.lineWidth = 3.2;
                    ctx.lineCap = 'round';
                    ctx.lineJoin = 'round';
                    ctx.beginPath();
                    ctx.moveTo(pt.x, pt.y);
                    sigDrawingRef.current = true;
                    setSigHasInk(true);
                  }}
                  onPointerMove={(e) => {
                    if (!sigDrawingRef.current) return;
                    const ctx = e.currentTarget.getContext('2d');
                    if (!ctx) return;
                    const pt = getSigPoint(e);
                    ctx.lineTo(pt.x, pt.y);
                    ctx.stroke();
                  }}
                  onPointerUp={() => {
                    sigDrawingRef.current = false;
                  }}
                  className="h-40 w-full cursor-crosshair touch-none rounded-xl border border-[var(--dv-border-strong)] bg-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <label className="block">
                  <span className="mb-1 block text-xs text-[var(--dv-text-muted)]">Page (1–{selectedPdf.pageCount})</span>
                  <input
                    type="number"
                    min={1}
                    max={selectedPdf.pageCount}
                    value={sigPage}
                    onChange={(e) => setSigPage(Math.max(1, Math.min(selectedPdf.pageCount, Number(e.target.value) || 1)))}
                    className="h-10 w-full rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 font-mono-num text-sm"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-[var(--dv-text-muted)]">Corner</span>
                  <select
                    value={sigPos}
                    onChange={(e) => setSigPos(e.target.value as 'bottom-right' | 'bottom-left' | 'bottom-center')}
                    className="h-10 w-full rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 text-sm"
                  >
                    <option value="bottom-right">Bottom right</option>
                    <option value="bottom-center">Bottom center</option>
                    <option value="bottom-left">Bottom left</option>
                  </select>
                </label>
                <label className="block text-xs text-[var(--dv-text-muted)]">
                  Size ({sigWidthPt}pt)
                  <input
                    type="range"
                    min={80}
                    max={240}
                    value={sigWidthPt}
                    onChange={(e) => setSigWidthPt(Number(e.target.value))}
                    className="mt-2 w-full accent-[#10b981]"
                  />
                </label>
              </div>
              <button
                type="button"
                disabled={busy || !sigHasInk}
                onClick={handleSignPdf}
                className="h-11 rounded-xl bg-[var(--dv-accent)] px-6 text-sm font-medium text-white disabled:opacity-40 dark:text-[#041C14]"
              >
                Stamp Signature onto PDF
              </button>
            </div>
          )}

          {activeTool === 'grayscale' && selectedPdf && (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-[var(--dv-text-muted)]">
                Converts color pages into crisp high-contrast black-and-white sheets to save printer ink and reduce file size.
              </p>
              <label className="block text-xs text-[var(--dv-text-muted)]">
                Contrast boost ({grayContrast.toFixed(2)}×)
                <input
                  type="range"
                  min={1}
                  max={1.6}
                  step={0.05}
                  value={grayContrast}
                  onChange={(e) => setGrayContrast(Number(e.target.value))}
                  className="mt-2 block w-full max-w-xs accent-[#10b981]"
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={handleGrayscale}
                className="h-11 rounded-xl bg-[var(--dv-accent)] px-6 text-sm font-medium text-white dark:text-[#041C14]"
              >
                Convert to Grayscale
              </button>
            </div>
          )}

          {activeTool === 'nup_layout' && selectedPdf && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 max-w-md">
                {([2, 4] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setNupCount(n)}
                    className={`rounded-xl border p-4 text-left ${
                      nupCount === n
                        ? 'border-[var(--dv-accent)] bg-[var(--dv-accent-soft)]'
                        : 'border-[var(--dv-border)] bg-[var(--dv-surface-alt)]'
                    }`}
                  >
                    <p className="font-mono-num text-sm font-semibold">{n}-Up Handout</p>
                    <p className="mt-1 text-xs text-[var(--dv-text-muted)]">
                      {n === 2 ? 'Landscape A4 · 2 side-by-side' : 'Portrait A4 · 2×2 grid'}
                    </p>
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleNUp}
                className="h-11 rounded-xl bg-[var(--dv-accent)] px-6 text-sm font-medium text-white dark:text-[#041C14]"
              >
                Build Handout PDF
              </button>
            </div>
          )}

          {activeTool === 'pdf_to_text' && selectedPdf && (
            <div className="space-y-4">
              <button
                type="button"
                disabled={busy}
                onClick={handlePdfToText}
                className="h-11 rounded-xl bg-[var(--dv-accent)] px-6 text-sm font-medium text-white dark:text-[#041C14]"
              >
                Extract Text
              </button>
              {extractedText && (
                <div className="space-y-2">
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(extractedText);
                        onToast('success', 'Copied extracted text');
                      }}
                      className="flex h-9 items-center gap-1.5 rounded-lg border border-[var(--dv-border)] px-3 text-xs"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDownload(
                          new TextEncoder().encode(extractedText),
                          `${sanitizeFileName(selectedPdf.title)}.txt`,
                          'text/plain'
                        )
                      }
                      className="flex h-9 items-center gap-1.5 rounded-lg border border-[var(--dv-accent)] px-3 text-xs text-[var(--dv-accent)]"
                    >
                      <Download className="h-3.5 w-3.5" /> Download .txt
                    </button>
                  </div>
                  <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] p-4 font-mono-num text-xs leading-relaxed">
                    {extractedText}
                  </pre>
                </div>
              )}
            </div>
          )}

          {activeTool === 'info' && selectedPdf && (
            <dl className="divide-y divide-[var(--dv-border)] rounded-xl border border-[var(--dv-border)] text-sm">
              {[
                ['File Name', selectedPdf.fileName],
                ['Embedded Title', metaTitle || '—'],
                ['Author', metaAuthor || selectedPdf.author || '—'],
                ['Subject', metaSubject || '—'],
                ['Keywords', metaKeywords || '—'],
                ['Creator', metaCreator || '—'],
                ['Page Count', String(selectedPdf.pageCount)],
                ['File Size', formatBytes(selectedPdf.size)],
                ['SHA-256 Prefix ID', selectedPdf.fingerprint],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-4 px-4 py-3">
                  <dt className="text-[var(--dv-text-muted)]">{k}</dt>
                  <dd className="truncate font-mono-num text-xs text-[var(--dv-text)]">{v}</dd>
                </div>
              ))}
            </dl>
          )}

          {/* Progress & Result */}
          {progress && (
            <div className="mt-6 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] p-4">
              <div className="flex items-center justify-between text-xs">
                <span>{progress.label}</span>
                <span className="font-mono-num">{progress.pct}%</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--dv-surface)]">
                <div
                  className="h-full bg-[var(--dv-accent)] transition-all"
                  style={{ width: `${progress.pct}%` }}
                />
              </div>
            </div>
          )}

          {resultNote && (
            <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-4 py-3 text-xs leading-relaxed text-[var(--dv-text)]">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dv-accent)]" />
              <span>{resultNote}</span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
