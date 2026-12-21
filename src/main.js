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
} from './views/auth.js';
import { renderAccount } from './views/account.js';
import { renderLegalPage } from './views/legal.js';
import { startUpdates } from './update.js';

document.documentElement.dataset.platform = platform.id;

const app = document.querySelector('#app');
app.innerHTML = `
  <header class="topbar">
    <a class="brand" href="#/">
      <img class="logo" src="./icon.svg" alt="" width="36" height="36" />
      <h1>SemihStudio</h1>
    </a>
    <span class="badge" title="Aktuelle Plattform">${platform.label}</span>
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
  nav.innerHTML = currentUser()
    ? '<a class="btn small" href="#/konto">Konto</a>'
    : '<a class="btn small primary" href="#/login">Anmelden</a>';
}
updateNav();
pb?.authStore.onChange(updateNav);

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
  route('/konto', renderAccount);
}

startRouter(document.querySelector('#view'));

// Neue App-Version? (Android und Windows; die Website ist immer aktuell)
startUpdates(app.querySelector('.update-banner'));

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
