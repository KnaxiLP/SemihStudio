// Kleine Hilfsfunktionen für die Oberfläche.

/** Text sicher in HTML einsetzen (verhindert, dass Eingaben als HTML/Code ausgeführt werden). */
export function esc(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

/** Datum/Uhrzeit vom Server (z. B. "2026-12-21 19:51:07.552Z") deutsch anzeigen. */
export function formatDateTime(value) {
  if (!value) return '–';
  const date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
}

let toastTimer;
/** Kurze Meldung unten am Bildschirm. type: "info" | "success" | "error" */
export function toast(message, type = 'info') {
  if (!message) return;
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.append(el);
  }
  el.textContent = message;
  el.dataset.type = type;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4500);
}

const FIELD_ERRORS = {
  'email:validation_is_email': 'Bitte gib eine gültige E-Mail-Adresse ein.',
  'email:validation_not_unique': 'Mit dieser E-Mail-Adresse gibt es bereits ein Konto.',
  'email:validation_invalid_email': 'Bitte gib eine gültige E-Mail-Adresse ein.',
  'password:validation_min_text_constraint': 'Das Passwort muss mindestens 10 Zeichen lang sein.',
  'password:validation_max_text_constraint': 'Das Passwort ist zu lang.',
  'passwordConfirm:validation_values_mismatch': 'Die beiden Passwörter stimmen nicht überein.',
  'text:validation_max_text_constraint': 'Der Text ist zu lang.',
  'token:validation_invalid_token': 'Der Link ist ungültig oder abgelaufen.',
};

/** Fehler vom Server in eine verständliche deutsche Meldung übersetzen. */
export function errorMessage(err, fallback = 'Etwas ist schiefgelaufen. Bitte versuche es erneut.') {
  if (!err) return fallback;
  if (err.originalError?.name === 'TimeoutError') return 'Der Server antwortet gerade nicht. Bitte versuche es später erneut.';
  if (err.isAbort) return '';
  if (err.status === 0) return 'Keine Verbindung zum Server. Bist du online?';
  if (err.status === 429) return 'Zu viele Versuche. Bitte warte ein paar Minuten und versuche es dann erneut.';

  const data = err.response?.data;
  if (data && typeof data === 'object') {
    for (const [field, info] of Object.entries(data)) {
      const text = FIELD_ERRORS[`${field}:${info?.code}`];
      if (text) return text;
    }
  }

  // Meldungen aus unseren eigenen Server-Hooks sind schon deutsch
  const message = err.response?.message;
  if (message && /[äöüßÄÖÜ]|Bitte|musst/.test(message)) return message;
  return fallback;
}

/** Button während einer Aktion sperren und Text anzeigen. */
export async function withBusy(button, busyText, action) {
  const original = button.textContent;
  button.disabled = true;
  button.textContent = busyText;
  try {
    return await action();
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}
