import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { db } from '../db/storage';
import { CollectionRecord, DocumentRecord, ReadingSessionRecord } from '../types/docvexa';
import { computeFingerprint, makeId } from './format';

export const ASSET_COVERS = {
  icon: '/src/assets/images/docvexa_play_icon_1798372343807.jpg',
  arch: '/src/assets/images/cover_architecture_brief_1798370395500.jpg',
  craft: '/src/assets/images/cover_quiet_craft_1798370395859.jpg',
  library: '/src/assets/images/cover_emerald_library_1798370397572.jpg',
};

async function createSamplePdf(): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  doc.setTitle('Annual Architecture Brief');
  doc.setAuthor('DOCVEXA Studio Press');
  doc.setSubject('Offline-First Spatial Systems & Document Craft');
  doc.setKeywords(['architecture', 'systems', 'offline', 'design']);
  doc.setCreator('DOCVEXA PDF Engine');

  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const emerald = rgb(0.06, 0.56, 0.41);
  const gold = rgb(0.71, 0.57, 0.34);
  const charcoal = rgb(0.11, 0.14, 0.13);
  const muted = rgb(0.4, 0.45, 0.42);
  const paper = rgb(0.98, 0.975, 0.96);

  // Page 1 — Cover
  const p1 = doc.addPage([595, 842]);
  p1.drawRectangle({ x: 0, y: 0, width: 595, height: 842, color: rgb(0.05, 0.07, 0.065) });
  p1.drawRectangle({ x: 56, y: 740, width: 58, height: 2, color: gold });
  p1.drawText('ANNUAL EDITION  ·  2026', { x: 56, y: 758, size: 10, font: sansBold, color: gold });
  p1.drawText('Annual Architecture', { x: 56, y: 540, size: 42, font: serifBold, color: rgb(0.95, 0.96, 0.95) });
  p1.drawText('Brief & Field Guide', { x: 56, y: 492, size: 42, font: serifBold, color: rgb(0.95, 0.96, 0.95) });
  p1.drawText('Designing calm, resilient local-first document environments', {
    x: 56,
    y: 446,
    size: 14,
    font: sans,
    color: rgb(0.65, 0.72, 0.68),
  });
  p1.drawLine({ start: { x: 56, y: 120 }, end: { x: 539, y: 120 }, thickness: 0.75, color: rgb(0.18, 0.25, 0.22) });
  p1.drawText('DOCVEXA STUDIO PRESS', { x: 56, y: 92, size: 10, font: sansBold, color: emerald });
  p1.drawText('5 Pages  ·  Vector PDF  ·  Offline Edition', { x: 365, y: 92, size: 9, font: sans, color: rgb(0.55, 0.62, 0.58) });

  const chapters = [
    {
      num: '01',
      title: 'Principles of Offline Sovereignty',
      lead: 'Documents deserve permanence independent of remote servers, account walls, or volatile subscriptions.',
      body: [
        'Local-first software reverses the fragile dependency model of modern cloud suites. Rather than renting access to your own archive, files live directly on the device you hold, indexed inside structured local storage and instantly reachable on flights, trains, and disconnected studios.',
        'True reliability starts with format transparency. Portable Document Format (PDF) preserves spatial geometry down to the sub-point, while EPUB structures long-form prose for fluid typography across phones, tablets, and desktop monitors.',
        'Every manipulation — merging packets, rotating scans, extracting chapters, embedding watermarks, or annotating margins — should execute on-device and leave the original source file untouched unless explicitly replaced.',
      ],
      table: [
        ['Principle', 'Implementation', 'User Benefit'],
        ['Zero Cloud', 'IndexedDB local binary store', 'Instant load, full privacy'],
        ['Non-Destructive', 'Separate annotation overlay', 'Original PDF stays intact'],
        ['Portability', 'Standard PDF & EPUB export', 'Readable everywhere'],
      ],
    },
    {
      num: '02',
      title: 'Typography & Reading Ergonomics',
      lead: 'Great reading software disappears behind balanced measure, crisp optical contrast, and restful paper surfaces.',
      body: [
        'Sustained reading demands visual restraint. High-contrast midnight obsidian reduces glare during late-evening study, while warm archival sepia softens bright daytime reflections without draining saturation.',
        'Optimal line measure rests between 60 and 75 characters. Excessively wide columns force tiring horizontal eye travel; overly cramped layouts fragment thought continuity. Generous vertical spacing guides cadence across dense technical briefs.',
        'Bookmarking and lightweight margin notes transform passive consumption into active synthesis, helping readers jump directly back to critical references weeks after a session concludes.',
      ],
      table: [
        ['Theme Mode', 'Background', 'Recommended Context'],
        ['Midnight Obsidian', '#0B0E0D', 'Evening & low-light focus'],
        ['Warm Sepia', '#F4ECD8', 'Extended book sessions'],
        ['Archival Paper', '#FAF9F6', 'Daylight & technical charts'],
      ],
    },
    {
      num: '03',
      title: 'Non-Destructive Annotation Workflows',
      lead: 'Mark up pages freely with pen strokes, translucent highlighters, shapes, and pinned margin commentary.',
      body: [
        'Traditional editors bake every pen stroke directly into the source file stream, risking corruption or irreversible loss of clean originals. By isolating annotations in a structured coordinate layer keyed by normalized page ratios, marks remain crisp at every zoom level.',
        'When it is time to share a reviewed draft with colleagues, flattening generates a fresh annotated PDF copy — preserving both the pristine archival document and the shareable review edition side by side.',
        'Keyboard shortcuts, eraser hit-testing, and stroke thickness selectors make reviewing long contracts, research papers, and architectural specs effortless.',
      ],
      table: [
        ['Tool', 'Layer Type', 'Export Support'],
        ['Freehand Pen', 'Normalized polyline vector', 'Flattens cleanly'],
        ['Highlighter', 'Translucent wide stroke', 'Preserves text legibility'],
        ['Pinned Note', 'Anchored text box', 'Summary & callout card'],
      ],
    },
    {
      num: '04',
      title: 'Privacy, Security & Long-Term Archives',
      lead: 'Quiet security protects sensitive reading libraries without demanding accounts or uploading keys to third parties.',
      body: [
        'Optional PIN locking adds a swift physical boundary for shared devices, hashed locally using salted SHA-256 digests so the passcode itself is never persisted in plain text.',
        'For transporting confidential files across untrusted channels, AES-256-GCM vault sealing wraps any document with a PBKDF2-derived cryptographic key inside the browser using the native Web Crypto API.',
        'Metadata backups export your collections, bookmarks, annotations, and reading history to a single transparent JSON file — easy to audit, move, or restore anytime.',
      ],
      table: [
        ['Safeguard', 'Mechanism', 'Key Guarantee'],
        ['App Lock', 'Salted SHA-256 digest', 'Zero plaintext storage'],
        ['Vault Seal', 'AES-256-GCM + PBKDF2', 'Authenticated encryption'],
        ['Backup', 'Portable JSON snapshot', 'No vendor lock-in'],
      ],
    },
  ];

  for (const ch of chapters) {
    const p = doc.addPage([595, 842]);
    p.drawRectangle({ x: 0, y: 0, width: 595, height: 842, color: paper });
    p.drawText(`CHAPTER ${ch.num}`, { x: 56, y: 782, size: 9, font: sansBold, color: emerald });
    p.drawLine({ start: { x: 56, y: 772 }, end: { x: 539, y: 772 }, thickness: 0.6, color: rgb(0.84, 0.82, 0.78) });
    p.drawText(ch.title, { x: 56, y: 730, size: 24, font: serifBold, color: charcoal });
    p.drawText(ch.lead, { x: 56, y: 695, size: 12, font: serif, color: muted, maxWidth: 483, lineHeight: 17 });

    let y = 635;
    for (const para of ch.body) {
      p.drawText(para, { x: 56, y, size: 11, font: sans, color: charcoal, maxWidth: 483, lineHeight: 17 });
      y -= 86;
    }

    // Simple clean archival table
    const tableTop = 320;
    p.drawRectangle({ x: 56, y: tableTop - 26, width: 483, height: 28, color: rgb(0.92, 0.91, 0.88) });
    const cols = [66, 200, 380];
    ch.table[0].forEach((header, idx) => {
      p.drawText(header, { x: cols[idx], y: tableTop - 16, size: 9, font: sansBold, color: charcoal });
    });
    ch.table.slice(1).forEach((row, rIdx) => {
      const ry = tableTop - 54 - rIdx * 30;
      p.drawLine({ start: { x: 56, y: ry - 8 }, end: { x: 539, y: ry - 8 }, thickness: 0.4, color: rgb(0.84, 0.82, 0.78) });
      row.forEach((cell, cIdx) => {
        p.drawText(cell, {
          x: cols[cIdx],
          y: ry,
          size: 9.5,
          font: cIdx === 0 ? sansBold : sans,
          color: cIdx === 0 ? emerald : charcoal,
        });
      });
    });

    p.drawLine({ start: { x: 56, y: 58 }, end: { x: 539, y: 58 }, thickness: 0.5, color: rgb(0.84, 0.82, 0.78) });
    p.drawText('Annual Architecture Brief', { x: 56, y: 40, size: 8.5, font: sans, color: muted });
    p.drawText(`Page ${parseInt(ch.num, 10) + 1} of 5`, { x: 486, y: 40, size: 8.5, font: sans, color: muted });
  }

  const saved = await doc.save();
  return saved.buffer.slice(saved.byteOffset, saved.byteOffset + saved.byteLength) as ArrayBuffer;
}

async function createSampleEpub(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  const chapters = [
    {
      id: 'ch1',
      title: '1. The Architecture of Quiet Attention',
      paragraphs: [
        'Modern work rarely collapses from a lack of tools. It collapses from an excess of interruptions disguised as productivity. Every unread badge, modal popup, and forced login extracts a quiet tax from the mind before a single sentence is read.',
        'When we build a personal reading room — physical or digital — the primary material is silence. A quiet shelf invites depth. You open a volume not to browse a feed, but to finish a thought.',
        'Deep reading is a form of craft. Like carpentry or bookbinding, it requires a steady surface, honest light, and tools that never try to outshine the work placed upon them.',
      ],
    },
    {
      id: 'ch2',
      title: '2. Keeping Books You Actually Own',
      paragraphs: [
        'A library scattered across expiring browser tabs is not a library. True stewardship begins when documents live in open formats you can carry across decades: PDF for fixed layout, EPUB for reflowable prose, CSV for tabular records, and plain text for timeless field notes.',
        'By keeping metadata — highlights, bookmarks, collections, and reading progress — separated cleanly from source binaries, you can reorganize shelves freely without risking a single corrupted page.',
        'Reviewing what you already own often yields more clarity than downloading another dozen articles you may never open.',
      ],
    },
    {
      id: 'ch3',
      title: '3. Rituals for Daily Reading',
      paragraphs: [
        'Consistency outweighs volume. Twenty uninterrupted minutes each morning builds an annual shelf of finished monographs, technical manuals, and classic essays.',
        'Pair your reading time with a deliberate theme: sepia parchment during bright afternoon travel, midnight obsidian before sleep. Small cues tell your attention that the next half hour belongs solely to the page.',
        'Close each session by writing one concise bookmark note — a single sentence capturing where the argument turned. Tomorrow you will re-enter the chapter in seconds.',
      ],
    },
  ];

  const manifestItems = chapters
    .map((c) => `<item id="${c.id}" href="${c.id}.xhtml" media-type="application/xhtml+xml"/>`)
    .join('\n    ');
  const spineItems = chapters.map((c) => `<itemref idref="${c.id}"/>`).join('\n    ');

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:docvexa:quiet-craft-2026</dc:identifier>
    <dc:title>The Quiet Craft of Focus</dc:title>
    <dc:creator>Elena Vance</dc:creator>
    <dc:language>en</dc:language>
    <dc:description>Essays on deep reading, personal archives, and calm offline workspaces.</dc:description>
  </metadata>
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    ${manifestItems}
  </manifest>
  <spine toc="ncx">
    ${spineItems}
  </spine>
</package>`
  );

  const navPoints = chapters
    .map(
      (c, i) => `
    <navPoint id="np-${i + 1}" playOrder="${i + 1}">
      <navLabel><text>${c.title}</text></navLabel>
      <content src="${c.id}.xhtml"/>
    </navPoint>`
    )
    .join('');

  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <docTitle><text>The Quiet Craft of Focus</text></docTitle>
  <navMap>${navPoints}
  </navMap>
</ncx>`
  );

  for (const ch of chapters) {
    const body = ch.paragraphs.map((p) => `<p>${p}</p>`).join('\n    ');
    zip.file(
      `OEBPS/${ch.id}.xhtml`,
      `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>${ch.title}</title></head>
  <body>
    <h1>${ch.title}</h1>
    ${body}
  </body>
</html>`
    );
  }

  return zip.generateAsync({ type: 'arraybuffer' });
}

function createSampleCsv(): ArrayBuffer {
  const csv = [
    'Department,Category,Q1 Planned,Q2 Planned,Q3 Actual,Q4 Forecast,Status',
    'Product Design,Typography & Licenses,1800,1800,1650,1800,On Track',
    'Engineering,Build Tooling,4200,4500,4320,4400,On Track',
    'Editorial Press,Print Proofs,2400,3100,2950,3200,Review',
    'Archive Storage,Hardware Drives,1500,1200,1180,1500,On Track',
    'Security Audit,Penetration Testing,3200,0,3400,1200,Complete',
    'Localization,Manual Translations,950,1400,1320,1600,On Track',
    'Community,Documentation Hosting,600,600,590,650,On Track',
    'Research,User Reading Studies,2100,2400,2280,2500,On Track',
  ].join('\n');
  const encoded = new TextEncoder().encode(csv);
  return encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength) as ArrayBuffer;
}

function createSampleTxt(): ArrayBuffer {
  const txt = `FIELD NOTES — OFFLINE SYSTEMS
=============================

Date: December 2026
Author: Studio Archive

1. Local Indexing Strategy
--------------------------
Every imported file is fingerprinted using a fast SHA-256 prefix
digest plus byte size so duplicate copies inside nested folders
are skipped cleanly without reading entire multi-hundred-megabyte
archives into memory.

2. Supported Reader Engines
---------------------------
• PDF        — Native canvas rendering, search, thumbnails, outline,
               and separate vector annotation overlays.
• EPUB       — Reflowable chapter unpacking with custom serif/sans
               typefaces, line spacing, margins, and paper themes.
• DOCX       — Direct local conversion to readable formatted prose.
• XLSX / CSV — Multi-worksheet grid navigation and instant cell search.
• PPTX       — Slide deck extraction with presentation mode.
• TXT / MD   — Clean distraction-free reading with bookmarks.
• Images     — Zoom, rotate, fit screen, and PDF conversion.

3. Keyboard Shortcuts in Reader
-------------------------------
Arrow Left / Right  : Previous / Next page or slide
+ / -               : Zoom in / out
F                   : Toggle fullscreen focus mode
Esc                 : Return to library
`;
  const encoded = new TextEncoder().encode(txt);
  return encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength) as ArrayBuffer;
}

export async function seedSampleLibraryIfEmpty(): Promise<boolean> {
  const existing = await db.listDocuments();
  if (existing.length > 0) return false;
  await seedSampleDocuments();
  return true;
}

export async function seedSampleDocuments(): Promise<void> {
  const now = Date.now();
  const day = 86400000;

  const colResearch: CollectionRecord = {
    id: makeId('col'),
    name: 'Architecture & Focus',
    description: 'Core monographs, briefs, and studio field notes.',
    color: '#10b981',
    createdAt: now - 10 * day,
  };
  const colOps: CollectionRecord = {
    id: makeId('col'),
    name: 'Quarterly Operations',
    description: 'Budgets, schedules, and planning sheets.',
    color: '#c9a96e',
    createdAt: now - 6 * day,
  };
  await db.saveCollection(colResearch);
  await db.saveCollection(colOps);

  const [pdfBuf, epubBuf] = await Promise.all([createSamplePdf(), createSampleEpub()]);
  const csvBuf = createSampleCsv();
  const txtBuf = createSampleTxt();

  const docs: Array<{ doc: DocumentRecord; data: ArrayBuffer }> = [
    {
      doc: {
        id: 'sample_arch_pdf',
        title: 'Annual Architecture Brief',
        fileName: 'Annual Architecture Brief.pdf',
        extension: 'pdf',
        mimeType: 'application/pdf',
        category: 'pdf',
        size: pdfBuf.byteLength,
        pageCount: 5,
        fingerprint: await computeFingerprint('Annual Architecture Brief.pdf', pdfBuf.byteLength, pdfBuf),
        author: 'DOCVEXA Studio Press',
        subject: 'Offline-First Spatial Systems & Document Craft',
        coverUrl: ASSET_COVERS.arch,
        isFavorite: true,
        isPrivate: false,
        collectionIds: [colResearch.id],
        openCount: 7,
        currentPage: 2,
        scrollProgress: 0.4,
        addedAt: now - 9 * day,
        modifiedAt: now - 2 * day,
        lastOpenedAt: now - 3 * 3600000,
        isSample: true,
      },
      data: pdfBuf,
    },
    {
      doc: {
        id: 'sample_focus_epub',
        title: 'The Quiet Craft of Focus',
        fileName: 'The Quiet Craft of Focus.epub',
        extension: 'epub',
        mimeType: 'application/epub+zip',
        category: 'epub',
        size: epubBuf.byteLength,
        pageCount: 3,
        fingerprint: await computeFingerprint('The Quiet Craft of Focus.epub', epubBuf.byteLength, epubBuf),
        author: 'Elena Vance',
        subject: 'Deep reading, personal archives, and calm offline workspaces',
        coverUrl: ASSET_COVERS.craft,
        isFavorite: true,
        isPrivate: false,
        collectionIds: [colResearch.id],
        openCount: 5,
        currentPage: 1,
        currentChapter: 0,
        scrollProgress: 0.35,
        addedAt: now - 7 * day,
        modifiedAt: now - 5 * day,
        lastOpenedAt: now - 14 * 3600000,
        isSample: true,
      },
      data: epubBuf,
    },
    {
      doc: {
        id: 'sample_budget_csv',
        title: 'Q4 Budget & Allocation',
        fileName: 'Q4 Budget & Allocation.csv',
        extension: 'csv',
        mimeType: 'text/csv',
        category: 'excel',
        size: csvBuf.byteLength,
        pageCount: 1,
        fingerprint: await computeFingerprint('Q4 Budget & Allocation.csv', csvBuf.byteLength, csvBuf),
        author: 'Finance Desk',
        isFavorite: false,
        isPrivate: false,
        collectionIds: [colOps.id],
        openCount: 3,
        currentPage: 1,
        scrollProgress: 0.2,
        addedAt: now - 4 * day,
        modifiedAt: now - 1 * day,
        lastOpenedAt: now - 26 * 3600000,
        isSample: true,
      },
      data: csvBuf,
    },
    {
      doc: {
        id: 'sample_notes_txt',
        title: 'Field Notes — Offline Systems',
        fileName: 'Field Notes — Offline Systems.txt',
        extension: 'txt',
        mimeType: 'text/plain',
        category: 'text',
        size: txtBuf.byteLength,
        pageCount: 1,
        fingerprint: await computeFingerprint('Field Notes — Offline Systems.txt', txtBuf.byteLength, txtBuf),
        author: 'Studio Archive',
        isFavorite: false,
        isPrivate: false,
        collectionIds: [colResearch.id],
        openCount: 2,
        currentPage: 1,
        scrollProgress: 0.5,
        addedAt: now - 2 * day,
        modifiedAt: now - 2 * day,
        lastOpenedAt: now - 48 * 3600000,
        isSample: true,
      },
      data: txtBuf,
    },
  ];

  for (const item of docs) {
    await db.saveDocument(item.doc, item.data);
  }

  // Starter bookmark on the sample PDF
  await db.saveBookmark({
    id: makeId('bm'),
    documentId: 'sample_arch_pdf',
    label: 'Principles of Offline Sovereignty',
    page: 2,
    note: 'Core table comparing zero-cloud storage tradeoffs.',
    createdAt: now - 2 * day,
  });

  // Realistic initial reading sessions across the last 5 days so Analytics chart renders with real data
  const starterSessions: ReadingSessionRecord[] = [
    {
      id: makeId('ses'),
      documentId: 'sample_arch_pdf',
      documentTitle: 'Annual Architecture Brief',
      category: 'pdf',
      startedAt: now - 5 * day,
      endedAt: now - 5 * day + 22 * 60000,
      durationSec: 22 * 60,
      pagesRead: 2,
    },
    {
      id: makeId('ses'),
      documentId: 'sample_focus_epub',
      documentTitle: 'The Quiet Craft of Focus',
      category: 'epub',
      startedAt: now - 3 * day,
      endedAt: now - 3 * day + 34 * 60000,
      durationSec: 34 * 60,
      pagesRead: 1,
    },
    {
      id: makeId('ses'),
      documentId: 'sample_budget_csv',
      documentTitle: 'Q4 Budget & Allocation',
      category: 'excel',
      startedAt: now - 2 * day,
      endedAt: now - 2 * day + 14 * 60000,
      durationSec: 14 * 60,
      pagesRead: 1,
    },
    {
      id: makeId('ses'),
      documentId: 'sample_arch_pdf',
      documentTitle: 'Annual Architecture Brief',
      category: 'pdf',
      startedAt: now - 1 * day,
      endedAt: now - 1 * day + 28 * 60000,
      durationSec: 28 * 60,
      pagesRead: 3,
    },
    {
      id: makeId('ses'),
      documentId: 'sample_focus_epub',
      documentTitle: 'The Quiet Craft of Focus',
      category: 'epub',
      startedAt: now - 3 * 3600000,
      endedAt: now - 3 * 3600000 + 19 * 60000,
      durationSec: 19 * 60,
      pagesRead: 1,
    },
  ];
  for (const s of starterSessions) await db.saveSession(s);
}
