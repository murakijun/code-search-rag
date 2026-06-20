import type { Chunk, ChunkVector, IndexMeta, RetrievedChunk } from '../types';

const DB_NAME    = 'code-rag-db';
const DB_VERSION = 1;
const STORE_CHUNKS = 'chunks';
const STORE_META   = 'meta';

// ==================== DB初期化 ====================
function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = e => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_CHUNKS)) {
        db.createObjectStore(STORE_CHUNKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

function tx(
  db: IDBDatabase,
  store: string,
  mode: IDBTransactionMode
): IDBObjectStore {
  return db.transaction(store, mode).objectStore(store);
}

// ==================== 書き込み ====================
export async function saveChunks(chunks: Chunk[]): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE_CHUNKS, 'readwrite');
    const store = t.objectStore(STORE_CHUNKS);
    store.clear();
    chunks.forEach(c => store.put(c));
    t.oncomplete = () => { db.close(); resolve(); };
    t.onerror    = () => { db.close(); reject(t.error); };
  });
}

export async function saveMeta(meta: IndexMeta): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const store = tx(db, STORE_META, 'readwrite');
    store.put({ key: 'index', ...meta });
    store.transaction.oncomplete = () => { db.close(); resolve(); };
    store.transaction.onerror    = () => { db.close(); reject(store.transaction.error); };
  });
}

// ==================== 読み込み ====================
export async function loadMeta(): Promise<IndexMeta | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = tx(db, STORE_META, 'readonly').get('index');
    req.onsuccess = () => { db.close(); resolve(req.result ?? null); };
    req.onerror   = () => { db.close(); reject(req.error); };
  });
}

/** ベクトルのみ全件読み込み（類似度計算用） */
export async function loadAllVectors(): Promise<ChunkVector[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = tx(db, STORE_CHUNKS, 'readonly').getAll();
    req.onsuccess = () => {
      db.close();
      resolve((req.result as Chunk[]).map(c => ({ id: c.id, vector: c.vector })));
    };
    req.onerror = () => { db.close(); reject(req.error); };
  });
}

/** IDリストでチャンク本文を取得 */
export async function loadChunksByIds(ids: string[]): Promise<Chunk[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const store = tx(db, STORE_CHUNKS, 'readonly');
    const results: Chunk[] = [];
    let pending = ids.length;

    if (pending === 0) { resolve([]); return; }

    ids.forEach(id => {
      const req = store.get(id);
      req.onsuccess = () => {
        if (req.result) results.push(req.result as Chunk);
        if (--pending === 0) { db.close(); resolve(results); }
      };
      req.onerror = () => { db.close(); reject(req.error); };
    });
  });
}

export async function clearStore(): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction([STORE_CHUNKS, STORE_META], 'readwrite');
    t.objectStore(STORE_CHUNKS).clear();
    t.objectStore(STORE_META).clear();
    t.oncomplete = () => { db.close(); resolve(); };
    t.onerror    = () => { db.close(); reject(t.error); };
  });
}

// ==================== 類似度検索 ====================
function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na  += a[i] * a[i];
    nb  += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * クエリベクトルに最も近いチャンクを返す
 * @param queryVector 検索クエリの埋め込みベクトル
 * @param topK        取得件数
 */
export async function similaritySearch(
  queryVector: number[],
  topK: number
): Promise<RetrievedChunk[]> {
  // 全ベクトルをロードして類似度計算
  const allVectors = await loadAllVectors();

  const scored = allVectors.map(cv => ({
    id: cv.id,
    similarity: cosineSimilarity(queryVector, cv.vector),
  }));

  // 類似度降順でtopKを取得
  scored.sort((a, b) => b.similarity - a.similarity);
  const topIds = scored.slice(0, topK);

  // チャンク本文を取得
  const chunks = await loadChunksByIds(topIds.map(s => s.id));
  const chunkMap = new Map(chunks.map(c => [c.id, c]));

  return topIds
    .map(s => {
      const chunk = chunkMap.get(s.id);
      if (!chunk) return null;
      return { ...chunk, similarity: s.similarity };
    })
    .filter(Boolean) as RetrievedChunk[];
}
