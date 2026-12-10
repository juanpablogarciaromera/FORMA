import type {
  EnvironmentSurfaceTarget,
  PersonalGalleryImage,
} from '../types/model3d';

const DB_NAME = 'forma_local_gallery_v1';
const DB_VERSION = 1;
const STORE_NAME = 'gallery_items';

export interface StoredLocalGalleryEntry {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  usages: EnvironmentSurfaceTarget[];
  originKind?: 'local' | 'web';
  webSource?: string;
  sourceUrl?: string;
  author?: string;
  license?: string;
  createdAtMs: number;
  blob?: Blob;
}

function openGalleryDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveLocalGalleryEntry(
  entry: StoredLocalGalleryEntry,
): Promise<void> {
  const db = await openGalleryDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function updateLocalGalleryEntryUsages(
  id: string,
  usages: EnvironmentSurfaceTarget[],
): Promise<void> {
  const db = await openGalleryDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as StoredLocalGalleryEntry | undefined;
        if (existing) {
          existing.usages = usages;
          store.put(existing);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } finally {
    db.close();
  }
}

export async function deleteLocalGalleryEntry(id: string): Promise<void> {
  const db = await openGalleryDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } finally {
    db.close();
  }
}

export async function loadAllLocalGalleryEntries(): Promise<
  Array<{ image: PersonalGalleryImage; file?: File }>
> {
  const db = await openGalleryDb();
  if (!db) return [];
  try {
    const records = await new Promise<StoredLocalGalleryEntry[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () =>
        resolve(Array.isArray(req.result) ? (req.result as StoredLocalGalleryEntry[]) : []);
      req.onerror = () => resolve([]);
    });

    records.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));

    const hydrated: Array<{ image: PersonalGalleryImage; file?: File }> = [];
    for (const rec of records) {
      let url = '';
      let file: File | undefined;
      if (rec.blob instanceof Blob && rec.blob.size > 0) {
        url = URL.createObjectURL(rec.blob);
        file = new File([rec.blob], rec.fileName, {
          type: rec.mimeType || rec.blob.type || 'image/png',
        });
      } else if (rec.sourceUrl && /^https?:\/\//i.test(rec.sourceUrl)) {
        url = rec.sourceUrl;
      }
      if (!url) continue;

      hydrated.push({
        image: {
          id: rec.id,
          projectId: 'local',
          ownerId: 'local',
          fileName: rec.fileName,
          storagePath: '',
          downloadUrl: url,
          mimeType: rec.mimeType,
          sizeBytes: rec.sizeBytes,
          width: rec.width,
          height: rec.height,
          usages: rec.usages || [],
          originKind: rec.originKind,
          webSource: rec.webSource,
          sourceUrl: rec.sourceUrl,
          author: rec.author,
          license: rec.license,
        },
        file,
      });
    }
    return hydrated;
  } finally {
    db.close();
  }
}
