import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import { AnnotationRecord } from '../types/docvexa';
import { closePdfDocument, openPdfDocument } from './pdfjsSetup';

export interface PdfMetadataInput {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string;
  creator?: string;
}

export async function mergePdfs(
  buffers: ArrayBuffer[],
  onProgress?: (pct: number, label: string) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const merged = await PDFDocument.create();
  for (let i = 0; i < buffers.length; i++) {
    onProgress?.(Math.round((i / buffers.length) * 90), `Merging file ${i + 1} of ${buffers.length}`);
    const src = await PDFDocument.load(buffers[i].slice(0), { ignoreEncryption: false });
    const pages = await merged.copyPages(src, src.getPageIndices());
    for (const p of pages) merged.addPage(p);
  }
  onProgress?.(96, 'Finalizing merged document');
  const bytes = await merged.save({ useObjectStreams: true });
  onProgress?.(100, 'Complete');
  return { bytes, pageCount: merged.getPageCount() };
}

export async function extractPdfPages(
  buffer: ArrayBuffer,
  pageNumbers1Based: number[],
  onProgress?: (pct: number, label: string) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  onProgress?.(20, 'Reading source PDF');
  const src = await PDFDocument.load(buffer.slice(0));
  const total = src.getPageCount();
  const validIndices = pageNumbers1Based
    .filter((p) => p >= 1 && p <= total)
    .map((p) => p - 1);
  if (!validIndices.length) throw new Error('Select at least one valid page number.');
  const out = await PDFDocument.create();
  onProgress?.(60, `Extracting ${validIndices.length} page(s)`);
  const copied = await out.copyPages(src, validIndices);
  copied.forEach((p) => out.addPage(p));
  const bytes = await out.save({ useObjectStreams: true });
  onProgress?.(100, 'Complete');
  return { bytes, pageCount: out.getPageCount() };
}

export async function splitPdfIntoSinglePages(
  buffer: ArrayBuffer,
  selectedPages1Based?: number[],
  onProgress?: (pct: number, label: string) => void
): Promise<Array<{ pageNumber: number; bytes: Uint8Array }>> {
  const src = await PDFDocument.load(buffer.slice(0));
  const total = src.getPageCount();
  const targets =
    selectedPages1Based && selectedPages1Based.length
      ? selectedPages1Based.filter((p) => p >= 1 && p <= total)
      : Array.from({ length: total }, (_, i) => i + 1);
  const results: Array<{ pageNumber: number; bytes: Uint8Array }> = [];
  for (let i = 0; i < targets.length; i++) {
    const pNum = targets[i];
    onProgress?.(Math.round(((i + 1) / targets.length) * 100), `Splitting page ${pNum}`);
    const single = await PDFDocument.create();
    const [copied] = await single.copyPages(src, [pNum - 1]);
    single.addPage(copied);
    results.push({ pageNumber: pNum, bytes: await single.save({ useObjectStreams: true }) });
  }
  return results;
}

export async function rotatePdfPages(
  buffer: ArrayBuffer,
  angleDelta: 90 | 180 | 270,
  targetPages1Based?: number[]
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const doc = await PDFDocument.load(buffer.slice(0));
  const total = doc.getPageCount();
  const targets = targetPages1Based && targetPages1Based.length
    ? new Set(targetPages1Based.filter((p) => p >= 1 && p <= total))
    : null;
  for (let i = 0; i < total; i++) {
    if (!targets || targets.has(i + 1)) {
      const page = doc.getPage(i);
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + angleDelta) % 360));
    }
  }
  return { bytes: await doc.save({ useObjectStreams: true }), pageCount: total };
}

export async function reorderPdfPages(
  buffer: ArrayBuffer,
  newOrder1Based: number[]
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  return extractPdfPages(buffer, newOrder1Based);
}

export async function compressPdf(
  buffer: ArrayBuffer,
  mode: 'lossless' | 'balanced' | 'compact',
  onProgress?: (pct: number, label: string) => void
): Promise<{ bytes: Uint8Array; pageCount: number; originalSize: number }> {
  const originalSize = buffer.byteLength;
  if (mode === 'lossless') {
    onProgress?.(40, 'Rewriting PDF object streams');
    const doc = await PDFDocument.load(buffer.slice(0));
    const bytes = await doc.save({ useObjectStreams: true });
    onProgress?.(100, 'Complete');
    return { bytes, pageCount: doc.getPageCount(), originalSize };
  }

  // Rasterize each page at reduced scale & JPEG quality for real size reduction on image-heavy PDFs
  const scale = mode === 'compact' ? 1.15 : 1.5;
  const quality = mode === 'compact' ? 0.56 : 0.75;
  const pdfJsDoc = await openPdfDocument(buffer);
  const out = await PDFDocument.create();
  try {
    for (let i = 1; i <= pdfJsDoc.numPages; i++) {
      onProgress?.(Math.round((i / pdfJsDoc.numPages) * 90), `Optimizing page ${i} of ${pdfJsDoc.numPages}`);
      const page = await pdfJsDoc.getPage(i);
      const origVp = page.getViewport({ scale: 1 });
      const renderVp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(renderVp.width);
      canvas.height = Math.ceil(renderVp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: renderVp }).promise;
      const jpegDataUrl = canvas.toDataURL('image/jpeg', quality);
      const jpegBytes = Uint8Array.from(atob(jpegDataUrl.split(',')[1]), (c) => c.charCodeAt(0));
      const embedded = await out.embedJpg(jpegBytes);
      const newPage = out.addPage([origVp.width, origVp.height]);
      newPage.drawImage(embedded, { x: 0, y: 0, width: origVp.width, height: origVp.height });
    }
  } finally {
    await closePdfDocument(pdfJsDoc);
  }
  const bytes = await out.save({ useObjectStreams: true });
  onProgress?.(100, 'Complete');
  return { bytes, pageCount: out.getPageCount(), originalSize };
}

export type ScanFilterMode = 'original' | 'magic_bw' | 'high_contrast';

async function applyScanFilterToImage(
  file: File,
  filter: ScanFilterMode
): Promise<{ pngBytes: ArrayBuffer }> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const loadedImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = bitmapUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = loadedImg.naturalWidth;
    canvas.height = loadedImg.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(loadedImg, 0, 0);

    if (filter !== 'original') {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = imgData.data;
      // Compute mean luminance for adaptive threshold in Magic B&W
      let sum = 0;
      const sampleStep = Math.max(1, Math.floor(d.length / 4 / 20000));
      let count = 0;
      for (let p = 0; p < d.length; p += 4 * sampleStep) {
        sum += 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
        count++;
      }
      const mean = count > 0 ? sum / count : 140;
      const threshold = Math.max(95, Math.min(200, mean * 0.88));

      for (let p = 0; p < d.length; p += 4) {
        const lum = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
        if (filter === 'magic_bw') {
          const val = lum > threshold ? 255 : Math.max(0, Math.round((lum / threshold) * 110));
          d[p] = val;
          d[p + 1] = val;
          d[p + 2] = val;
        } else {
          // High contrast document boost while preserving color highlights
          for (let c = 0; c < 3; c++) {
            const v = (d[p + c] - 128) * 1.38 + 146;
            d[p + c] = Math.max(0, Math.min(255, Math.round(v)));
          }
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image encode failed'))), 'image/png')
    );
    return { pngBytes: await blob.arrayBuffer() };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export async function imagesToPdf(
  files: File[],
  options: { pageSize: 'a4' | 'letter' | 'fit'; margin: number; scanFilter?: ScanFilterMode },
  onProgress?: (pct: number, label: string) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const out = await PDFDocument.create();
  const sizes = {
    a4: { w: 595.28, h: 841.89 },
    letter: { w: 612, h: 792 },
  };
  const filter = options.scanFilter ?? 'original';
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(
      Math.round(((i + 0.5) / files.length) * 95),
      filter === 'original' ? `Embedding ${file.name}` : `Scanning ${file.name}`
    );
    let img;
    if (filter !== 'original') {
      const { pngBytes } = await applyScanFilterToImage(file, filter);
      img = await out.embedPng(pngBytes);
    } else if (file.type === 'image/png' || file.name.toLowerCase().endsWith('.png')) {
      img = await out.embedPng(await file.arrayBuffer());
    } else if (
      file.type === 'image/jpeg' ||
      file.name.toLowerCase().endsWith('.jpg') ||
      file.name.toLowerCase().endsWith('.jpeg')
    ) {
      img = await out.embedJpg(await file.arrayBuffer());
    } else {
      const { pngBytes } = await applyScanFilterToImage(file, 'original');
      img = await out.embedPng(pngBytes);
    }

    if (options.pageSize === 'fit') {
      const p = out.addPage([img.width + options.margin * 2, img.height + options.margin * 2]);
      p.drawImage(img, { x: options.margin, y: options.margin, width: img.width, height: img.height });
    } else {
      const dim = sizes[options.pageSize];
      const landscape = img.width > img.height;
      const pw = landscape ? dim.h : dim.w;
      const ph = landscape ? dim.w : dim.h;
      const maxW = Math.max(20, pw - options.margin * 2);
      const maxH = Math.max(20, ph - options.margin * 2);
      const ratio = Math.min(maxW / img.width, maxH / img.height);
      const drawW = img.width * ratio;
      const drawH = img.height * ratio;
      const p = out.addPage([pw, ph]);
      p.drawImage(img, {
        x: (pw - drawW) / 2,
        y: (ph - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }
  onProgress?.(100, 'Complete');
  return { bytes: await out.save({ useObjectStreams: true }), pageCount: out.getPageCount() };
}

export async function pdfToImages(
  buffer: ArrayBuffer,
  options: { format: 'png' | 'jpeg'; scale: number; pages?: number[] },
  onProgress?: (pct: number, label: string) => void
): Promise<Array<{ pageNumber: number; dataUrl: string; blob: Blob }>> {
  const doc = await openPdfDocument(buffer);
  const targets =
    options.pages && options.pages.length
      ? options.pages.filter((p) => p >= 1 && p <= doc.numPages)
      : Array.from({ length: doc.numPages }, (_, i) => i + 1);
  const results: Array<{ pageNumber: number; dataUrl: string; blob: Blob }> = [];
  try {
    for (let i = 0; i < targets.length; i++) {
      const pNum = targets[i];
      onProgress?.(Math.round(((i + 1) / targets.length) * 100), `Rendering page ${pNum}`);
      const page = await doc.getPage(pNum);
      const vp = page.getViewport({ scale: options.scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
      const mime = options.format === 'png' ? 'image/png' : 'image/jpeg';
      const dataUrl = canvas.toDataURL(mime, 0.92);
      const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), mime, 0.92));
      results.push({ pageNumber: pNum, dataUrl, blob });
    }
  } finally {
    await closePdfDocument(doc);
  }
  return results;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return [0.06, 0.73, 0.51];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export async function watermarkPdf(
  buffer: ArrayBuffer,
  options: {
    text: string;
    opacity: number;
    fontSize: number;
    angle: number;
    colorHex: string;
    position: 'center' | 'top' | 'bottom';
  }
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const doc = await PDFDocument.load(buffer.slice(0));
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const [r, g, b] = hexToRgbTuple(options.colorHex);
  const pages = doc.getPages();
  for (const page of pages) {
    const { width, height } = page.getSize();
    const tw = font.widthOfTextAtSize(options.text, options.fontSize);
    const x =
      options.position === 'center'
        ? width / 2 - (tw / 2) * Math.cos((options.angle * Math.PI) / 180)
        : (width - tw) / 2;
    const y =
      options.position === 'top'
        ? height - options.fontSize * 2
        : options.position === 'bottom'
          ? options.fontSize * 1.4
          : height / 2 - (tw / 2) * Math.sin((options.angle * Math.PI) / 180);
    page.drawText(options.text, {
      x,
      y,
      size: options.fontSize,
      font,
      color: rgb(r, g, b),
      opacity: Math.max(0.05, Math.min(1, options.opacity)),
      rotate: degrees(options.angle),
    });
  }
  return { bytes: await doc.save({ useObjectStreams: true }), pageCount: pages.length };
}

export async function readPdfMetadata(buffer: ArrayBuffer): Promise<PdfMetadataInput & { pageCount: number }> {
  const doc = await PDFDocument.load(buffer.slice(0));
  return {
    pageCount: doc.getPageCount(),
    title: doc.getTitle() ?? '',
    author: doc.getAuthor() ?? '',
    subject: doc.getSubject() ?? '',
    keywords: doc.getKeywords() ?? '',
    creator: doc.getCreator() ?? '',
  };
}

export async function updatePdfMetadata(
  buffer: ArrayBuffer,
  meta: PdfMetadataInput
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const doc = await PDFDocument.load(buffer.slice(0));
  if (meta.title !== undefined) doc.setTitle(meta.title);
  if (meta.author !== undefined) doc.setAuthor(meta.author);
  if (meta.subject !== undefined) doc.setSubject(meta.subject);
  if (meta.keywords !== undefined) {
    doc.setKeywords(meta.keywords.split(',').map((k) => k.trim()).filter(Boolean));
  }
  if (meta.creator !== undefined) doc.setCreator(meta.creator);
  doc.setModificationDate(new Date());
  return { bytes: await doc.save({ useObjectStreams: true }), pageCount: doc.getPageCount() };
}

export async function flattenAnnotationsToPdf(
  buffer: ArrayBuffer,
  annotations: AnnotationRecord[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(buffer.slice(0));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();

  for (const ann of annotations) {
    const page = pages[ann.page - 1];
    if (!page) continue;
    const { width, height } = page.getSize();
    const [r, g, b] = hexToRgbTuple(ann.color);
    const col = rgb(r, g, b);

    if ((ann.type === 'pen' || ann.type === 'highlighter') && ann.points && ann.points.length > 1) {
      for (let i = 1; i < ann.points.length; i++) {
        const a = ann.points[i - 1];
        const c = ann.points[i];
        page.drawLine({
          start: { x: a.x * width, y: height - a.y * height },
          end: { x: c.x * width, y: height - c.y * height },
          thickness: ann.strokeWidth * 1.15,
          color: col,
          opacity: ann.opacity,
        });
      }
    } else if ((ann.type === 'underline' || ann.type === 'strikethrough') && ann.rect) {
      const yPos = height - (ann.rect.y + ann.rect.h / 2) * height;
      page.drawLine({
        start: { x: ann.rect.x * width, y: yPos },
        end: { x: (ann.rect.x + ann.rect.w) * width, y: yPos },
        thickness: Math.max(1.5, ann.strokeWidth),
        color: col,
        opacity: ann.opacity,
      });
    } else if (ann.type === 'rect' && ann.rect) {
      page.drawRectangle({
        x: ann.rect.x * width,
        y: height - (ann.rect.y + ann.rect.h) * height,
        width: ann.rect.w * width,
        height: ann.rect.h * height,
        borderColor: col,
        borderWidth: Math.max(1.5, ann.strokeWidth * 0.7),
        opacity: ann.opacity,
      });
    } else if (ann.type === 'circle' && ann.rect) {
      page.drawEllipse({
        x: (ann.rect.x + ann.rect.w / 2) * width,
        y: height - (ann.rect.y + ann.rect.h / 2) * height,
        xScale: (ann.rect.w / 2) * width,
        yScale: (ann.rect.h / 2) * height,
        borderColor: col,
        borderWidth: Math.max(1.5, ann.strokeWidth * 0.7),
        opacity: ann.opacity,
      });
    } else if (ann.type === 'note' && ann.rect && ann.text) {
      const nx = ann.rect.x * width;
      const ny = height - ann.rect.y * height;
      page.drawRectangle({
        x: nx,
        y: ny - 26,
        width: Math.min(200, width - nx - 12),
        height: 26,
        color: rgb(0.98, 0.96, 0.85),
        borderColor: col,
        borderWidth: 1,
        opacity: 0.95,
      });
      page.drawText(ann.text.slice(0, 60), {
        x: nx + 6,
        y: ny - 16,
        size: 9,
        font,
        color: rgb(0.1, 0.12, 0.11),
      });
    }
  }
  return doc.save({ useObjectStreams: true });
}

// Real Web Crypto AES-256-GCM local encrypted vault file (.dvxlock)
export async function encryptFileToVault(
  buffer: ArrayBuffer,
  originalFileName: string,
  passphrase: string
): Promise<Uint8Array> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const header = new TextEncoder().encode(
    JSON.stringify({ app: 'DOCVEXA_VAULT', v: 1, name: originalFileName, createdAt: Date.now() })
  );
  const headerLen = new Uint8Array(4);
  new DataView(headerLen.buffer).setUint32(0, header.byteLength, false);

  const combinedPayload = new Uint8Array(4 + header.byteLength + buffer.byteLength);
  combinedPayload.set(headerLen, 0);
  combinedPayload.set(header, 4);
  combinedPayload.set(new Uint8Array(buffer), 4 + header.byteLength);

  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, combinedPayload);
  const magic = new TextEncoder().encode('DVX1');
  const out = new Uint8Array(4 + 16 + 12 + ciphertext.byteLength);
  out.set(magic, 0);
  out.set(salt, 4);
  out.set(iv, 20);
  out.set(new Uint8Array(ciphertext), 32);
  return out;
}

export async function decryptVaultFile(
  vaultBytes: ArrayBuffer,
  passphrase: string
): Promise<{ fileName: string; data: ArrayBuffer }> {
  const view = new Uint8Array(vaultBytes);
  const magic = new TextDecoder().decode(view.slice(0, 4));
  if (magic !== 'DVX1') {
    throw new Error('Not a valid DOCVEXA encrypted vault file.');
  }
  const salt = view.slice(4, 20);
  const iv = view.slice(20, 32);
  const ciphertext = view.slice(32);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
  } catch {
    throw new Error('Incorrect passphrase or damaged vault file.');
  }
  const pView = new Uint8Array(plaintext);
  const headerLen = new DataView(plaintext).getUint32(0, false);
  const meta = JSON.parse(new TextDecoder().decode(pView.slice(4, 4 + headerLen)));
  const data = plaintext.slice(4 + headerLen);
  return { fileName: meta.name || 'unlocked.pdf', data };
}

export async function addPageNumbersToPdf(
  buffer: ArrayBuffer,
  options: {
    position: 'bottom-center' | 'bottom-right' | 'top-right';
    format: 'number' | 'page-of-total';
    startAt: number;
    fontSize: number;
  }
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const doc = await PDFDocument.load(buffer.slice(0));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length + options.startAt - 1;

  pages.forEach((page, idx) => {
    const { width, height } = page.getSize();
    const num = options.startAt + idx;
    const label = options.format === 'page-of-total' ? `Page ${num} of ${total}` : `${num}`;
    const tw = font.widthOfTextAtSize(label, options.fontSize);
    const margin = 26;
    const x =
      options.position === 'bottom-center'
        ? (width - tw) / 2
        : width - tw - margin;
    const y =
      options.position === 'top-right'
        ? height - margin - options.fontSize
        : margin;

    page.drawText(label, {
      x,
      y,
      size: options.fontSize,
      font,
      color: rgb(0.28, 0.32, 0.3),
    });
  });

  return { bytes: await doc.save({ useObjectStreams: true }), pageCount: pages.length };
}

export async function signPdfWithImage(
  buffer: ArrayBuffer,
  signaturePngDataUrl: string,
  options: {
    pageNumber1Based: number;
    position: 'bottom-right' | 'bottom-left' | 'bottom-center';
    widthPt: number;
  }
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const doc = await PDFDocument.load(buffer.slice(0));
  const pages = doc.getPages();
  const idx = Math.max(0, Math.min(pages.length - 1, options.pageNumber1Based - 1));
  const target = pages[idx];
  const { width } = target.getSize();

  const pngBytes = Uint8Array.from(atob(signaturePngDataUrl.split(',')[1]), (c) => c.charCodeAt(0));
  const sigImage = await doc.embedPng(pngBytes);
  const ratio = sigImage.height / Math.max(1, sigImage.width);
  const drawW = options.widthPt;
  const drawH = drawW * ratio;
  const margin = 36;
  const x =
    options.position === 'bottom-left'
      ? margin
      : options.position === 'bottom-center'
        ? (width - drawW) / 2
        : width - drawW - margin;

  target.drawImage(sigImage, { x, y: margin, width: drawW, height: drawH });
  return { bytes: await doc.save({ useObjectStreams: true }), pageCount: pages.length };
}

export async function convertPdfToGrayscale(
  buffer: ArrayBuffer,
  contrastBoost = 1.15,
  onProgress?: (pct: number, label: string) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const pdfJsDoc = await openPdfDocument(buffer);
  const out = await PDFDocument.create();
  try {
    for (let i = 1; i <= pdfJsDoc.numPages; i++) {
      onProgress?.(Math.round((i / pdfJsDoc.numPages) * 92), `Converting page ${i} of ${pdfJsDoc.numPages}`);
      const page = await pdfJsDoc.getPage(i);
      const origVp = page.getViewport({ scale: 1 });
      const renderVp = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(renderVp.width);
      canvas.height = Math.ceil(renderVp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: renderVp }).promise;

      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const px = imgData.data;
      for (let p = 0; p < px.length; p += 4) {
        let lum = 0.299 * px[p] + 0.587 * px[p + 1] + 0.114 * px[p + 2];
        lum = (lum - 128) * contrastBoost + 128;
        const clamped = Math.max(0, Math.min(255, Math.round(lum)));
        px[p] = clamped;
        px[p + 1] = clamped;
        px[p + 2] = clamped;
      }
      ctx.putImageData(imgData, 0, 0);

      const jpegUrl = canvas.toDataURL('image/jpeg', 0.78);
      const jpegBytes = Uint8Array.from(atob(jpegUrl.split(',')[1]), (c) => c.charCodeAt(0));
      const embedded = await out.embedJpg(jpegBytes);
      const newPage = out.addPage([origVp.width, origVp.height]);
      newPage.drawImage(embedded, { x: 0, y: 0, width: origVp.width, height: origVp.height });
    }
  } finally {
    await closePdfDocument(pdfJsDoc);
  }
  onProgress?.(100, 'Complete');
  return { bytes: await out.save({ useObjectStreams: true }), pageCount: out.getPageCount() };
}

export async function createNUpPdf(
  buffer: ArrayBuffer,
  perSheet: 2 | 4,
  onProgress?: (pct: number, label: string) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const src = await PDFDocument.load(buffer.slice(0));
  const out = await PDFDocument.create();
  const total = src.getPageCount();
  const embedded = await out.embedPages(src.getPages());

  // Landscape A4 for 2-up, Portrait A4 for 4-up
  const sheetW = perSheet === 2 ? 841.89 : 595.28;
  const sheetH = perSheet === 2 ? 595.28 : 841.89;
  const cols = 2;
  const rows = perSheet === 2 ? 1 : 2;
  const pad = 20;
  const cellW = (sheetW - pad * (cols + 1)) / cols;
  const cellH = (sheetH - pad * (rows + 1)) / rows;

  for (let i = 0; i < total; i += perSheet) {
    onProgress?.(Math.round(((i + 1) / total) * 95), `Building handout sheet ${Math.floor(i / perSheet) + 1}`);
    const sheet = out.addPage([sheetW, sheetH]);
    for (let slot = 0; slot < perSheet; slot++) {
      const idx = i + slot;
      if (idx >= embedded.length) break;
      const p = embedded[idx];
      const col = slot % cols;
      const row = Math.floor(slot / cols);
      const scale = Math.min(cellW / p.width, cellH / p.height);
      const w = p.width * scale;
      const h = p.height * scale;
      const x = pad + col * (cellW + pad) + (cellW - w) / 2;
      const y = sheetH - (pad + (row + 1) * cellH + row * pad) + (cellH - h) / 2;
      sheet.drawPage(p, { x, y, width: w, height: h });
      sheet.drawRectangle({
        x,
        y,
        width: w,
        height: h,
        borderColor: rgb(0.82, 0.82, 0.82),
        borderWidth: 0.6,
      });
    }
  }
  onProgress?.(100, 'Complete');
  return { bytes: await out.save({ useObjectStreams: true }), pageCount: out.getPageCount() };
}

export async function extractTextFromPdf(
  buffer: ArrayBuffer,
  onProgress?: (pct: number, label: string) => void
): Promise<string> {
  const doc = await openPdfDocument(buffer);
  const chunks: string[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      onProgress?.(Math.round((i / doc.numPages) * 100), `Reading text on page ${i}`);
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      chunks.push(`--- Page ${i} ---\n${pageText || '(No selectable text found — scanned image page)'}`);
    }
  } finally {
    await closePdfDocument(doc);
  }
  return chunks.join('\n\n');
}
