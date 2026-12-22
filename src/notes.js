// Notizen: lokal auf dem Gerät (ohne Konto) oder online im Konto (synchron auf allen Geräten).
import { syncedCollection } from './sync.js';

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
}// ---- Online (im Konto, offline-fähig – siehe sync.js) ----
export const cloudNotes = syncedCollection('notes', { sort: '-created' });

/**
 * Lokale Notizen (von vor der Anmeldung) ins Konto übernehmen. Klappt auch offline – sie werden
 * hochgeladen, sobald der Server erreichbar ist. Gibt die Anzahl zurück.
 */
export function moveLocalNotesToCloud() {
  const local = loadLocalNotes(); // neueste zuerst
  // Älteste zuerst übernehmen, damit die Reihenfolge erhalten bleibt
  for (let i = local.length - 1; i >= 0; i--) cloudNotes.create({ text: local[i] });
  saveLocalNotes([]);
  return local.length;
}
