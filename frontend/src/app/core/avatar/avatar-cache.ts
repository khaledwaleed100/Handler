/**
 * Keeps the avatar pictures this phone has already drawn (IndexedDB), so the next visit shows them
 * at once without drawing anything. Everything here is best effort: if the browser refuses
 * storage (private mode, full disk), avatars are simply drawn again.
 */
const DB = 'handler-avatars';
const STORE = 'pictures';
const MAX = 240;

const open = (): Promise<IDBDatabase | null> => new Promise(resolve => {
  try {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  } catch { resolve(null); }
});

let db: Promise<IDBDatabase | null> | null = null;
const handle = () => (db ??= open());

const run = async <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> => {
  const database = await handle();
  if (!database) return null;
  return new Promise(resolve => {
    try {
      const tx = database.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
};

export const cachedPicture = async (key: string): Promise<string | null> => {
  const hit = await run<{ url: string } | undefined>('readonly', s => s.get(key));
  return hit?.url ?? null;
};

export const savePicture = async (key: string, url: string) => {
  await run('readwrite', s => s.put({ url, at: Date.now() }, key));
  // Keep it small: when over the limit, the oldest pictures go.
  const count = await run<number>('readonly', s => s.count());
  if (count && count > MAX) {
    const database = await handle();
    if (!database) return;
    try {
      const tx = database.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const rows: { key: IDBValidKey; at: number }[] = [];
      store.openCursor().onsuccess = e => {
        const cursor = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (cursor) { rows.push({ key: cursor.key, at: cursor.value?.at ?? 0 }); cursor.continue(); return; }
        rows.sort((a, b) => a.at - b.at).slice(0, count - MAX + 20).forEach(r => store.delete(r.key));
      };
    } catch { /* best effort */ }
  }
};
