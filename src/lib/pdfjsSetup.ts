import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

let configured = false;

export function getPdfJs() {
  if (!configured) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
    configured = true;
  }
  return pdfjsLib;
}

export async function openPdfDocument(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const pdfjs = getPdfJs();
  // Clone bytes so pdfjs transferring the buffer to worker never detaches the caller's ArrayBuffer
  const copy = data.slice(0);
  const task = pdfjs.getDocument({
    data: new Uint8Array(copy),
    useSystemFonts: true,
  });
  return task.promise;
}

export async function closePdfDocument(doc: PDFDocumentProxy | null | undefined): Promise<void> {
  if (!doc) return;
  try {
    await doc.cleanup();
  } catch {
    // ignore cleanup errors
  }
  const maybeDestroy = (doc as unknown as { destroy?: () => Promise<void> | void }).destroy;
  if (typeof maybeDestroy === 'function') {
    try {
      await maybeDestroy.call(doc);
    } catch {
      // ignore destroy errors
    }
  }
}

export async function getPdfPageCount(data: ArrayBuffer): Promise<number> {
  try {
    const doc = await openPdfDocument(data);
    const count = doc.numPages;
    await closePdfDocument(doc);
    return count;
  } catch {
    return 0;
  }
}

export async function renderPdfPageThumbnail(
  data: ArrayBuffer,
  pageNum: number,
  targetWidth = 220
): Promise<string> {
  const doc = await openPdfDocument(data);
  try {
    const page = await doc.getPage(Math.min(Math.max(1, pageNum), doc.numPages));
    const baseVp = page.getViewport({ scale: 1 });
    const scale = targetWidth / baseVp.width;
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    await closePdfDocument(doc);
  }
}
