import { useState } from 'react';
import { ASSET_COVERS } from '../lib/sampleLibrary';

export function BrandMark({ size = 32 }: { size?: number }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        className="shrink-0 rounded-lg"
        aria-hidden="true"
      >
        <rect width="36" height="36" rx="9" fill="#0B0E0D" />
        <path d="M8 9H14L18 22L22 9H28L20.5 28H15.5L8 9Z" fill="#10B981" />
        <path d="M18 22L22 9H25L19.5 26" stroke="#C9A96E" strokeWidth="1.2" fill="none" />
      </svg>
    );
  }

  return (
    <img
      src={ASSET_COVERS.icon}
      alt="DOCVEXA"
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="shrink-0 rounded-lg object-cover border border-[var(--dv-border)]"
      style={{ width: size, height: size }}
    />
  );
}
