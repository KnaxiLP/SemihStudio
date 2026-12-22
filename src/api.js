// Verbindung zum Server (PocketBase).
import PocketBase from 'pocketbase';
import { API_URL, HAS_SERVER } from './config.js';

export const pb = HAS_SERVER ? new PocketBase(API_URL) : null;

/** Nach so vielen Millisekunden ohne Antwort gibt eine Anfrage auf (statt ewig zu laden). */
const REQUEST_TIMEOUT_MS = 20000;

if (pb) {
  pb.autoCancellation(false);
  pb.beforeSend = (url, options) => {
    if (!options.signal && typeof AbortSignal.timeout === 'function') {
      options.signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    }
    return { url, options };
  };
}

/** Angemeldeter Nutzer oder null. */
export function currentUser() {
  return pb?.authStore.isValid ? pb.authStore.record : null;
}

/** Online-Modus: angemeldet UND E-Mail bestätigt -> Daten werden auf dem Server gespeichert. */
export function isCloudMode() {
  return currentUser()?.verified === true;
}

/**
 * Gehört zum Team (sieht die Aufträge): E-Mail bestätigt UND von der Teamleitung freigeschaltet.
 * Ältere Server kennen keine Freischaltung (Feld fehlt) – dort zählt nur die Bestätigung.
 */
export function isTeamMember(user = currentUser()) {
  return user?.verified === true && user.approved !== false;
}

/** Teamleitung (nur die Anzeige – der Server prüft selbst). */
export function isTeamLead(user = currentUser()) {
  return isTeamMember(user) && user.role === 'lead';
}

/** Darf das Team verwalten: Admin oder Teamleitung. */
export function canManageTeam(user = currentUser()) {
  return !!user?.is_admin || isTeamLead(user);
}

/** Anmeldung beim Start auffrischen (neuer Token, aktueller Stand z. B. "E-Mail bestätigt"). */
export async function refreshAuth() {
  if (!pb?.authStore.isValid) return null;
  try {
    await pb.collection('users').authRefresh();
  } catch (err) {
    // Konto gelöscht / Anmeldung abgelaufen -> abmelden. Ohne Internet angemeldet bleiben.
    if ([401, 403, 404].includes(err.status)) pb.authStore.clear();
  }
  return currentUser();
}

/** Alle eigenen Daten als JSON (DSGVO-Datenexport). */
export function exportMyData() {
  return pb.send('/api/semih/export', { method: 'GET' });
}

// ---- Allgemeiner Online-Speicher für spätere Funktionen (Schlüssel -> beliebiger JSON-Wert) ----

/** Wert unter einem Schlüssel speichern, z. B. saveData('einstellungen', { theme: 'dark' }). */
export async function saveData(key, value) {
  const user = currentUser();
  const existing = await pb
    .collection('user_data')
    .getFirstListItem(pb.filter('user = {:uid} && key = {:key}', { uid: user.id, key }))
    .catch((err) => (err.status === 404 ? null : Promise.reject(err)));
  if (existing) return pb.collection('user_data').update(existing.id, { value });
  return pb.collection('user_data').create({ user: user.id, key, value });
}

/** Wert zu einem Schlüssel laden (oder fallback, wenn es ihn noch nicht gibt). */
export async function loadData(key, fallback = null) {
  const user = currentUser();
  const record = await pb
    .collection('user_data')
    .getFirstListItem(pb.filter('user = {:uid} && key = {:key}', { uid: user.id, key }))
    .catch((err) => (err.status === 404 ? null : Promise.reject(err)));
  return record ? record.value : fallback;
}
