import './style.css';
import { pb, currentUser, refreshAuth, isTeamMember, canManageTeam } from './api.js';
import { HAS_SERVER } from './config.js';
import { PRIVATE_MODE } from './legal/operator.js';
import { platform } from './platform.js';
import { route, startRouter, refresh, currentPath } from './router.js';
import { renderOrders, renderNewOrder, renderOrderDetail } from './views/orders.js';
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
import { displayName, admin, pendingApprovals } from './session.js';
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

  <nav class="main-nav" aria-label="Hauptmenü" hidden></nav>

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

// Hauptmenü: am PC unter der Kopfzeile, am Handy als Leiste unten.
// Admin und Teamleitung sehen zusätzlich die Verwaltung – mit Zähler, wenn jemand auf die Freischaltung wartet.
const mainNav = app.querySelector('.main-nav');
let pendingCount = 0;
function updateMainNav() {
  const user = currentUser();
  mainNav.hidden = !isTeamMember(user);
  document.body.classList.toggle('has-main-nav', !mainNav.hidden);
  if (mainNav.hidden) return;
  const badge = pendingCount
    ? ` <span class="nav-badge" title="${pendingCount} warten auf Freischaltung">${pendingCount}</span>`
    : '';
  const items = [
    { path: '/', icon: '📋', label: 'Aufträge', match: (p) => p === '/' || p.startsWith('/auftrag') },
    canManageTeam(user) && {
      path: '/admin',
      icon: '📊',
      label: user.is_admin ? 'Admin' : 'Teamleitung',
      extra: badge,
      match: (p) => p.startsWith('/admin'),
    },
    { path: '/konto', icon: '👤', label: 'Konto', match: (p) => p === '/konto' },
  ].filter(Boolean);
  const path = currentPath();
  mainNav.innerHTML = items
    .map(
      (item) =>
        `<a href="#${item.path}"${item.match(path) ? ' aria-current="page"' : ''}><span aria-hidden="true">${item.icon}</span> ${item.label}${item.extra || ''}</a>`,
    )
    .join('');
}
updateMainNav();
pb?.authStore.onChange(updateMainNav);
window.addEventListener('hashchange', updateMainNav);

/** Zähler „wartet auf Freischaltung“ neu laden (Admin/Teamleitung). Die Verwaltung meldet Änderungen selbst. */
function updatePendingCount() {
  if (!canManageTeam()) return;
  admin
    .overview()
    .then(({ users }) => {
      pendingCount = pendingApprovals(users).length;
      updateMainNav();
    })
    .catch(() => {});
}
window.addEventListener('semih:pending', (event) => {
  pendingCount = event.detail;
  updateMainNav();
});
// Nach dem Anmelden (oder wenn jemand Teamleitung wird) den Zähler einmal laden
let pendingFor = '';
function watchManager() {
  const user = currentUser();
  const key = canManageTeam(user) ? user.id : '';
  if (key === pendingFor) return;
  pendingFor = key;
  pendingCount = 0;
  updateMainNav();
  if (key) updatePendingCount();
}
watchManager();
pb?.authStore.onChange(watchManager);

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
route('/', renderOrders);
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
  route('/auftrag/neu', renderNewOrder);
  route('/auftrag/:id', renderOrderDetail);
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

// Anmeldung im Hintergrund auffrischen (z. B. „E-Mail bestätigt“ auf einem anderen Gerät, „freigeschaltet“,
// neue Rolle). Die App wartet nicht darauf – sie startet auch, wenn der Server gerade nicht erreichbar ist.
// Wer noch auf etwas wartet (Bestätigung, Freischaltung), bekommt den neuen Stand auch beim Zurückkehren in die App.
const snapshot = () => {
  const u = currentUser();
  return JSON.stringify([u?.id, u?.verified, u?.approved, u?.role, u?.is_admin, u?.terms_version]);
};
function refreshAccount() {
  if (!currentUser()) return;
  const before = snapshot();
  refreshAuth().then(() => {
    if (snapshot() !== before) refresh();
    updatePendingCount();
  });
}
refreshAccount();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && (!isTeamMember() || canManageTeam())) refreshAccount();
});
