// Aufträge im Team: Daten (offline-fähig), Team-Mitglieder und Hilfen für die Anzeige.
//
// Alle Konten mit bestätigter E-Mail-Adresse bilden das Team und sehen alle Aufträge.
// Server-Seite: server/pb_migrations/1797984000_semihstudio_auftraege.js
import { pb, currentUser, canManageTeam } from './api.js';
import { syncedCollection, newId } from './sync.js';
import { platform } from './platform.js';

export const orders = syncedCollection('orders', { sort: '-created', owner: 'created_by' });
export const orderTasks = syncedCollection('order_tasks', { sort: 'created', owner: 'created_by' });
export const orderFiles = syncedCollection('order_files', { sort: 'created', owner: 'created_by' });

// ---------------------------------------------------------------- Status
export const STATUSES = [
  { id: 'neu', label: 'Neu', open: true },
  { id: 'in_arbeit', label: 'In Arbeit', open: true },
  { id: 'wartet', label: 'Wartet', open: true, hint: 'z. B. auf Kunde oder Material' },
  { id: 'fertig', label: 'Fertig', open: false },
  { id: 'abgesagt', label: 'Abgesagt', open: false },
];

export const statusInfo = (id) => STATUSES.find((s) => s.id === id) ?? STATUSES[0];
export const isOpen = (order) => statusInfo(order.status).open;

// ---------------------------------------------------------------- Datum
// Fälligkeiten sind reine Tage. Der Server speichert ein Datum mit Uhrzeit – wir nehmen 12:00 UTC,
// damit der Tag in jeder Zeitzone derselbe bleibt.
const pad = (n) => String(n).padStart(2, '0');

/** "2027-01-15 12:00:00.000Z" -> "2027-01-15" ("" wenn leer) */
export const dateOnly = (value) => String(value || '').slice(0, 10);

/** "2027-01-15" -> Format des Servers ("" = kein Datum) */
export const toServerDate = (day) => (day ? `${day} 12:00:00.000Z` : '');

export function todayStr(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Ganze Tage von heute bis zum Tag ("2027-01-15"); negativ = vorbei. */
export function daysUntil(day) {
  const [y, m, d] = day.split('-').map(Number);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((new Date(y, m - 1, d) - today) / 86_400_000);
}

/** "2027-01-15" -> "15.01.2027" */
export function formatDay(day) {
  const [y, m, d] = String(day).split('-');
  return d && m && y ? `${d}.${m}.${y}` : '';
}

/** Fälligkeit für die Anzeige: { text, level } mit level 'overdue' | 'soon' | '' (oder null ohne Datum). */
export function dueInfo(order) {
  const day = dateOnly(order.due);
  if (!day) return null;
  if (!isOpen(order)) return { text: `fällig war ${formatDay(day)}`, level: '' };
  const days = daysUntil(day);
  if (days < -1) return { text: `seit ${-days} Tagen überfällig`, level: 'overdue' };
  if (days === -1) return { text: 'seit gestern überfällig', level: 'overdue' };
  if (days === 0) return { text: 'heute fällig', level: 'soon' };
  if (days === 1) return { text: 'morgen fällig', level: 'soon' };
  if (days < 7) return { text: `in ${days} Tagen fällig`, level: 'soon' };
  return { text: `bis ${formatDay(day)}`, level: '' };
}

export const isOverdue = (order) => dueInfo(order)?.level === 'overdue';

// ---------------------------------------------------------------- Geld (in Cent gespeichert)
const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

export const formatPrice = (cents) => euro.format((Number(cents) || 0) / 100);

/** Cent-Betrag als Eingabetext: 25000 -> "250,00" (0 -> "") */
export const priceInput = (cents) =>
  cents ? ((Number(cents) || 0) / 100).toFixed(2).replace('.', ',') : '';

/**
 * Eingabe -> Cent. "250", "250,5", "1.250,00 €", "1250.00" -> 25000 / 25050 / 125000.
 * Leer -> 0. Ungültig -> null.
 */
export function parsePrice(text) {
  let value = String(text ?? '')
    .replace(/[€\s]/g, '')
    .trim();
  if (value === '') return 0;
  if (value.includes(',')) value = value.replace(/\./g, '').replace(',', '.');
  else if ((value.match(/\./g) || []).length > 1) value = value.replace(/\./g, '');
  if (!/^\d+(\.\d{0,2})?$/.test(value)) return null;
  const cents = Math.round(Number(value) * 100);
  return Number.isFinite(cents) && cents <= 100_000_000 ? cents : null;
}

// ---------------------------------------------------------------- Team
// Mitglieder (ID + Anzeigename) vom Server, auch offline aus dem Gerätespeicher.
// Liegt unter dem Schlüssel der Offline-Daten und wird darum beim Abmelden mitgelöscht.
const teamKey = (uid) => `semihstudio.sync.${uid}.team`;

export function teamMembers() {
  const uid = currentUser()?.id;
  if (!uid) return [];
  try {
    return JSON.parse(localStorage.getItem(teamKey(uid))) || [];
  } catch {
    return [];
  }
}

/** Mitglieder neu laden (wirft bei fehlender Verbindung – die gespeicherte Liste bleibt dann). */
export async function refreshTeam() {
  const uid = currentUser()?.id;
  const { members } = await pb.send('/api/semih/team', {});
  if (uid && currentUser()?.id === uid) {
    try {
      localStorage.setItem(teamKey(uid), JSON.stringify(members));
    } catch {
      /* Speicher voll */
    }
  }
  return members;
}

/** Name eines Mitglieds ("" wenn unbekannt). Das eigene Konto heißt „Du“. */
export function memberName(id, { self = 'Du' } = {}) {
  if (!id) return '';
  if (id === currentUser()?.id && self) return self;
  return teamMembers().find((m) => m.id === id)?.name ?? 'Unbekannt';
}

// ---------------------------------------------------------------- Geräte (für „liegt auf dem Handy von …“)
const DEVICE_KEY = 'semihstudio.device';

/** Zufällige, dauerhafte Kennung dieses Geräts (bleibt auch beim Abmelden). */
export function deviceId() {
  let id = '';
  try {
    id = localStorage.getItem(DEVICE_KEY) || '';
    if (!/^[a-z0-9]{12,40}$/.test(id)) {
      id = newId();
      localStorage.setItem(DEVICE_KEY, id);
    }
  } catch {
    id ||= newId();
  }
  return id;
}

export function deviceKind() {
  if (platform.id === 'android') return 'handy';
  if (platform.id === 'windows' || platform.id === 'desktop') return 'pc';
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  return mobile ? 'browser_handy' : 'browser_pc';
}

const DEVICE_WORDS = {
  handy: 'Handy',
  pc: 'PC',
  browser_handy: 'Handy (im Browser)',
  browser_pc: 'PC (im Browser)',
};

/** Wo liegt eine angehängte Datei? „auf diesem Gerät“ / „auf deinem PC“ / „auf dem Handy von Cem“ */
export function fileLocation(file) {
  if (file.device === deviceId()) return 'auf diesem Gerät';
  const word = DEVICE_WORDS[file.device_kind] ?? 'Gerät';
  if (file.created_by && file.created_by === currentUser()?.id) return `auf deinem ${word}`;
  return `auf dem ${word} von ${memberName(file.created_by) || 'jemandem aus dem Team'}`;
}

/** Dateigröße lesbar: 1234567 -> "1,2 MB" */
export function formatSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

// ---------------------------------------------------------------- Rechte (nur für die Anzeige – der Server prüft selbst)
// Löschen darf, wer etwas angelegt hat – sowie Teamleitung und Admin
export const canDeleteOrder = (order) => canManageTeam() || order.created_by === currentUser()?.id;
export const canRemoveFile = (file) => canManageTeam() || file.created_by === currentUser()?.id;
