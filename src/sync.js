// Offline-fähiger Online-Speicher – die Grundlage für alles, was die App im Konto speichert.
//
//   const todos = syncedCollection('todos');
//   todos.list()                       -> Liste sofort aus dem Gerätespeicher (auch ohne Internet)
//   todos.create({ text: 'Milch' })    -> wirkt sofort, wird hochgeladen sobald der Server erreichbar ist
//   todos.update(id, { done: true })
//   todos.remove(id)
//   const stop = todos.watch(() => neuZeichnen())   -> bei jeder Änderung (auch von anderen Geräten)
//
// So funktioniert es:
// - Jede Änderung landet sofort im Gerätespeicher und in einer Warteschlange. Die Warteschlange wird der
//   Reihe nach zum Server geschickt – sofort, bei wieder vorhandenem Internet, beim Zurückkehren in die
//   App und regelmäßig. Sie übersteht auch einen Neustart der App.
// - Neue Einträge bekommen ihre ID schon auf dem Gerät. Darum entstehen keine doppelten Einträge, wenn die
//   Verbindung mitten im Hochladen abbricht.
// - Ändern zwei Geräte denselben Eintrag, gewinnt die zuletzt hochgeladene Änderung.
// - Die Daten liegen je Konto getrennt auf dem Gerät und werden beim Abmelden gelöscht.
//
// Voraussetzung auf dem Server: eine Collection mit einem Feld für die Person, die den Eintrag anlegt.
// - Eigene Daten (nur für einen selbst): Feld "user", Regeln "user = @request.auth.id" (wie user_data).
// - Team-Daten (alle sehen alles, z. B. Aufträge): Feld "created_by", Option { owner: 'created_by' }
//   und Team-Regeln wie in pb_migrations/1797984000_semihstudio_auftraege.js.
// Siehe server/CLAUDE.md → „Neue Daten-Arten hinzufügen“.

import { pb, currentUser } from './api.js';

const PREFIX = 'semihstudio.sync.';
const RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000, 120_000, 300_000];

// ---------------------------------------------------------------- Status (für die Anzeige oben)
const status = { online: navigator.onLine !== false, pending: 0, syncing: false };
const statusListeners = new Set();

/** { online, pending, syncing } – online = Server zuletzt erreichbar, pending = wartende Änderungen. */
export function syncStatus() {
  return { ...status };
}

export function onSyncStatus(callback) {
  statusListeners.add(callback);
  return () => statusListeners.delete(callback);
}

function setStatus(patch) {
  const changed = Object.entries(patch).some(([k, v]) => status[k] !== v);
  if (!changed) return;
  Object.assign(status, patch);
  for (const cb of statusListeners) cb(syncStatus());
}

// ---------------------------------------------------------------- Gerätespeicher
const storageKey = (uid, part) => `${PREFIX}${uid}.${part}`;

function read(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Speicher voll oder gesperrt – die Änderung bleibt bis zum Neustart im Arbeitsspeicher */
  }
}

// Warteschlange je Konto: [{ seq, col, op: 'create' | 'update' | 'delete', id, data }]
const loadQueue = (uid) => read(storageKey(uid, 'queue'), []);
function saveQueue(uid, queue) {
  write(storageKey(uid, 'queue'), queue);
  if (currentUser()?.id === uid) setStatus({ pending: queue.length });
}

const loadCache = (uid, col) => read(storageKey(uid, `col.${col}`), []);
const saveCache = (uid, col, records) => write(storageKey(uid, `col.${col}`), records);

/** Anzahl der Änderungen, die noch nicht beim Server angekommen sind. */
export function pendingChanges() {
  const uid = currentUser()?.id;
  return uid ? loadQueue(uid).length : 0;
}

/** Alle Offline-Daten eines Kontos vom Gerät löschen (beim Abmelden / Konto löschen). */
export function clearSyncData(uid) {
  if (!uid) return;
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(`${PREFIX}${uid}.`)) localStorage.removeItem(key);
    }
  } catch {
    /* ignorieren */
  }
  setStatus({ pending: 0 });
}

// ---------------------------------------------------------------- Hilfsfunktionen
const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Neue ID im PocketBase-Format (15 Zeichen a–z, 0–9). */
export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(15));
  return Array.from(bytes, (b) => ID_CHARS[b % ID_CHARS.length]).join('');
}

/** Zeitstempel im Format des Servers ("2026-12-22 10:00:00.000Z"), damit die Sortierung passt. */
const nowStamp = () => new Date().toISOString().replace('T', ' ');

/** Keine Verbindung (offline, Zeitüberschreitung, Server/Tunnel nicht erreichbar)? */
export function isConnectionError(err) {
  return !err || err.status === 0 || err.isAbort === true || [502, 503, 504, 530].includes(err.status);
}

function sortRecords(records, sort) {
  const desc = sort.startsWith('-');
  const field = sort.replace(/^[-+]/, '');
  return [...records].sort((a, b) => {
    const x = String(a[field] ?? '');
    const y = String(b[field] ?? '');
    return desc ? y.localeCompare(x) : x.localeCompare(y);
  });
}

/** Wartende Änderungen auf eine Liste anwenden (z. B. nach dem Laden vom Server). */
function applyPending(records, queue, col) {
  let list = records.map((r) => ({ ...r }));
  for (const entry of queue) {
    if (entry.col !== col) continue;
    const index = list.findIndex((r) => r.id === entry.id);
    if (entry.op === 'create' && index < 0) list.push({ ...entry.data, id: entry.id });
    else if (entry.op === 'update' && index >= 0) list[index] = { ...list[index], ...entry.data };
    else if (entry.op === 'delete' && index >= 0) list.splice(index, 1);
  }
  return list;
}

// ---------------------------------------------------------------- Änderungen melden
const changeListeners = new Map(); // col -> Set(callback)
const emit = (col) => {
  for (const cb of changeListeners.get(col) || []) {
    try {
      cb();
    } catch (err) {
      console.error(err);
    }
  }
};

const droppedListeners = new Set();
/** Wird aufgerufen, wenn der Server eine Änderung endgültig abgelehnt hat (z. B. Text zu lang). */
export function onSyncRejected(callback) {
  droppedListeners.add(callback);
  return () => droppedListeners.delete(callback);
}

// ---------------------------------------------------------------- Warteschlange abarbeiten
let seqCounter = Date.now();
let inFlightSeq = null;
let flushing = null;
let retryTimer = null;
let retryIndex = 0;

function enqueue(uid, entry) {
  const queue = loadQueue(uid);
  // Mehrere Änderungen am selben Eintrag zusammenfassen (aber nie den Eintrag, der gerade unterwegs ist)
  const index = queue.findIndex(
    (e) => e.col === entry.col && e.id === entry.id && e.seq !== inFlightSeq,
  );
  if (index >= 0) {
    const prev = queue[index];
    if (entry.op === 'update' && prev.op !== 'delete') {
      prev.data = { ...prev.data, ...entry.data };
      return saveQueue(uid, queue);
    }
    if (entry.op === 'delete') {
      queue.splice(index, 1);
      // Noch nie beim Server angekommen -> einfach vergessen
      if (prev.op === 'create') return saveQueue(uid, queue);
    }
  }
  queue.push({ ...entry, seq: ++seqCounter });
  saveQueue(uid, queue);
}

function send(entry, uid) {
  const collection = pb.collection(entry.col);
  // Wer den Eintrag anlegt, setzt immer der Server-Regel entsprechend das angemeldete Konto
  if (entry.op === 'create') return collection.create({ ...entry.data, id: entry.id, [entry.owner ?? 'user']: uid });
  if (entry.op === 'update') return collection.update(entry.id, entry.data);
  return collection.delete(entry.id);
}

/** Fehler, die bedeuten: Die Änderung ist (anders) schon erledigt. */
function alreadyDone(entry, err) {
  if (entry.op === 'create') return err.status === 400 && err.response?.data?.id?.code === 'validation_not_unique';
  return err.status === 404; // gelöscht (auch auf einem anderen Gerät)
}

function scheduleRetry() {
  clearTimeout(retryTimer);
  const delay = RETRY_DELAYS_MS[Math.min(retryIndex++, RETRY_DELAYS_MS.length - 1)];
  retryTimer = setTimeout(() => flush(), delay);
}

/** Alle wartenden Änderungen hochladen. Ergebnis: true = alles beim Server angekommen. */
export function flush() {
  const uid = currentUser()?.id;
  if (!pb || !uid) return Promise.resolve(false);
  if (flushing) return flushing;

  flushing = (async () => {
    let blocked = false;
    const rejectedCols = new Set();
    setStatus({ syncing: true, pending: loadQueue(uid).length });

    while (currentUser()?.id === uid) {
      const entry = loadQueue(uid)[0];
      if (!entry) break;

      inFlightSeq = entry.seq;
      let rejected = null;
      try {
        await send(entry, uid);
      } catch (err) {
        if (isConnectionError(err) || err.status === 401 || err.status === 429 || err.status >= 500) {
          blocked = true; // später erneut versuchen (offline, Anmeldung abgelaufen, Server überlastet)
          if (isConnectionError(err)) setStatus({ online: false });
        } else if (!alreadyDone(entry, err)) {
          rejected = err; // Server lehnt die Änderung ab -> verwerfen, sonst blockiert sie alles Weitere
        }
      } finally {
        inFlightSeq = null;
      }
      if (blocked) break;

      saveQueue(uid, loadQueue(uid).filter((e) => e.seq !== entry.seq));
      setStatus({ online: true });
      if (rejected) {
        rejectedCols.add(entry.col);
        console.warn('Änderung vom Server abgelehnt', entry, rejected);
        for (const cb of droppedListeners) cb(rejected, entry);
      }
    }

    setStatus({ syncing: false });
    if (blocked) {
      scheduleRetry();
    } else {
      retryIndex = 0;
      clearTimeout(retryTimer);
    }
    // Abgelehnte Änderungen: Stand vom Server holen, damit das Gerät wieder stimmt
    for (const col of rejectedCols) activeCollections.get(col)?.refresh().catch(() => {});
    return !blocked;
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

// ---------------------------------------------------------------- Collections
const activeCollections = new Map(); // col -> Instanz (nur solange jemand zuschaut)

/**
 * Offline-fähige Liste aller Einträge einer Collection, die das Konto sehen darf.
 * @param {string} col   Name der Collection auf dem Server, z. B. 'orders'
 * @param {{ sort?: string, owner?: string }} options
 *   sort:  Sortierung, z. B. '-created' (neueste zuerst)
 *   owner: Feld, in dem steht, wer den Eintrag angelegt hat ('user' für eigene Daten, 'created_by' fürs Team)
 */
export function syncedCollection(col, { sort = '-created', owner = 'user' } = {}) {
  const uid = () => currentUser()?.id;

  function list() {
    const id = uid();
    return id ? sortRecords(loadCache(id, col), sort) : [];
  }

  /** Ein Eintrag aus dem Gerätespeicher (oder undefined). */
  function get(recordId) {
    const id = uid();
    return id ? loadCache(id, col).find((r) => r.id === recordId) : undefined;
  }

  /** Wurde schon einmal vom Server geladen (oder etwas angelegt)? Sonst ist die leere Liste nur „noch nichts da“. */
  function hasData() {
    const id = uid();
    return !!id && localStorage.getItem(storageKey(id, `col.${col}`)) !== null;
  }

  function change(mutate, entry) {
    const id = uid();
    if (!id) throw new Error('Nicht angemeldet');
    saveCache(id, col, mutate(loadCache(id, col)));
    enqueue(id, entry);
    emit(col);
    flush();
  }

  /** Neuer Eintrag. Gibt ihn sofort zurück (mit fertiger ID). */
  function create(data) {
    const id = newId();
    const stamp = nowStamp();
    const record = { ...data, id, [owner]: uid(), created: stamp, updated: stamp };
    change((records) => [record, ...records], { col, op: 'create', id, owner, data: { ...data } });
    return record;
  }

  function update(id, data) {
    change(
      (records) => records.map((r) => (r.id === id ? { ...r, ...data, updated: nowStamp() } : r)),
      { col, op: 'update', id, data },
    );
  }

  function remove(id) {
    change((records) => records.filter((r) => r.id !== id), { col, op: 'delete', id });
  }

  /** Wartet dieser Eintrag noch aufs Hochladen? */
  function isPending(id) {
    const u = uid();
    return !!u && loadQueue(u).some((e) => e.col === col && e.id === id);
  }

  // Live-Verbindungen, die nachgeholt werden müssen, sobald der Server wieder antwortet
  const liveRetries = new Set();

  let refreshing = null;
  /** Erst eigene Änderungen hochladen, dann den Stand vom Server holen. */
  function refresh() {
    if (refreshing) return refreshing;
    const id = uid();
    if (!pb || !id) return Promise.resolve();
    refreshing = (async () => {
      await flush();
      try {
        const records = await pb.collection(col).getFullList({ sort });
        if (uid() !== id) return;
        saveCache(id, col, applyPending(records, loadQueue(id), col));
        setStatus({ online: true });
        emit(col);
        for (const retry of liveRetries) retry();
      } catch (err) {
        if (isConnectionError(err)) setStatus({ online: false });
        else throw err;
      }
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  /**
   * Bei Änderungen benachrichtigt werden (eigene und – solange online – von anderen Geräten).
   * Lädt sofort den aktuellen Stand vom Server. Gibt eine Funktion zum Beenden zurück.
   */
  function watch(callback) {
    if (!changeListeners.has(col)) changeListeners.set(col, new Set());
    changeListeners.get(col).add(callback);
    activeCollections.set(col, api);

    let unsubscribe = null;
    let connecting = false;
    let stopped = false;
    let timer = null;
    const onServerChange = () => {
      clearTimeout(timer);
      timer = setTimeout(() => refresh().catch(() => {}), 300);
    };
    // Live-Verbindung aufbauen. Klappt das nicht (z. B. App offline gestartet), wird es beim nächsten
    // erfolgreichen Laden erneut versucht – eine einmal bestehende Verbindung stellt das SDK selbst wieder her.
    const connect = () => {
      if (stopped || unsubscribe || connecting || !uid()) return;
      connecting = true;
      pb.collection(col)
        .subscribe('*', onServerChange)
        .then((fn) => {
          if (stopped) fn().catch(() => {});
          else unsubscribe = fn;
        })
        .catch(() => {
          /* gerade offline – die Liste funktioniert trotzdem */
        })
        .finally(() => {
          connecting = false;
        });
    };
    liveRetries.add(connect);
    connect();
    refresh().catch((err) => console.warn('Laden fehlgeschlagen', err));

    return () => {
      stopped = true;
      liveRetries.delete(connect);
      clearTimeout(timer);
      changeListeners.get(col)?.delete(callback);
      if (!changeListeners.get(col)?.size) activeCollections.delete(col);
      if (unsubscribe) unsubscribe().catch(() => {});
    };
  }

  const api = { list, get, hasData, create, update, remove, isPending, refresh, watch };
  return api;
}

// ---------------------------------------------------------------- Start
/** Einmal beim App-Start aufrufen: lädt wartende Änderungen hoch, sobald es geht. */
export function startSync() {
  if (!pb) return;
  // Hochladen und – für alles, was gerade angezeigt wird – den aktuellen Stand holen
  // (während der Offline-Zeit können andere Geräte etwas geändert haben)
  const kick = () => {
    retryIndex = 0;
    flush().then(() => {
      for (const collection of activeCollections.values()) collection.refresh().catch(() => {});
    });
  };
  window.addEventListener('online', kick);
  window.addEventListener('offline', () => setStatus({ online: false }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') kick();
  });
  // Nach dem Anmelden (auch nach Ablauf der Anmeldung) wartende Änderungen hochladen
  pb.authStore.onChange(() => {
    setStatus({ pending: pendingChanges() });
    if (currentUser()) kick();
  });
  setStatus({ pending: pendingChanges() });
  if (currentUser()) kick();
}
