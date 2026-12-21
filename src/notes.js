// Notizen: lokal auf dem Gerät (ohne Konto) oder online im Konto (synchron auf allen Geräten).
import { pb, currentUser } from './api.js';

const LOCAL_KEY = 'semihstudio.notes';

// ---- Lokal (localStorage) ----
export function loadLocalNotes() {
  try {
    const notes = JSON.parse(localStorage.getItem(LOCAL_KEY));
    return Array.isArray(notes) ? notes.filter((n) => typeof n === 'string') : [];
  } catch {
    return [];
  }
}

export function saveLocalNotes(notes) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(notes));
  } catch {
    /* Speicher nicht verfügbar */
  }
}

// ---- Online (Server) ----
export const cloudNotes = {
  list() {
    return pb.collection('notes').getFullList({ sort: '-created' });
  },
  add(text) {
    return pb.collection('notes').create({ user: currentUser().id, text });
  },
  remove(id) {
    return pb.collection('notes').delete(id);
  },
  /** Bei jeder Änderung (auch von anderen Geräten) callback aufrufen. Gibt Abmelde-Funktion zurück. */
  subscribe(callback) {
    return pb.collection('notes').subscribe('*', callback);
  },
};

/**
 * Lokale Notizen ins Konto übernehmen (nach dem Anmelden).
 * Jede erfolgreich hochgeladene Notiz wird lokal entfernt. Gibt die Anzahl zurück.
 */
export async function moveLocalNotesToCloud() {
  const local = loadLocalNotes(); // neueste zuerst
  let moved = 0;
  // Älteste zuerst hochladen, damit die Reihenfolge erhalten bleibt
  for (let i = local.length - 1; i >= 0; i--) {
    await cloudNotes.add(local[i]);
    local.splice(i, 1);
    saveLocalNotes(local);
    moved++;
  }
  return moved;
}
