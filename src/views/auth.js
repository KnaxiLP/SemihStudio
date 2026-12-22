// Anmelden, Registrieren, Passwort vergessen, E-Mail bestätigen, neues Passwort, neue E-Mail-Adresse.
import { pb, currentUser, refreshAuth } from '../api.js';
import { LEGAL_VERSION, PRIVATE_MODE } from '../legal/operator.js';
import { bindLegalLinks } from './legal.js';
import { navigate } from '../router.js';
import { esc, toast, errorMessage, withBusy } from '../util.js';
import { confirmEmailChange } from '../session.js';

const PASSWORD_HINT = 'Mindestens 10 Zeichen. Am besten ein langer Satz oder ein Passwort-Manager.';

function showError(form, message) {
  const box = form.querySelector('.form-error');
  box.textContent = message;
  box.hidden = !message;
  // Meldung ausblenden, sobald weitergetippt/angeklickt wird
  if (message) form.addEventListener('input', () => (box.hidden = true), { once: true });
}

// ---------------------------------------------------------------------------- Anmelden
export function renderLogin(outlet) {
  document.title = 'Anmelden – SemihStudio';
  if (currentUser()) return navigate('/');

  outlet.innerHTML = `
    <section class="card narrow">
      <h2>Anmelden</h2>
      <form class="stack" novalidate>
        <label>E-Mail-Adresse
          <input name="email" type="email" autocomplete="email" required />
        </label>
        <label>Passwort
          <input name="password" type="password" autocomplete="current-password" required />
        </label>
        <p class="form-error" role="alert" hidden></p>
        <button type="submit" class="btn primary">Anmelden</button>
      </form>
      <p><a href="#/passwort-vergessen">Passwort vergessen?</a></p>
      <p>Noch kein Konto? <a href="#/registrieren">Jetzt registrieren</a></p>
    </section>
  `;

  const form = outlet.querySelector('form');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError(form, '');
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    if (!email || !password) return showError(form, 'Bitte gib E-Mail-Adresse und Passwort ein.');

    await withBusy(form.querySelector('button[type=submit]'), 'Melde an…', async () => {
      try {
        await pb.collection('users').authWithPassword(email, password);
        toast('Angemeldet. Willkommen zurück!', 'success');
        navigate('/');
      } catch (err) {
        const message =
          err.status === 400
            ? 'E-Mail-Adresse oder Passwort ist falsch.'
            : errorMessage(err, 'Anmeldung fehlgeschlagen. Bitte versuche es erneut.');
        showError(form, message);
      }
    });
  });
}

// ---------------------------------------------------------------------------- Registrieren
export function renderRegister(outlet, params = {}) {
  document.title = 'Registrieren – SemihStudio';
  if (currentUser()) return navigate('/');
  // Einladungslink (#/registrieren?code=…) füllt den Code schon aus
  const inviteFromLink = String(params.code || '').slice(0, 40);

  outlet.innerHTML = `
    <section class="card narrow">
      <h2>Konto erstellen</h2>
      ${PRIVATE_MODE ? '<p class="muted">SemihStudio ist privat – für ein Konto brauchst du einen Einladungscode.</p>' : ''}
      <form class="stack" novalidate>
        ${PRIVATE_MODE ? `<label>Einladungscode
          <input name="invite" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false"
                 placeholder="XXXX-XXXX-XXXX" value="${esc(inviteFromLink)}" required />
        </label>` : ''}
        <label>E-Mail-Adresse
          <input name="email" type="email" autocomplete="email" required />
        </label>
        <label>Passwort
          <input name="password" type="password" autocomplete="new-password" minlength="10" required />
          <small class="muted">${PASSWORD_HINT}</small>
        </label>
        <label>Passwort wiederholen
          <input name="passwordConfirm" type="password" autocomplete="new-password" minlength="10" required />
        </label>
        <label class="check">
          <input name="terms" type="checkbox" required />
          <span>Ich akzeptiere die <a href="#/nutzungsbedingungen" data-legal="nutzungsbedingungen">Nutzungsbedingungen</a>.
          Die <a href="#/datenschutz" data-legal="datenschutz">Datenschutzerklärung</a> habe ich zur Kenntnis genommen.</span>
        </label>
        <label class="check">
          <input name="age" type="checkbox" required />
          <span>Ich bin mindestens 16 Jahre alt.</span>
        </label>
        <p class="form-error" role="alert" hidden></p>
        <button type="submit" class="btn primary">Konto erstellen</button>
      </form>
      <p>Schon registriert? <a href="#/login">Anmelden</a></p>
    </section>
  `;

  bindLegalLinks(outlet);
  const form = outlet.querySelector('form');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError(form, '');
    const f = form.elements;
    const email = f.email.value.trim();
    const password = f.password.value;

    const invite = PRIVATE_MODE ? f.invite.value.trim() : '';
    if (PRIVATE_MODE && !invite) return showError(form, 'Bitte gib deinen Einladungscode ein.');
    if (!email) return showError(form, 'Bitte gib deine E-Mail-Adresse ein.');
    if (password.length < 10) return showError(form, 'Das Passwort muss mindestens 10 Zeichen lang sein.');
    if (password !== f.passwordConfirm.value) return showError(form, 'Die beiden Passwörter stimmen nicht überein.');
    if (!f.terms.checked) return showError(form, 'Bitte akzeptiere die Nutzungsbedingungen.');
    if (!f.age.checked) return showError(form, 'Für ein Konto musst du mindestens 16 Jahre alt sein.');

    await withBusy(form.querySelector('button[type=submit]'), 'Erstelle Konto…', async () => {
      try {
        await pb.collection('users').create({
          email,
          password,
          passwordConfirm: f.passwordConfirm.value,
          terms_version: LEGAL_VERSION,
          age_confirmed: true,
          // wird nur vom Server geprüft, nicht gespeichert
          ...(PRIVATE_MODE ? { invite_code: invite } : {}),
        });
      } catch (err) {
        return showError(form, errorMessage(err, 'Das Konto konnte nicht erstellt werden.'));
      }

      // Bestätigungs-E-Mail anfordern und direkt anmelden
      let mailSent = true;
      try {
        await pb.collection('users').requestVerification(email);
      } catch {
        mailSent = false;
      }
      try {
        await pb.collection('users').authWithPassword(email, password);
      } catch {
        /* Anmeldung klappt notfalls manuell */
      }

      toast(
        mailSent
          ? 'Konto erstellt! Bitte bestätige jetzt deine E-Mail-Adresse.'
          : 'Konto erstellt! Die Bestätigungs-E-Mail konnte gerade nicht gesendet werden – versuche es gleich erneut.',
        mailSent ? 'success' : 'info',
      );
      navigate('/');
    });
  });
}

// ---------------------------------------------------------------------------- Passwort vergessen
export function renderForgotPassword(outlet) {
  document.title = 'Passwort vergessen – SemihStudio';
  const user = currentUser();

  outlet.innerHTML = `
    <section class="card narrow">
      <h2>Passwort vergessen</h2>
      <p class="muted">Gib deine E-Mail-Adresse ein. Wir schicken dir einen Link, mit dem du ein neues Passwort festlegen kannst.</p>
      <form class="stack" novalidate>
        <label>E-Mail-Adresse
          <input name="email" type="email" autocomplete="email" required value="" />
        </label>
        <p class="form-error" role="alert" hidden></p>
        <button type="submit" class="btn primary">Link senden</button>
      </form>
      <p><a href="#/login">Zurück zur Anmeldung</a></p>
    </section>
  `;

  const form = outlet.querySelector('form');
  if (user) form.elements.email.value = user.email;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError(form, '');
    const email = form.elements.email.value.trim();
    if (!email) return showError(form, 'Bitte gib deine E-Mail-Adresse ein.');

    await withBusy(form.querySelector('button[type=submit]'), 'Sende…', async () => {
      try {
        await pb.collection('users').requestPasswordReset(email);
        form.outerHTML = `<p class="notice success">Falls es ein Konto mit dieser E-Mail-Adresse gibt, haben wir dir
          einen Link geschickt. Schau auch im Spam-Ordner nach.</p>`;
      } catch (err) {
        showError(form, errorMessage(err));
      }
    });
  });
}

// ---------------------------------------------------------------------------- E-Mail bestätigen (Link aus E-Mail)
export async function renderConfirmVerification(outlet, { token }) {
  document.title = 'E-Mail bestätigen – SemihStudio';
  outlet.innerHTML = `<section class="card narrow"><h2>E-Mail bestätigen</h2><p class="muted">Einen Moment…</p></section>`;
  const card = outlet.querySelector('.card');

  try {
    await pb.collection('users').confirmVerification(token);
    const me = await refreshAuth();
    const inTeam = me?.verified && me.approved !== false;
    card.innerHTML = `
      <h2>E-Mail bestätigt ✅</h2>
      ${
        inTeam
          ? '<p>Du bist im Team und siehst jetzt die Aufträge – auf allen deinen Geräten.</p>'
          : `<p>Jetzt muss dich noch die <strong>Teamleitung freischalten</strong> – sie bekommt dazu automatisch eine
               E-Mail. Sobald es so weit ist, bekommst du auch eine E-Mail und siehst die Aufträge deines Teams.</p>`
      }
      <p class="muted small">Hast du die App auf einem anderen Gerät offen? Tippe dort auf „Ich habe bestätigt“.</p>
      <a class="btn primary" href="#/">${currentUser() ? 'Zur App' : 'Zur Anmeldung'}</a>`;
  } catch (err) {
    card.innerHTML = `
      <h2>Bestätigung fehlgeschlagen</h2>
      <p>${esc(errorMessage(err, 'Der Link ist ungültig oder abgelaufen.'))}</p>
      <p class="muted">Melde dich an und fordere über „E-Mail erneut senden“ einen neuen Link an.</p>
      <a class="btn primary" href="#/">Zur App</a>`;
  }
}

// ---------------------------------------------------------------------------- Neues Passwort (Link aus E-Mail)
export function renderResetPassword(outlet, { token }) {
  document.title = 'Neues Passwort – SemihStudio';
  outlet.innerHTML = `
    <section class="card narrow">
      <h2>Neues Passwort festlegen</h2>
      <form class="stack" novalidate>
        <label>Neues Passwort
          <input name="password" type="password" autocomplete="new-password" minlength="10" required />
          <small class="muted">${PASSWORD_HINT}</small>
        </label>
        <label>Neues Passwort wiederholen
          <input name="passwordConfirm" type="password" autocomplete="new-password" minlength="10" required />
        </label>
        <p class="form-error" role="alert" hidden></p>
        <button type="submit" class="btn primary">Passwort speichern</button>
      </form>
    </section>
  `;

  const form = outlet.querySelector('form');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError(form, '');
    const password = form.elements.password.value;
    const confirm = form.elements.passwordConfirm.value;
    if (password.length < 10) return showError(form, 'Das Passwort muss mindestens 10 Zeichen lang sein.');
    if (password !== confirm) return showError(form, 'Die beiden Passwörter stimmen nicht überein.');

    await withBusy(form.querySelector('button[type=submit]'), 'Speichere…', async () => {
      try {
        await pb.collection('users').confirmPasswordReset(token, password, confirm);
        // Nach einer Passwortänderung sind alle bisherigen Anmeldungen ungültig
        pb.authStore.clear();
        form.closest('.card').innerHTML = `
          <h2>Passwort geändert ✅</h2>
          <p>Du kannst dich jetzt mit deinem neuen Passwort anmelden. Alle anderen Geräte wurden abgemeldet.</p>
          <a class="btn primary" href="#/login">Anmelden</a>`;
      } catch (err) {
        showError(form, errorMessage(err, 'Der Link ist ungültig oder abgelaufen. Fordere einen neuen an.'));
      }
    });
  });
}

// ---------------------------------------------------------------------------- Neue E-Mail bestätigen (Link aus E-Mail)
/** Neue Adresse aus dem Link lesen (steht unverschlüsselt im Token) – nur zur Anzeige. */
function newEmailFromToken(token) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).newEmail || '';
  } catch {
    return '';
  }
}

export function renderConfirmEmailChange(outlet, { token }) {
  document.title = 'Neue E-Mail-Adresse – SemihStudio';
  const newEmail = newEmailFromToken(token);
  outlet.innerHTML = `
    <section class="card narrow">
      <h2>Neue E-Mail-Adresse bestätigen</h2>
      <p>${newEmail ? `Dein Konto bekommt die Adresse <strong>${esc(newEmail)}</strong>.` : 'Dein Konto bekommt die neue Adresse.'}
         Gib zur Sicherheit dein Passwort ein.</p>
      <form class="stack" novalidate>
        <label>Passwort
          <input name="password" type="password" autocomplete="current-password" required />
        </label>
        <p class="form-error" role="alert" hidden></p>
        <button type="submit" class="btn primary">E-Mail-Adresse ändern</button>
      </form>
    </section>
  `;

  const form = outlet.querySelector('form');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError(form, '');
    const password = form.elements.password.value;
    if (!password) return showError(form, 'Bitte gib dein Passwort ein.');

    await withBusy(form.querySelector('button[type=submit]'), 'Ändere…', async () => {
      try {
        await confirmEmailChange(token, password);
        pb.authStore.clear(); // mit der neuen Adresse neu anmelden
        form.closest('.card').innerHTML = `
          <h2>E-Mail-Adresse geändert ✅</h2>
          <p>Melde dich ab jetzt mit ${newEmail ? `<strong>${esc(newEmail)}</strong>` : 'deiner neuen Adresse'} an.
             Die alte Adresse hat eine kurze Info bekommen.</p>
          <a class="btn primary" href="#/login">Anmelden</a>`;
      } catch (err) {
        showError(
          form,
          err.status === 400 && err.response?.data?.password
            ? 'Das Passwort ist falsch.'
            : errorMessage(err, 'Der Link ist ungültig oder abgelaufen. Fordere unter „Konto“ einen neuen an.'),
        );
      }
    });
  });
}
