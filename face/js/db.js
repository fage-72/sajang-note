// Face View — IndexedDB 저장소 (등록 얼굴 명단 · 감지 기록)
// 모든 얼굴 데이터는 이 기기 브라우저 안(IndexedDB)에만 저장된다. 외부 전송 없음.
const DB_NAME = 'sajang-face-db';
const DB_VERSION = 1;
const MAX_LOGS = 100;

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('이 브라우저는 IndexedDB를 지원하지 않아요.')); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('persons')) db.createObjectStore('persons', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('logs')) {
        const s = db.createObjectStore('logs', { keyPath: 'id' });
        s.createIndex('ts', 'ts');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('저장소를 열지 못했어요.'));
  });
  return dbPromise;
}

function txDone(tx) {
  return new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error || new Error('저장 실패'));
    tx.onabort = () => rej(tx.error || new Error('저장이 취소됐어요.'));
  });
}

function reqP(req) {
  return new Promise((res, rej) => {
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

export function newId(prefix = 'id') {
  try {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return `${prefix}-${window.crypto.randomUUID()}`;
  } catch (e) { /* noop */ }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

// ───────────────────────── 명단(persons) ─────────────────────────
export async function listPersons() {
  const db = await openDB();
  const tx = db.transaction('persons', 'readonly');
  const all = await reqP(tx.objectStore('persons').getAll());
  return (all || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export async function putPerson(person) {
  const db = await openDB();
  const tx = db.transaction('persons', 'readwrite');
  tx.objectStore('persons').put(person);
  await txDone(tx);
  return person;
}

export async function deletePerson(id) {
  const db = await openDB();
  const tx = db.transaction('persons', 'readwrite');
  tx.objectStore('persons').delete(id);
  await txDone(tx);
}

// ───────────────────────── 감지 기록(logs) ─────────────────────────
export async function listLogs() {
  const db = await openDB();
  const tx = db.transaction('logs', 'readonly');
  const all = await reqP(tx.objectStore('logs').getAll());
  return (all || []).sort((a, b) => (b.ts || 0) - (a.ts || 0));
}

export async function addLog(entry) {
  const db = await openDB();
  const tx = db.transaction('logs', 'readwrite');
  const store = tx.objectStore('logs');
  store.put(entry);
  await txDone(tx);
  await pruneLogs();
  return entry;
}

async function pruneLogs() {
  const db = await openDB();
  const tx = db.transaction('logs', 'readwrite');
  const store = tx.objectStore('logs');
  const count = await reqP(store.count());
  if (count <= MAX_LOGS) return;
  let remove = count - MAX_LOGS;
  await new Promise((res, rej) => {
    const req = store.index('ts').openCursor();
    req.onsuccess = () => {
      const cur = req.result;
      if (!cur || remove <= 0) { res(); return; }
      cur.delete();
      remove--;
      cur.continue();
    };
    req.onerror = () => rej(req.error);
  });
  await txDone(tx);
}

export async function deleteLog(id) {
  const db = await openDB();
  const tx = db.transaction('logs', 'readwrite');
  tx.objectStore('logs').delete(id);
  await txDone(tx);
}

export async function clearLogs() {
  const db = await openDB();
  const tx = db.transaction('logs', 'readwrite');
  tx.objectStore('logs').clear();
  await txDone(tx);
}

// ───────────────────────── JSON 백업 · 복원 ─────────────────────────
export async function exportDb() {
  const persons = await listPersons();
  return {
    app: 'sajang-face',
    version: 1,
    exportedAt: new Date().toISOString(),
    persons: persons.map((p) => ({
      id: p.id,
      name: p.name,
      createdAt: p.createdAt,
      photos: (p.photos || []).map((ph) => ({
        id: ph.id,
        createdAt: ph.createdAt,
        source: ph.source || '',
        thumb: ph.thumb || '',
        descriptor: Array.from(ph.descriptor || []),
      })),
    })),
  };
}

/** JSON 문자열/객체를 읽어 명단에 병합한다. 같은 id 는 덮어쓰기(갱신), 없으면 추가. */
export async function importDb(raw) {
  let data = raw;
  if (typeof raw === 'string') data = JSON.parse(raw);
  const persons = Array.isArray(data) ? data : (data && Array.isArray(data.persons) ? data.persons : null);
  if (!persons) throw new Error('얼굴 백업(JSON) 형식이 아니에요.');
  const existing = await listPersons();
  const existingIds = new Set(existing.map((p) => p.id));
  let added = 0, updated = 0, skipped = 0;
  for (const p of persons) {
    if (!p || typeof p.name !== 'string' || !p.name.trim() || !Array.isArray(p.photos) || !p.photos.length) { skipped++; continue; }
    const photos = [];
    for (const ph of p.photos) {
      const d = ph && ph.descriptor;
      if (!Array.isArray(d) || d.length !== 128 || d.some((n) => typeof n !== 'number' || !Number.isFinite(n))) continue;
      photos.push({
        id: typeof ph.id === 'string' && ph.id ? ph.id : newId('ph'),
        createdAt: Number(ph.createdAt) || Date.now(),
        source: typeof ph.source === 'string' ? ph.source : '',
        thumb: typeof ph.thumb === 'string' ? ph.thumb : '',
        descriptor: d.slice(0, 128),
      });
      if (photos.length >= 5) break;
    }
    if (!photos.length) { skipped++; continue; }
    const id = typeof p.id === 'string' && p.id ? p.id : newId('p');
    const person = {
      id,
      name: p.name.trim().slice(0, 30),
      createdAt: Number(p.createdAt) || Date.now(),
      photos,
    };
    await putPerson(person);
    if (existingIds.has(id)) updated++; else { added++; existingIds.add(id); }
  }
  return { added, updated, skipped };
}
