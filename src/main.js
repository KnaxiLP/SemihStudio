import './style.css';
import { pb, currentUser, refreshAuth } from './api.js';
import { HAS_SERVER } from './config.js';
import { PRIVATE_MODE } from './legal/operator.js';
import { platform } from './platform.js';
import { route, startRouter, refresh } from './router.js';
import { renderHome } from './views/home.js';
import {
  renderLogin,
  renderRegister,
  renderForgotPassword,
  renderConfirmVerification,
  renderResetPassword,
  renderConfirmEmailChange,
} from './views/auth.js';
import { renderAccount } from './views/account.js';
import { renderAdmin } from './views/admin.js';
import { renderLegalPage } from './views/legal.js';
import { avatarHtml, loadAvatar } from './views/avatar.js';
import { displayName } from './session.js';
import { startSync, onSyncStatus, onSyncRejected } from './sync.js';
import { startUpdates } from './update.js';
import { esc, toast, errorMessage } from './util.js';

document.documentElement.dataset.platform = platform.id;

const app = document.querySelector('#app');
app.innerHTML = `
  <header class="topbar">
    <a class="brand" href="#/">
      <img class="logo" src="./icon.svg" alt="" width="36" height="36" />
      <h1>SemihStudio</h1>
    </a>
    <span class="badge" title="Aktuelle Plattform">${platform.label}</span>
    <span class="sync-status" role="status" aria-live="polite" hidden></span>
    <nav class="account-nav"></nav>
  </header>

  <section class="update-banner card notice-card" role="status" aria-live="polite" hidden></section>

  <main id="view" class="content"></main>

  <footer class="footer">
    <nav>
      ${PRIVATE_MODE ? '' : '<a href="#/impressum">Impressum</a>'}
      <a href="#/datenschutz">Datenschutz</a>
      <a href="#/nutzungsbedingungen">Nutzungsbedingungen</a>
    </nav>
    <div>v${__APP_VERSION__}</div>
  </footer>
`;

// Anmelde-Button bzw. Konto-Button oben rechts
const nav = app.querySelector('.account-nav');
function updateNav() {
  if (!HAS_SERVER) {
    nav.innerHTML = '';
    return;
  }
  const user = currentUser();
  if (!user) {
    nav.innerHTML = '<a class="btn small primary" href="#/login">Anmelden</a>';
    return;
  }
  nav.innerHTML = `<a class="btn small account-btn" href="#/konto" title="Konto">
      ${avatarHtml(user, 'tiny')}<span class="account-name">${esc(displayName(user))}</span></a>`;
  loadAvatar(nav.querySelector('.avatar'), user);
}
updateNav();
pb?.authStore.onChange(updateNav);

// Offline-Anzeige oben: „Offline · 2 Änderungen warten“ bzw. „Synchronisiere…“
const syncBadge = app.querySelector('.sync-status');
onSyncStatus(({ online, pending, syncing }) => {
  const loggedIn = !!currentUser();
  syncBadge.hidden = !loggedIn || (online && pending === 0);
  syncBadge.dataset.state = online ? 'syncing' : 'offline';
  // Auf schmalen Bildschirmen nur „Offline · 2“ (der Rest ist per CSS ausgeblendet)
  const label = online ? (syncing ? 'Synchronisiere…' : 'Wird hochgeladen') : 'Offline';
  const count = pending ? ` · ${pending}` : '';
  const words = pending ? ` Änderung${pending === 1 ? '' : 'en'} warten` : '';
  syncBadge.innerHTML = `${esc(label)}${esc(count)}<span class="wide-only">${esc(words)}</span>`;
  syncBadge.title = online ? '' : 'Du kannst weiterarbeiten – Änderungen werden hochgeladen, sobald du wieder online bist.';
});
onSyncRejected((err) => toast(`Eine Änderung wurde nicht gespeichert: ${errorMessage(err)}`, 'error'));

// Seiten
route('/', renderHome);
if (!PRIVATE_MODE) route('/impressum', (outlet) => renderLegalPage(outlet, 'impressum'));
route('/datenschutz', (outlet) => renderLegalPage(outlet, 'datenschutz'));
route('/nutzungsbedingungen', (outlet) => renderLegalPage(outlet, 'nutzungsbedingungen'));

if (HAS_SERVER) {
  route('/login', renderLogin);
  route('/registrieren', renderRegister);
  route('/passwort-vergessen', renderForgotPassword);
  route('/email-bestaetigen/:token', renderConfirmVerification);
  route('/passwort-neu/:token', renderResetPassword);
  route('/email-aendern/:token', renderConfirmEmailChange);
  route('/konto', renderAccount);
  route('/admin', renderAdmin);
}

startRouter(document.querySelector('#view'));

// Neue App-Version? (Android und Windows; die Website ist immer aktuell)
startUpdates(app.querySelector('.update-banner'));

// Offline-Modus: wartende Änderungen hochladen, sobald der Server erreichbar ist
startSync();

// Website: Service Worker, damit sie auch ohne Internet startet (Android/Windows haben die Dateien schon dabei).
// Holt immer zuerst die neueste Version aus dem Netz – nur offline kommt sie aus dem Zwischenspeicher.
if (platform.id === 'web' && 'serviceWorker' in navigator && window.isSecureContext && import.meta.env.PROD) {
  navigator.serviceWorker.register(`./sw.js?v=${__APP_VERSION__}`).catch(() => {});
}

// Anmeldung im Hintergrund auffrischen (z. B. „E-Mail bestätigt“ auf einem anderen Gerät).
// Die App wartet nicht darauf – sie startet auch, wenn der Server gerade nicht erreichbar ist.
if (currentUser()) {
  const snapshot = () => {
    const u = currentUser();
    return JSON.stringify([u?.id, u?.verified, u?.terms_version]);
  };
  const before = snapshot();
  refreshAuth().then(() => {
    if (snapshot() !== before) refresh();
  });
}
