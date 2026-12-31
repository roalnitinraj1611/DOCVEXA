import { useRef, useState } from 'react';
import {
  Download,
  FolderOpen,
  Lock,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  AppSettings,
  FolderSource,
  PdfScrollMode,
  ReaderTheme,
  SortOption,
} from '../types/docvexa';
import { formatBytes, formatRelativeDate, hashPin } from '../lib/format';
import { BrandMark } from './BrandMark';

interface SettingsViewProps {
  settings: AppSettings;
  folders: FolderSource[];
  storageBytes: number;
  documentCount: number;
  onUpdateSettings: (next: AppSettings) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onClearHistory: () => void;
  onRestoreSamples: () => void;
  onWipeLibrary: () => void;
  onTriggerImportFolder: () => void;
  onRemoveFolder: (id: string) => void;
  onLockNow: () => void;
}

export function SettingsView({
  settings,
  folders,
  storageBytes,
  documentCount,
  onUpdateSettings,
  onExportBackup,
  onImportBackup,
  onClearHistory,
  onRestoreSamples,
  onWipeLibrary,
  onTriggerImportFolder,
  onRemoveFolder,
  onLockNow,
}: SettingsViewProps) {
  const backupInputRef = useRef<HTMLInputElement>(null);
  const [pinDraft, setPinDraft] = useState('');
  const [pinError, setPinError] = useState('');
  const [showLicenses, setShowLicenses] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'history' | 'wipe' | null>(null);

  const handleSetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinDraft)) {
      setPinError('Enter exactly 4 numeric digits.');
      return;
    }
    const { hash, salt } = await hashPin(pinDraft);
    onUpdateSettings({
      ...settings,
      appLockEnabled: true,
      appLockHash: hash,
      appLockSalt: salt,
    });
    setPinDraft('');
    setPinError('');
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-12">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--dv-text)]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--dv-text-muted)]">
          Appearance, reading defaults, local storage, security lock, and backup preferences.
        </p>
      </div>

      {/* Appearance & Reading Defaults */}
      <section className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)]">
        <div className="border-b border-[var(--dv-border)] px-6 py-4">
          <h2 className="font-display text-lg font-semibold text-[var(--dv-text)]">
            Appearance & Reader Defaults
          </h2>
        </div>
        <div className="divide-y divide-[var(--dv-border)] px-6">
          <div className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div>
              <p className="text-sm font-medium text-[var(--dv-text)]">Global Theme</p>
              <p className="text-xs text-[var(--dv-text-muted)]">
                Switch between Midnight Obsidian and Daylight Paper across all screens.
              </p>
            </div>
            <div className="flex items-center rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] p-1">
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    theme: 'dark',
                  })
                }
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                  settings.theme === 'dark'
                    ? 'bg-[var(--dv-surface)] text-[var(--dv-text)]'
                    : 'text-[var(--dv-text-muted)]'
                }`}
              >
                <Moon className="h-3.5 w-3.5" /> Dark
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    theme: 'light',
                  })
                }
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                  settings.theme === 'light'
                    ? 'bg-[var(--dv-surface)] text-[var(--dv-text)]'
                    : 'text-[var(--dv-text-muted)]'
                }`}
              >
                <Sun className="h-3.5 w-3.5" /> Light
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div>
              <p className="text-sm font-medium text-[var(--dv-text)]">Default Reader Paper</p>
              <p className="text-xs text-[var(--dv-text-muted)]">
                Initial surface tone when opening PDFs, EPUBs, or text files.
              </p>
            </div>
            <select
              value={settings.defaultReaderTheme}
              onChange={(e) =>
                onUpdateSettings({ ...settings, defaultReaderTheme: e.target.value as ReaderTheme })
              }
              className="h-10 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 text-sm text-[var(--dv-text)]"
            >
              <option value="dark">Dark</option>
              <option value="sepia">Sepia</option>
              <option value="light">Light</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div>
              <p className="text-sm font-medium text-[var(--dv-text)]">Default PDF Layout</p>
              <p className="text-xs text-[var(--dv-text-muted)]">
                Continuous vertical scroll, single page, or dual-page spread.
              </p>
            </div>
            <select
              value={settings.defaultPdfMode}
              onChange={(e) =>
                onUpdateSettings({ ...settings, defaultPdfMode: e.target.value as PdfScrollMode })
              }
              className="h-10 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 text-sm text-[var(--dv-text)]"
            >
              <option value="vertical">Vertical Scroll</option>
              <option value="single">Single Page</option>
              <option value="dual">Dual Page</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div>
              <p className="text-sm font-medium text-[var(--dv-text)]">Default Library Sort</p>
              <p className="text-xs text-[var(--dv-text-muted)]">
                How documents are ordered when you open your library.
              </p>
            </div>
            <select
              value={settings.defaultSort}
              onChange={(e) =>
                onUpdateSettings({ ...settings, defaultSort: e.target.value as SortOption })
              }
              className="h-10 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 text-sm text-[var(--dv-text)]"
            >
              <option value="recent">Recently opened</option>
              <option value="name">Name (A–Z)</option>
              <option value="date">Date modified</option>
              <option value="size">File size</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div>
              <p className="text-sm font-medium text-[var(--dv-text)]">Daily Reading Goal</p>
              <p className="text-xs text-[var(--dv-text-muted)]">
                Used to measure your daily progress bar in Statistics.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={5}
                max={300}
                value={settings.readingGoalMinutes}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    readingGoalMinutes: Math.max(5, Math.min(300, Number(e.target.value) || 30)),
                  })
                }
                className="h-10 w-24 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3 text-right font-mono-num text-sm text-[var(--dv-text)]"
              />
              <span className="text-xs text-[var(--dv-text-muted)]">min</span>
            </div>
          </div>
        </div>
      </section>

      {/* Privacy & App Lock */}
      <section className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)]">
        <div className="border-b border-[var(--dv-border)] px-6 py-4">
          <h2 className="font-display text-lg font-semibold text-[var(--dv-text)]">
            Security & App Lock
          </h2>
        </div>
        <div className="space-y-4 p-6">
          <div className="flex items-start gap-3 text-xs leading-relaxed text-[var(--dv-text-muted)]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dv-accent)]" />
            <p>
              PIN locking uses a salted SHA-256 digest stored locally in IndexedDB. It guards app access on shared devices; for cryptographic file encryption, use the Vault Seal tool inside PDF Tools (AES-256-GCM).
            </p>
          </div>

          {settings.appLockEnabled ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--dv-accent)]/40 bg-[var(--dv-accent-soft)] p-4">
              <div className="flex items-center gap-2.5 text-sm font-medium text-[var(--dv-text)]">
                <Lock className="h-4 w-4 text-[var(--dv-accent)]" />
                4-digit App Lock is active
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onLockNow}
                  className="h-9 rounded-lg border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] px-3.5 text-xs font-medium text-[var(--dv-text)]"
                >
                  Lock Now
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      appLockEnabled: false,
                      appLockHash: undefined,
                      appLockSalt: undefined,
                    })
                  }
                  className="flex h-9 items-center gap-1.5 rounded-lg border border-rose-500/40 px-3.5 text-xs font-medium text-rose-500"
                >
                  <Unlock className="h-3.5 w-3.5" /> Disable Lock
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSetPin} className="flex flex-wrap items-center gap-3">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pinDraft}
                onChange={(e) => {
                  setPinDraft(e.target.value.replace(/\D/g, ''));
                  setPinError('');
                }}
                placeholder="Set 4-digit PIN"
                className="h-10 w-44 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-3.5 font-mono-num text-sm tracking-widest text-[var(--dv-text)] focus:border-[var(--dv-accent)] focus:outline-none"
              />
              <button
                type="submit"
                className="h-10 rounded-xl bg-[var(--dv-accent)] px-4 text-sm font-medium text-white dark:text-[#041C14]"
              >
                Enable App Lock
              </button>
              {pinError && <p className="text-xs text-rose-500">{pinError}</p>}
            </form>
          )}
        </div>
      </section>

      {/* Scanned Folders & Local Storage */}
      <section className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)]">
        <div className="flex items-center justify-between border-b border-[var(--dv-border)] px-6 py-4">
          <h2 className="font-display text-lg font-semibold text-[var(--dv-text)]">
            Folders & Local Storage
          </h2>
          <span className="font-mono-num text-xs text-[var(--dv-text-muted)]">
            {documentCount} files · {formatBytes(storageBytes)}
          </span>
        </div>
        <div className="space-y-4 p-6">
          {folders.length === 0 ? (
            <p className="text-sm text-[var(--dv-text-muted)]">
              No folders scanned yet. Use Scan Folder to import supported documents from an entire local folder while automatically skipping duplicates.
            </p>
          ) : (
            <div className="divide-y divide-[var(--dv-border)] rounded-xl border border-[var(--dv-border)]">
              {folders.map((f) => (
                <div key={f.id} className="flex items-center justify-between gap-4 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <FolderOpen className="h-4 w-4 text-[var(--dv-accent)]" />
                    <div>
                      <p className="text-sm font-medium text-[var(--dv-text)]">{f.name}</p>
                      <p className="text-xs text-[var(--dv-text-muted)]">
                        {f.fileCount} imported · Scanned {formatRelativeDate(f.lastScannedAt)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveFolder(f.id)}
                    className="rounded-md p-1.5 text-[var(--dv-text-muted)] hover:text-rose-500"
                    title="Forget folder record"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={onTriggerImportFolder}
              className="flex h-10 items-center gap-2 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface-alt)] px-4 text-sm font-medium text-[var(--dv-text)] hover:border-[var(--dv-accent)]"
            >
              <FolderOpen className="h-4 w-4" />
              Scan Folder
            </button>
            <button
              type="button"
              onClick={onExportBackup}
              className="flex h-10 items-center gap-2 rounded-xl border border-[var(--dv-border)] px-4 text-sm font-medium text-[var(--dv-text)] hover:border-[var(--dv-accent)]"
            >
              <Download className="h-4 w-4" />
              Export Metadata Backup
            </button>
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="flex h-10 items-center gap-2 rounded-xl border border-[var(--dv-border)] px-4 text-sm font-medium text-[var(--dv-text)] hover:border-[var(--dv-accent)]"
            >
              <Upload className="h-4 w-4" />
              Restore Backup
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportBackup(f);
                e.target.value = '';
              }}
            />
          </div>

          <div className="flex flex-wrap gap-2.5 border-t border-[var(--dv-border)] pt-4">
            <button
              type="button"
              onClick={onRestoreSamples}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-[var(--dv-border)] px-3 text-xs font-medium text-[var(--dv-text-muted)] hover:text-[var(--dv-text)]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Restore Starter Library
            </button>
            <button
              type="button"
              onClick={() => setConfirmAction('history')}
              className="flex h-10 items-center gap-1.5 rounded-lg border border-[var(--dv-border)] px-3.5 text-xs font-medium text-[var(--dv-text-muted)] hover:text-[var(--dv-text)]"
            >
              Clear Reading History
            </button>
            <button
              type="button"
              onClick={() => setConfirmAction('wipe')}
              className="flex h-10 items-center gap-1.5 rounded-lg border border-rose-500/40 px-3.5 text-xs font-medium text-rose-500 hover:bg-rose-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" /> Wipe All Local Data
            </button>
          </div>
        </div>
      </section>

      {/* About & Open-Source Licenses */}
      <section className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <BrandMark size={44} />
            <div>
              <h2 className="font-display text-xl font-semibold text-[var(--dv-text)]">
                DOCVEXA
              </h2>
              <p className="text-xs text-[var(--dv-text-muted)]">
                Read. Manage. Organize. Create. · Offline-first document studio
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowLicenses((v) => !v)}
            className="text-xs font-medium text-[var(--dv-accent)] hover:underline"
          >
            {showLicenses ? 'Hide open-source licenses' : 'View open-source licenses'}
          </button>
        </div>

        {showLicenses && (
          <div className="mt-4 grid grid-cols-1 gap-2 border-t border-[var(--dv-border)] pt-4 text-xs text-[var(--dv-text-muted)] sm:grid-cols-2">
            <p>React & React DOM — MIT License</p>
            <p>pdfjs-dist (Mozilla PDF.js) — Apache-2.0</p>
            <p>pdf-lib — MIT License</p>
            <p>JSZip — MIT / GPLv3 dual license</p>
            <p>Mammoth (DOCX parser) — BSD-2-Clause</p>
            <p>SheetJS (xlsx) — Apache-2.0</p>
            <p>Recharts — MIT License</p>
            <p>Lucide Icons — ISC License</p>
          </div>
        )}
      </section>

      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-6">
            <h3 className="font-display text-xl font-semibold text-[var(--dv-text)]">
              {confirmAction === 'wipe' ? 'Wipe All Local Data?' : 'Clear Reading History?'}
            </h3>
            <p className="mt-2 text-sm text-[var(--dv-text-muted)]">
              {confirmAction === 'wipe'
                ? 'This will permanently remove all imported documents, annotations, bookmarks, collections, reading stats, and settings stored in this browser.'
                : 'This will remove all locally recorded reading sessions and chart statistics. Your documents will stay safe.'}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="h-10 rounded-xl border border-[var(--dv-border)] px-4 text-sm text-[var(--dv-text-muted)] hover:text-[var(--dv-text)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmAction === 'wipe') onWipeLibrary();
                  else onClearHistory();
                  setConfirmAction(null);
                }}
                className="h-10 rounded-xl bg-rose-600 px-5 text-sm font-medium text-white hover:bg-rose-700"
              >
                {confirmAction === 'wipe' ? 'Wipe Everything' : 'Clear History'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
