import {
  AnnotationRecord,
  AppSettings,
  BookmarkRecord,
  CollectionRecord,
  DocumentBlobRecord,
  DocumentRecord,
  FolderSource,
  ReadingSessionRecord,
} from '../types/docvexa';

const DB_NAME = 'docvexa_offline_db';
const DB_VERSION = 1;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  defaultReaderTheme: 'light',
  defaultPdfMode: 'vertical',
  defaultSort: 'recent',
  epubFontFamily: 'serif',
  epubFontSize: 18,
  epubLineHeight: 1.72,
  epubMargin: 32,
  appLockEnabled: false,
  readingGoalMinutes: 30,
};

const STORES = {
  documents: 'documents',
  blobs: 'blobs',
  folders: 'folders',
  bookmarks: 'bookmarks',
  annotations: 'annotations',
  sessions: 'sessions',
  collections: 'collections',
  settings: 'settings',
} as const;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.documents)) {
        const s = db.createObjectStore(STORES.documents, { keyPath: 'id' });
        s.createIndex('category', 'category', { unique: false });
        s.createIndex('fingerprint', 'fingerprint', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.blobs)) {
        db.createObjectStore(STORES.blobs, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.folders)) {
        db.createObjectStore(STORES.folders, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.bookmarks)) {
        const s = db.createObjectStore(STORES.bookmarks, { keyPath: 'id' });
        s.createIndex('documentId', 'documentId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.annotations)) {
        const s = db.createObjectStore(STORES.annotations, { keyPath: 'id' });
        s.createIndex('documentId', 'documentId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.sessions)) {
        const s = db.createObjectStore(STORES.sessions, { keyPath: 'id' });
        s.createIndex('documentId', 'documentId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.collections)) {
        db.createObjectStore(STORES.collections, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.settings)) {
        db.createObjectStore(STORES.settings, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAll<T>(storeName: string): Promise<T[]> {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readonly');
  return reqToPromise(tx.objectStore(storeName).getAll() as IDBRequest<T[]>);
}

async function putOne<T>(storeName: string, value: T): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  await reqToPromise(tx.objectStore(storeName).put(value));
}

async function deleteOne(storeName: string, key: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  await reqToPromise(tx.objectStore(storeName).delete(key));
}

async function clearStore(storeName: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  await reqToPromise(tx.objectStore(storeName).clear());
}

export const db = {
  // Documents
  async listDocuments(): Promise<DocumentRecord[]> {
    return getAll<DocumentRecord>(STORES.documents);
  },

  async saveDocument(doc: DocumentRecord, data?: ArrayBuffer): Promise<void> {
    const database = await openDB();
    const stores = data ? [STORES.documents, STORES.blobs] : [STORES.documents];
    const tx = database.transaction(stores, 'readwrite');
    tx.objectStore(STORES.documents).put(doc);
    if (data) {
      const blobRecord: DocumentBlobRecord = {
        id: doc.id,
        data,
        mimeType: doc.mimeType,
      };
      tx.objectStore(STORES.blobs).put(blobRecord);
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async updateDocument(doc: DocumentRecord): Promise<void> {
    return putOne(STORES.documents, doc);
  },

  async getDocumentBlob(id: string): Promise<ArrayBuffer | null> {
    const database = await openDB();
    const tx = database.transaction(STORES.blobs, 'readonly');
    const record = await reqToPromise(tx.objectStore(STORES.blobs).get(id) as IDBRequest<DocumentBlobRecord | undefined>);
    return record?.data ?? null;
  },

  async permanentlyDeleteDocument(id: string): Promise<void> {
    const database = await openDB();
    const tx = database.transaction(
      [STORES.documents, STORES.blobs, STORES.bookmarks, STORES.annotations],
      'readwrite'
    );
    tx.objectStore(STORES.documents).delete(id);
    tx.objectStore(STORES.blobs).delete(id);

    const bStore = tx.objectStore(STORES.bookmarks);
    const bReq = bStore.index('documentId').getAllKeys(id);
    bReq.onsuccess = () => {
      for (const k of bReq.result) bStore.delete(k);
    };

    const aStore = tx.objectStore(STORES.annotations);
    const aReq = aStore.index('documentId').getAllKeys(id);
    aReq.onsuccess = () => {
      for (const k of aReq.result) aStore.delete(k);
    };

    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  // Folders
  async listFolders(): Promise<FolderSource[]> {
    return getAll<FolderSource>(STORES.folders);
  },
  async saveFolder(folder: FolderSource): Promise<void> {
    return putOne(STORES.folders, folder);
  },
  async deleteFolder(id: string): Promise<void> {
    return deleteOne(STORES.folders, id);
  },

  // Bookmarks
  async listBookmarks(): Promise<BookmarkRecord[]> {
    return getAll<BookmarkRecord>(STORES.bookmarks);
  },
  async saveBookmark(bm: BookmarkRecord): Promise<void> {
    return putOne(STORES.bookmarks, bm);
  },
  async deleteBookmark(id: string): Promise<void> {
    return deleteOne(STORES.bookmarks, id);
  },

  // Annotations
  async listAnnotations(): Promise<AnnotationRecord[]> {
    return getAll<AnnotationRecord>(STORES.annotations);
  },
  async saveAnnotation(ann: AnnotationRecord): Promise<void> {
    return putOne(STORES.annotations, ann);
  },
  async deleteAnnotation(id: string): Promise<void> {
    return deleteOne(STORES.annotations, id);
  },
  async deleteAnnotationsForDocument(documentId: string): Promise<void> {
    const database = await openDB();
    const tx = database.transaction(STORES.annotations, 'readwrite');
    const store = tx.objectStore(STORES.annotations);
    const keys = await reqToPromise(store.index('documentId').getAllKeys(documentId));
    for (const k of keys) store.delete(k);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  // Reading sessions
  async listSessions(): Promise<ReadingSessionRecord[]> {
    return getAll<ReadingSessionRecord>(STORES.sessions);
  },
  async saveSession(session: ReadingSessionRecord): Promise<void> {
    return putOne(STORES.sessions, session);
  },
  async clearSessions(): Promise<void> {
    return clearStore(STORES.sessions);
  },

  // Collections
  async listCollections(): Promise<CollectionRecord[]> {
    return getAll<CollectionRecord>(STORES.collections);
  },
  async saveCollection(col: CollectionRecord): Promise<void> {
    return putOne(STORES.collections, col);
  },
  async deleteCollection(id: string): Promise<void> {
    return deleteOne(STORES.collections, id);
  },

  // Settings
  async getSettings(): Promise<AppSettings> {
    try {
      const database = await openDB();
      const tx = database.transaction(STORES.settings, 'readonly');
      const row = await reqToPromise(
        tx.objectStore(STORES.settings).get('app_settings') as IDBRequest<{ key: string; value: AppSettings } | undefined>
      );
      if (row?.value) {
        return { ...DEFAULT_SETTINGS, ...row.value };
      }
    } catch {
      // ignore fallback
    }
    let savedTheme: string | null = null;
    try {
      savedTheme = localStorage.getItem('docvexa_theme');
    } catch {
      // ignore storage restrictions
    }
    return {
      ...DEFAULT_SETTINGS,
      theme: savedTheme === 'light' ? 'light' : 'dark',
    };
  },

  async saveSettings(settings: AppSettings): Promise<void> {
    try {
      localStorage.setItem('docvexa_theme', settings.theme);
    } catch {
      // ignore storage restrictions
    }
    return putOne(STORES.settings, { key: 'app_settings', value: settings });
  },

  // Backup / Restore metadata
  async exportMetadataBackup(): Promise<string> {
    const [documents, folders, bookmarks, annotations, sessions, collections, settings] =
      await Promise.all([
        this.listDocuments(),
        this.listFolders(),
        this.listBookmarks(),
        this.listAnnotations(),
        this.listSessions(),
        this.listCollections(),
        this.getSettings(),
      ]);
    const payload = {
      app: 'DOCVEXA',
      version: 1,
      exportedAt: new Date().toISOString(),
      documents,
      folders,
      bookmarks,
      annotations,
      sessions,
      collections,
      settings: { ...settings, appLockHash: undefined, appLockSalt: undefined, appLockEnabled: false },
    };
    return JSON.stringify(payload, null, 2);
  },

  async importMetadataBackup(jsonText: string): Promise<{ restored: number }> {
    const parsed = JSON.parse(jsonText);
    if (parsed?.app !== 'DOCVEXA') {
      throw new Error('This file is not a valid DOCVEXA backup.');
    }
    let restored = 0;
    if (Array.isArray(parsed.collections)) {
      for (const c of parsed.collections) {
        await this.saveCollection(c);
        restored++;
      }
    }
    if (Array.isArray(parsed.bookmarks)) {
      for (const b of parsed.bookmarks) {
        await this.saveBookmark(b);
        restored++;
      }
    }
    if (Array.isArray(parsed.annotations)) {
      for (const a of parsed.annotations) {
        await this.saveAnnotation(a);
        restored++;
      }
    }
    if (Array.isArray(parsed.sessions)) {
      for (const s of parsed.sessions) {
        await this.saveSession(s);
        restored++;
      }
    }
    if (Array.isArray(parsed.documents)) {
      const existing = new Set((await this.listDocuments()).map((d) => d.id));
      for (const d of parsed.documents) {
        if (existing.has(d.id)) {
          await this.updateDocument(d);
          restored++;
        }
      }
    }
    return { restored };
  },

  async getEstimatedStorage(): Promise<{ totalBytes: number; blobCount: number }> {
    const docs = await this.listDocuments();
    return {
      totalBytes: docs.reduce((sum, d) => sum + (d.size || 0), 0),
      blobCount: docs.length,
    };
  },

  async wipeAllData(): Promise<void> {
    await Promise.all(Object.values(STORES).map((s) => clearStore(s)));
  },
};
