import { useState } from 'react';
import {
  BookOpen,
  FileImage,
  FileSpreadsheet,
  FileText,
  Presentation,
  File,
} from 'lucide-react';
import { DocCategory, DocumentRecord } from '../types/docvexa';
import { CATEGORY_LABELS } from '../lib/format';

const CATEGORY_SURFACE: Record<DocCategory, { bg: string; ink: string }> = {
  pdf: { bg: 'from-[#162620] to-[#0D1512]', ink: '#34D399' },
  epub: { bg: 'from-[#242018] to-[#12100C]', ink: '#D4B475' },
  word: { bg: 'from-[#16212A] to-[#0E141A]', ink: '#60A5FA' },
  excel: { bg: 'from-[#14261E] to-[#0C1712]', ink: '#34D399' },
  ppt: { bg: 'from-[#2A1D16] to-[#17100C]', ink: '#E59B6D' },
  image: { bg: 'from-[#1E1C26] to-[#121017]', ink: '#A78BFA' },
  text: { bg: 'from-[#1C2120] to-[#101413]', ink: '#A6B5AE' },
  other: { bg: 'from-[#1D2020] to-[#111414]', ink: '#94A39D' },
};

function CategoryIcon({ category, className }: { category: DocCategory; className?: string }) {
  switch (category) {
    case 'epub':
      return <BookOpen className={className} />;
    case 'excel':
      return <FileSpreadsheet className={className} />;
    case 'ppt':
      return <Presentation className={className} />;
    case 'image':
      return <FileImage className={className} />;
    case 'pdf':
    case 'word':
    case 'text':
      return <FileText className={className} />;
    default:
      return <File className={className} />;
  }
}

export function DocCover({
  doc,
  className = '',
  compact = false,
}: {
  doc: DocumentRecord;
  className?: string;
  compact?: boolean;
}) {
  const [imgErr, setImgErr] = useState(false);
  const style = CATEGORY_SURFACE[doc.category] || CATEGORY_SURFACE.other;

  if (doc.coverUrl && !imgErr) {
    return (
      <div
        className={`relative overflow-hidden bg-[var(--dv-surface-alt)] ${className}`}
      >
        <img
          src={doc.coverUrl}
          alt={doc.title}
          referrerPolicy="no-referrer"
          onError={() => setImgErr(true)}
          className="h-full w-full object-cover"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
        {!compact && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3.5 text-white">
            <div className="text-[11px] font-mono-num tracking-wider text-white/80">
              {doc.extension.toUpperCase()} · {doc.pageCount}{' '}
              {doc.category === 'epub' ? 'ch' : doc.category === 'ppt' ? 'sl' : 'p'}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden bg-gradient-to-br ${style.bg} text-white ${
        compact ? 'p-2.5' : 'p-4'
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <CategoryIcon category={doc.category} className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
        {!compact && (
          <span
            className="text-[11px] font-mono-num uppercase tracking-wider"
            style={{ color: style.ink }}
          >
            {doc.extension || CATEGORY_LABELS[doc.category]}
          </span>
        )}
      </div>
      {!compact && (
        <div className="space-y-1.5">
          <div className="h-px w-8 bg-white/25" />
          <p className="font-display text-sm leading-snug text-white/95 line-clamp-3">
            {doc.title}
          </p>
          {doc.author && (
            <p className="truncate text-[11px] text-white/60">{doc.author}</p>
          )}
        </div>
      )}
    </div>
  );
}
