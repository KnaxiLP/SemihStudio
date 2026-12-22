// Konto-Seite: Profil (Name, Bild), E-Mail-Adresse, Passwort, Geräte, Datenexport, Admin, Konto löschen.
import { pb, currentUser, refreshAuth, exportMyData, isTeamMember, isTeamLead, canManageTeam } from '../api.js';
import { localFilesUsage, deleteLocalFilesOf } from '../localfiles.js';
import { formatSize } from '../orders.js';
import { isNativeApp } from '../platform.js';
import { navigate } from '../router.js';
import {
  changePassword,
  displayName,
  logout,
  logoutAllDevices,
  prepareAvatar,
  removeAvatar,
  requestEmailChange,
  saveName,
  serverApiVersion,
  uploadAvatar,
} from '../session.js';
import { pendingChanges } from '../sync.js';
import { esc, formatDateTime, toast, errorMessage, withBusy } from '../util.js';
import { avatarHtml, loadAvatar } from './avatar.js';

const PASSWORD_HINT = 'Mindestens 10 Zeichen. Am besten ein langer Satz oder ein Passwort-Manager.';

function showError(form, message) {
  const box = form.querySelector('.form-error');
  box.textContent = message;
  box.hidden = !message;
  if (message) form.addEventListener('input', () => (box.hidden = true), { once: true });
}

export async function renderAccount(outlet) {
  document.title = 'Konto – SemihStudio';
  if (!currentUser()) return navigate('/login');
  const user = (await refreshAuth()) || currentUser();
  if (!user) return navigate('/login');

  outlet.innerHTML = `
    <section class="card">
      <h2>Profil</h2>
      <div class="profile">
        ${avatarHtml(user, 'big')}
        <form class="stack name-form" novalidate>
          <label>Anzeigename <small class="muted">(freiwillig)</small>
            <input name="name" type="text" maxlength="50" autocomplete="nickname" placeholder="z. B. dein Vorname"
                   value="${esc(user.name || '')}" />
          </label>
          <p class="form-error" role="alert" hidden></p>
          <div class="actions">
            <button type="submit" class="btn primary">Name speichern</button>
            <label class="btn file-btn">Bild wählen
              <input name="avatar" type="file" accept="image/jpeg,image/png,image/webp,image/*" hidden />
            </label>
            <button type="button" class="btn" data-action="remove-avatar" ${user.avatar ? '' : 'hidden'}>Bild entfernen</button>
          </div>
        </form>
      </div>
      <p class="muted small">Name und Bild sind freiwillig. Das Bild kannst nur du sehen; das Foto wird vorher
         verkleinert, dabei gehen auch Ortsangaben aus der Kamera verloren.</p>
    </section>

    <section class="card">
      <h2>Dein Konto</h2>
      <dl class="facts">
        <dt>E-Mail</dt>
        <dd>${esc(user.email)} ${user.verified ? '<span class="tag ok">bestätigt</span>' : '<span class="tag warn">nicht bestätigt</span>'}</dd>
        <dt>Konto erstellt</dt>
        <dd>${esc(formatDateTime(user.created))}</dd>
        <dt>Im Team</dt>
        <dd>${
          user.is_admin
            ? 'Admin (Technik)'
            : isTeamLead(user)
              ? 'Teamleitung'
              : isTeamMember(user)
                ? 'Mitglied'
                : user.verified
                  ? '<span class="tag warn">wartet auf Freischaltung</span>'
                  : '<span class="tag warn">E-Mail noch nicht bestätigt</span>'
        }</dd>
        <dt>Nutzungsbedingungen</dt>
        <dd>zugestimmt am ${esc(formatDateTime(user.terms_accepted_at))} (Version ${esc(user.terms_version || '–')})</dd>
      </dl>

      <details class="sub" data-needs-server="2">
        <summary>E-Mail-Adresse ändern</summary>
        <form class="stack email-form" novalidate>
          <label>Neue E-Mail-Adresse
            <input name="email" type="email" autocomplete="email" required />
          </label>
          <p class="muted small">Wir schicken einen Bestätigungslink an die neue Adresse. Erst wenn du ihn öffnest
             (und dein Passwort eingibst), wird die Adresse geändert.</p>
          <p class="form-error" role="alert" hidden></p>
          <button type="submit" class="btn primary">Bestätigungslink senden</button>
        </form>
      </details>

      <details class="sub">
        <summary>Passwort ändern</summary>
        <form class="stack password-form" novalidate>
          <input type="text" name="username" autocomplete="username" value="${esc(user.email)}" hidden />
          <label>Aktuelles Passwort
            <input name="old" type="password" autocomplete="current-password" required />
          </label>
          <label>Neues Passwort
            <input name="password" type="password" autocomplete="new-password" minlength="10" required />
            <small class="muted">${PASSWORD_HINT}</small>
          </label>
          <label>Neues Passwort wiederholen
            <input name="confirm" type="password" autocomplete="new-password" minlength="10" required />
          </label>
          <p class="form-error" role="alert" hidden></p>
          <button type="submit" class="btn primary">Passwort ändern</button>
          <p class="muted small">Alle anderen Geräte werden dabei abgemeldet. Aktuelles Passwort vergessen?
             <button type="button" class="link-btn" data-action="reset-mail">Link per E-Mail schicken</button></p>
        </form>
      </details>

      <div class="actions">
        <button type="button" class="btn" data-action="export">Meine Daten herunterladen</button>
        <button type="button" class="btn" data-action="logout">Abmelden</button>
      </div>
      <div class="export-box" hidden>
        <p class="muted small">Deine Daten wurden in die Zwischenablage kopiert. Du kannst sie auch hier markieren und kopieren:</p>
        <textarea readonly rows="8"></textarea>
      </div>
    </section>

    <section class="card">
      <h2>Geräte</h2>
      <p>Handy verloren oder an einem fremden Gerät angemeldet? Dann melde alle anderen Geräte ab –
         dieses Gerät bleibt angemeldet.</p>
      <div class="actions" data-needs-server="2">
        <button type="button" class="btn" data-action="logout-all">Auf allen anderen Geräten abmelden</button>
      </div>
      <p class="muted small local-files" hidden></p>
    </section>

    ${
      canManageTeam(user)
        ? `<section class="card">
            <h2>${user.is_admin ? 'Admin' : 'Teamleitung'}</h2>
            <p>${
              user.is_admin
                ? 'Übersicht über alle Aufträge, Team verwalten (freischalten, Teamleitung bestimmen), einladen und Technik.'
                : 'Übersicht über alle Aufträge, neue Leute freischalten, Team verwalten und einladen.'
            }</p>
            <a class="btn primary" href="#/admin">Verwaltung öffnen</a>
          </section>`
        : ''
    }

    <section class="card danger-zone">
      <h2>Konto löschen</h2>
      <p>
        Dein Konto, dein Profil und deine Datei-Einträge werden <strong>sofort und endgültig</strong> gelöscht,
        ebenso die Dateien, die du auf diesem Gerät angehängt hast. Aus den Sicherungskopien verschwindet alles
        automatisch nach spätestens 7 Tagen. Die <strong>Aufträge</strong>, die du angelegt hast, gehören dem Team
        und bleiben erhalten – ohne Hinweis auf dich. Tipp: Lade vorher deine Daten herunter.
      </p>
      <form class="stack delete-form" novalidate>
        <label>Zur Sicherheit: dein Passwort
          <input name="password" type="password" autocomplete="current-password" required />
        </label>
        <p class="form-error" role="alert" hidden></p>
        <button type="submit" class="btn danger">Konto endgültig löschen</button>
      </form>
    </section>
  `;

  const avatarEl = outlet.querySelector('.profile .avatar');
  loadAvatar(avatarEl, user);

  // Angehängte Dateien, die auf diesem Gerät liegen
  localFilesUsage().then(({ count, bytes }) => {
    const el = outlet.querySelector('.local-files');
    if (!el || !count) return;
    el.textContent =
      `Auf diesem Gerät liegen ${count} angehängte Datei${count === 1 ? '' : 'en'} (${formatSize(bytes)}). ` +
      'Sie bleiben beim Abmelden hier, damit du sie beim nächsten Anmelden wieder öffnen kannst.';
    el.hidden = false;
  });

  // Funktionen, die ein aktuelles Server-Update brauchen, bei älterem Server ausblenden
  serverApiVersion()
    .then((version) => {
      for (const el of outlet.querySelectorAll('[data-needs-server]')) {
        if (version >= Number(el.dataset.needsServer)) continue;
        const note = document.createElement('p');
        note.className = 'muted small';
        note.textContent = 'Kommt mit dem nächsten Server-Update.';
        el.replaceWith(note);
      }
    })
    .catch(() => {
      /* offline – die Funktionen melden das beim Ausprobieren */
    });

  // ---- Profil: Name
  const nameForm = outlet.querySelector('.name-form');
  nameForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError(nameForm, '');
    await withBusy(nameForm.querySelector('button[type=submit]'), 'Speichere…', async () => {
      try {
        const record = await saveName(nameForm.elements.name.value);
        toast(record.name ? `Gespeichert – hallo ${record.name}!` : 'Name entfernt.', 'success');
        loadAvatar(avatarEl, record);
      } catch (err) {
        showError(nameForm, errorMessage(err, 'Der Name konnte nicht gespeichert werden.'));
      }
    });
  });

  // ---- Profil: Bild
  const fileInput = nameForm.elements.avatar;
  const removeBtn = outlet.querySelector('[data-action="remove-avatar"]');
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    const label = fileInput.closest('label');
    label.classList.add('busy');
    try {
      const record = await uploadAvatar(await prepareAvatar(file));
      await loadAvatar(avatarEl, record);
      removeBtn.hidden = false;
      toast('Profilbild gespeichert.', 'success');
    } catch (err) {
      toast(err.status === undefined ? err.message : errorMessage(err, 'Das Bild konnte nicht gespeichert werden.'), 'error');
    } finally {
      label.classList.remove('busy');
    }
  });
  removeBtn.addEventListener('click', async () => {
    await withBusy(removeBtn, 'Entferne…', async () => {
      try {
        const record = await removeAvatar();
        await loadAvatar(avatarEl, record);
        removeBtn.hidden = true;
        toast('Profilbild entfernt.', 'success');
      } catch (err) {
        toast(errorMessage(err), 'error');
      }
    });
  });

  // ---- E-Mail-Adresse ändern
  const emailForm = outlet.querySelector('.email-form');
  emailForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError(emailForm, '');
    const newEmail = emailForm.elements.email.value.trim();
    if (!newEmail) return showError(emailForm, 'Bitte gib die neue E-Mail-Adresse ein.');
    if (newEmail.toLowerCase() === String(user.email).toLowerCase()) {
      return showError(emailForm, 'Das ist schon deine aktuelle Adresse.');
    }
    await withBusy(emailForm.querySelector('button[type=submit]'), 'Sende…', async () => {
      try {
        await requestEmailChange(newEmail);
        emailForm.reset();
        emailForm.closest('details').open = false;
        toast(`Wir haben dir einen Bestätigungslink an ${newEmail} geschickt.`, 'success');
      } catch (err) {
        showError(emailForm, errorMessage(err, 'Das hat nicht geklappt. Prüfe die Adresse.'));
      }
    });
  });

  // ---- Passwort ändern
  const pwForm = outlet.querySelector('.password-form');
  pwForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError(pwForm, '');
    const f = pwForm.elements;
    if (!f.old.value) return showError(pwForm, 'Bitte gib dein aktuelles Passwort ein.');
    if (f.password.value.length < 10) return showError(pwForm, 'Das neue Passwort muss mindestens 10 Zeichen lang sein.');
    if (f.password.value !== f.confirm.value) return showError(pwForm, 'Die beiden neuen Passwörter stimmen nicht überein.');
    await withBusy(pwForm.querySelector('button[type=submit]'), 'Ändere…', async () => {
      try {
        await changePassword(f.old.value, f.password.value);
        pwForm.reset();
        pwForm.closest('details').open = false;
        toast('Passwort geändert. Alle anderen Geräte wurden abgemeldet.', 'success');
      } catch (err) {
        showError(
          pwForm,
          err.response?.data?.oldPassword ? 'Das aktuelle Passwort ist falsch.' : errorMessage(err, 'Das Passwort konnte nicht geändert werden.'),
        );
      }
    });
  });

  // ---- Passwort per E-Mail-Link (falls das aktuelle vergessen ist)
  outlet.querySelector('[data-action="reset-mail"]').addEventListener('click', async (event) => {
    await withBusy(event.currentTarget, 'Sende…', async () => {
      try {
        await pb.collection('users').requestPasswordReset(user.email);
        toast(`Wir haben dir einen Link zum Ändern des Passworts an ${user.email} geschickt.`, 'success');
      } catch (err) {
        toast(errorMessage(err), 'error');
      }
    });
  });

  // ---- Datenexport
  outlet.querySelector('[data-action="export"]').addEventListener('click', async (event) => {
    await withBusy(event.currentTarget, 'Exportiere…', async () => {
      try {
        const data = await exportMyData();
        const json = JSON.stringify(data, null, 2);
        const date = new Date().toISOString().slice(0, 10);

        if (isNativeApp) {
          // In der Android-App: in die Zwischenablage + zum Markieren anzeigen
          const box = outlet.querySelector('.export-box');
          box.querySelector('textarea').value = json;
          box.hidden = false;
          try {
            await navigator.clipboard.writeText(json);
          } catch {
            box.querySelector('p').textContent = 'Markiere den Text und kopiere ihn:';
          }
          toast('Daten exportiert.', 'success');
        } else {
          const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
          const link = document.createElement('a');
          link.href = url;
          link.download = `semihstudio-daten-${date}.json`;
          document.body.append(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 10000);
          toast('Deine Daten wurden heruntergeladen.', 'success');
        }
      } catch (err) {
        toast(errorMessage(err, 'Export fehlgeschlagen.'), 'error');
      }
    });
  });

  // ---- Abmelden (warnt, wenn offline gemachte Änderungen noch nicht hochgeladen sind)
  outlet.querySelector('[data-action="logout"]').addEventListener('click', () => {
    const pending = pendingChanges();
    if (
      pending > 0 &&
      !window.confirm(
        `${pending} Änderung${pending === 1 ? ' ist' : 'en sind'} noch nicht hochgeladen (keine Verbindung?). ` +
          'Beim Abmelden gehen sie verloren. Trotzdem abmelden?',
      )
    ) {
      return;
    }
    logout();
    toast('Du bist abgemeldet.', 'info');
    navigate('/');
  });

  // ---- Auf allen anderen Geräten abmelden
  outlet.querySelector('[data-action="logout-all"]')?.addEventListener('click', async (event) => {
    if (!window.confirm('Alle anderen Geräte abmelden? Dort musst du dich danach neu anmelden.')) return;
    await withBusy(event.currentTarget, 'Melde ab…', async () => {
      try {
        await logoutAllDevices();
        toast('Alle anderen Geräte wurden abgemeldet.', 'success');
      } catch (err) {
        toast(errorMessage(err), 'error');
      }
    });
  });

  // ---- Konto löschen
  const form = outlet.querySelector('.delete-form');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError(form, '');
    const password = form.elements.password.value;
    if (!password) return showError(form, 'Bitte gib dein Passwort ein.');
    if (!window.confirm(`${displayName(user)}, willst du dein Konto und alle Online-Daten wirklich endgültig löschen?`)) return;

    await withBusy(form.querySelector('button'), 'Lösche…', async () => {
      try {
        // Passwort prüfen, dann löschen
        await pb.collection('users').authWithPassword(user.email, password);
        await pb.collection('users').delete(user.id);
        await deleteLocalFilesOf(user.id);
        logout(user.id);
        toast('Dein Konto und alle Online-Daten wurden gelöscht.', 'success');
        navigate('/');
      } catch (err) {
        showError(form, err.status === 400 ? 'Das Passwort ist falsch.' : errorMessage(err, 'Löschen fehlgeschlagen.'));
      }
    });
  });
}
