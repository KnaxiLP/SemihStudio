// Profilbild bzw. Initialen als runder Kreis.
import { avatarSrc, initials } from '../session.js';
import { esc } from '../util.js';

/** HTML für den Kreis mit Initialen (das Bild lädt loadAvatar danach nach). */
export function avatarHtml(user, size = '') {
  return `<span class="avatar ${size}" aria-hidden="true">${esc(initials(user))}</span>`;
}

/** Profilbild in den Kreis laden (falls vorhanden; offline aus dem Gerätespeicher). */
export async function loadAvatar(element, user) {
  if (!element) return;
  const src = await avatarSrc(user);
  if (!element.isConnected) return;
  if (!src) {
    element.textContent = initials(user);
    return;
  }
  const img = document.createElement('img');
  img.alt = '';
  img.src = src;
  element.replaceChildren(img);
}
