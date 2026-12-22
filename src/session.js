// Konto-Funktionen: Abmelden, Profil, Passwort, E-Mail-Adresse, Admin-Bereich.
import { pb, currentUser } from './api.js';
import { clearSyncData } from './sync.js';

// ---------------------------------------------------------------- Server-Funktionen
let apiVersionPromise = null;

/**
 * Welche Funktionen kann der Server? (1 = vor den Konto-Funktionen, 2 = Profil/E-Mail/Admin …)
 * Wirft einen Fehler, wenn der Server nicht erreichbar ist.
 */
export function serverApiVersion() {
  if (!apiVersionPromise) {
    apiVersionPromise = pb.send('/api/semih/status', {}).then(
      (res) => Number(res?.apiVersion) || 1,
      (err) => {
        apiVersionPromise = null;
        if (err.status === 404) return 1; // Server noch nicht aktualisiert
        throw err;
      },
    );
  }
  return apiVersionPromise;
}

// ---------------------------------------------------------------- Abmelden
/** Abmelden und die Offline-Daten dieses Kontos vom Gerät löschen. */
export function logout(uid = pb.authStore.record?.id) {
  clearSyncData(uid);
  forgetAvatar(uid);
  pb.authStore.clear();
}

/** Alle anderen Geräte abmelden (dieses Gerät bleibt angemeldet). */
export async function logoutAllDevices() {
  const { token } = await pb.send('/api/semih/logout-all', { method: 'POST' });
  pb.authStore.save(token, pb.authStore.record);
}

// ---------------------------------------------------------------- Passwort & E-Mail
/** Passwort ändern. Danach sind alle anderen Geräte abgemeldet; dieses meldet sich neu an. */
export async function changePassword(oldPassword, newPassword) {
  const user = currentUser();
  await pb.collection('users').update(user.id, {
    oldPassword,
    password: newPassword,
    passwordConfirm: newPassword,
  });
  await pb.collection('users').authWithPassword(user.email, newPassword);
}

/** Bestätigungs-Link an die neue Adresse schicken. */
export function requestEmailChange(newEmail) {
  return pb.collection('users').requestEmailChange(newEmail);
}

/** Link aus der E-Mail bestätigen (mit Passwort). Danach muss man sich neu anmelden. */
export async function confirmEmailChange(token, password) {
  const uid = pb.authStore.record?.id;
  await pb.collection('users').confirmEmailChange(token, password);
  forgetAvatar(uid);
}

// ---------------------------------------------------------------- Profil
/** Anzeigename speichern ("" = keiner). */
export function saveName(name) {
  return pb.collection('users').update(currentUser().id, { name: name.trim() });
}

const AVATAR_SIZE = 256;
const avatarKey = (uid) => `semihstudio.avatar.${uid}`;

function forgetAvatar(uid) {
  try {
    if (uid) localStorage.removeItem(avatarKey(uid));
  } catch {
    /* ignorieren */
  }
}

function rememberAvatar(uid, file, dataUrl) {
  try {
    localStorage.setItem(avatarKey(uid), JSON.stringify({ file, dataUrl }));
  } catch {
    /* Speicher voll – dann eben ohne Offline-Bild */
  }
}

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/**
 * Bild quadratisch zuschneiden und auf 256×256 verkleinern. Dabei gehen auch versteckte Angaben im Foto
 * verloren (z. B. GPS-Ort aus der Kamera) – gut für den Datenschutz.
 */
export async function prepareAvatar(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('Bitte wähle ein Bild aus.');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('Dieses Bild kann nicht gelesen werden. Versuche ein JPG oder PNG.');
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  canvas
    .getContext('2d')
    .drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      AVATAR_SIZE,
      AVATAR_SIZE,
    );
  bitmap.close?.();
  const toBlob = (type) => new Promise((resolve) => canvas.toBlob(resolve, type, 0.85));
  let blob = await toBlob('image/webp');
  if (!blob || blob.type !== 'image/webp') blob = await toBlob('image/jpeg');
  if (!blob) throw new Error('Das Bild konnte nicht verarbeitet werden.');
  return blob;
}

/** Profilbild hochladen (vorher mit prepareAvatar verkleinern). */
export async function uploadAvatar(blob) {
  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
  const form = new FormData();
  form.append('avatar', blob, `profilbild.${ext}`);
  const record = await pb.collection('users').update(currentUser().id, form);
  rememberAvatar(record.id, record.avatar, await blobToDataUrl(blob));
  return record;
}

export async function removeAvatar() {
  const record = await pb.collection('users').update(currentUser().id, { avatar: null });
  forgetAvatar(record.id);
  return record;
}

/**
 * Profilbild als Bild-Adresse ("" = keins). Das Bild ist auf dem Server geschützt (nur für dich abrufbar)
 * und wird auf dem Gerät zwischengespeichert, damit es auch offline angezeigt wird.
 */
export async function avatarSrc(user) {
  if (!user?.avatar) return '';
  try {
    const cached = JSON.parse(localStorage.getItem(avatarKey(user.id)));
    if (cached?.file === user.avatar && cached.dataUrl) return cached.dataUrl;
  } catch {
    /* kein Zwischenspeicher */
  }
  try {
    const token = await pb.files.getToken();
    const response = await fetch(pb.files.getURL(user, user.avatar, { token }));
    if (!response.ok) return '';
    const dataUrl = await blobToDataUrl(await response.blob());
    rememberAvatar(user.id, user.avatar, dataUrl);
    return dataUrl;
  } catch {
    return ''; // offline o. Ä. – dann die Initialen
  }
}

/** Anzeigename oder (falls keiner) der Teil der E-Mail-Adresse vor dem @. */
export function displayName(user) {
  return (user?.name || '').trim() || String(user?.email || '').split('@')[0] || 'Konto';
}

/** Ein bis zwei Buchstaben für das Profilbild-Ersatzbild. */
export function initials(user) {
  const parts = displayName(user).split(/[\s._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] || '?').slice(0, 2);
  return letters.toUpperCase();
}

// ---------------------------------------------------------------- Admin
// Verwaltung für Admin und Teamleitung (was wer darf, prüft der Server – siehe semihstudio.pb.js, Punkt 6)
const userPath = (id, action = '') => `/api/semih/admin/users/${encodeURIComponent(id)}${action}`;
export const admin = {
  overview: () => pb.send('/api/semih/admin/overview', {}),
  renewInviteCode: () => pb.send('/api/semih/admin/invite-code', { method: 'POST' }),
  deleteUser: (id) => pb.send(userPath(id), { method: 'DELETE' }),
  approve: (id) => pb.send(userPath(id, '/approve'), { method: 'POST' }),
  removeFromTeam: (id) => pb.send(userPath(id, '/remove'), { method: 'POST' }),
  setLead: (id, lead) => pb.send(userPath(id, '/role'), { method: 'POST', body: { lead } }),
  // Hilfe bei Problemen mit dem Konto: dieselben E-Mails, die man auch selbst anfordern kann
  resendVerification: (email) => pb.collection('users').requestVerification(email),
  sendPasswordReset: (email) => pb.collection('users').requestPasswordReset(email),
};

/** Wie viele Konten warten auf die Freischaltung? (für das Zähler-Abzeichen im Menü) */
export const pendingApprovals = (users) => users.filter((u) => u.verified && u.approved === false && !u.admin);
