import type { QueuedScan, ScanApiResponse } from '../types';

const DB_NAME = 'radar_offline_db_v2';
const STORE_NAME = 'radar_offline_queue';
const LS_BACKUP_KEY = 'radar_offline_queue_v2';

function openQueueDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

function readLsBackup(): QueuedScan[] {
  try {
    const raw = localStorage.getItem(LS_BACKUP_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLsBackup(items: QueuedScan[]): void {
  try {
    localStorage.setItem(LS_BACKUP_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export async function getQueuedScans(): Promise<QueuedScan[]> {
  const db = await openQueueDb();
  if (!db) return readLsBackup();

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as QueuedScan[]) : [];
        rows.sort((a, b) => a.createdAt - b.createdAt);
        writeLsBackup(rows);
        resolve(rows);
      };
      req.onerror = () => resolve(readLsBackup());
    } catch {
      resolve(readLsBackup());
    }
  });
}

export async function enqueueOfflineScan(scan: QueuedScan): Promise<QueuedScan[]> {
  const current = await getQueuedScans();
  if (current.some((item) => item.eventId === scan.eventId)) {
    return current;
  }
  const updated = [...current, scan];
  writeLsBackup(updated);

  const db = await openQueueDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(scan);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  return updated;
}

export async function removeQueuedScan(id: string): Promise<QueuedScan[]> {
  const current = await getQueuedScans();
  const updated = current.filter((item) => item.id !== id);
  writeLsBackup(updated);

  const db = await openQueueDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  return updated;
}

export async function updateQueuedScanError(
  id: string,
  errorMsg: string
): Promise<void> {
  const current = await getQueuedScans();
  const target = current.find((item) => item.id === id);
  if (!target) return;
  const updatedItem: QueuedScan = {
    ...target,
    retries: target.retries + 1,
    lastError: errorMsg,
  };
  writeLsBackup(current.map((i) => (i.id === id ? updatedItem : i)));

  const db = await openQueueDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(updatedItem);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export async function clearOfflineQueue(): Promise<void> {
  writeLsBackup([]);
  const db = await openQueueDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export async function flushOfflineQueue(
  onProgress?: (remaining: number, lastResult?: ScanApiResponse) => void
): Promise<{ flushed: number; remaining: number }> {
  if (!navigator.onLine) {
    const q = await getQueuedScans();
    return { flushed: 0, remaining: q.length };
  }

  const queue = await getQueuedScans();
  let flushed = 0;

  for (const item of queue) {
    if (!navigator.onLine) break;
    try {
      const resp = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item),
      });
      const data = (await resp.json()) as ScanApiResponse;
      if ((resp.ok && (data.success || data.duplicate)) || resp.status === 400 || item.retries >= 2) {
        await removeQueuedScan(item.id);
        flushed++;
        onProgress?.(queue.length - flushed, data);
      } else {
        await updateQueuedScanError(item.id, data.error || `HTTP ${resp.status}`);
      }
    } catch (err) {
      await updateQueuedScanError(
        item.id,
        err instanceof Error ? err.message : 'Network error'
      );
      break;
    }
  }

  const remainingList = await getQueuedScans();
  return { flushed, remaining: remainingList.length };
}
