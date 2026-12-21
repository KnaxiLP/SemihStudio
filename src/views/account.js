// Konto-Seite: Übersicht, Datenexport, Passwort ändern, Abmelden, Konto löschen.
import { pb, currentUser, refreshAuth, exportMyData } from '../api.js';
import { isNativeApp } from '../platform.js';
import { navigate } from '../router.js';
import { esc, formatDateTime, toast, errorMessage, withBusy } from '../util.js';

export async function renderAccount(outlet) {
  document.title = 'Konto – SemihStudio';
  if (!currentUser()) return navigate('/login');
  const user = (await refreshAuth()) || currentUser();
  if (!user) return navigate('/login');

  outlet.innerHTML = `
    <section class="card">
      <h2>Dein Konto</h2>
      <dl class="facts">
        <dt>E-Mail</dt>
        <dd>${esc(user.email)} ${user.verified ? '<span class="tag ok">bestätigt</span>' : '<span class="tag warn">nicht bestätigt</span>'}</dd>
        <dt>Konto erstellt</dt>
        <dd>${esc(formatDateTime(user.created))}</dd>
        <dt>Nutzungsbedingungen</dt>
        <dd>zugestimmt am ${esc(formatDateTime(user.terms_accepted_at))} (Version ${esc(user.terms_version || '–')})</dd>
      </dl>
      <div class="actions">
        <button type="button" class="btn" data-action="export">Meine Daten herunterladen</button>
        <button type="button" class="btn" data-action="password">Passwort ändern</button>
        <button type="button" class="btn" data-action="logout">Abmelden</button>
      </div>
      <div class="export-box" hidden>
        <p class="muted small">Deine Daten wurden in die Zwischenablage kopiert. Du kannst sie auch hier markieren und kopieren:</p>
        <textarea readonly rows="8"></textarea>
      </div>
    </section>

    <section class="card danger-zone">
      <h2>Konto löschen</h2>
      <p>
        Dein Konto und alle online gespeicherten Daten (z. B. Notizen) werden <strong>sofort und endgültig</strong>
        gelöscht. Aus den Sicherungskopien verschwinden sie automatisch nach spätestens 7 Tagen.
        Tipp: Lade vorher deine Daten herunter.
      </p>
      <form class="stack" novalidate>
        <label>Zur Sicherheit: dein Passwort
          <input name="password" type="password" autocomplete="current-password" required />
        </label>
        <p class="form-error" role="alert" hidden></p>
        <button type="submit" class="btn danger">Konto endgültig löschen</button>
      </form>
    </section>
  `;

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

  // ---- Passwort ändern (per E-Mail-Link)
  outlet.querySelector('[data-action="password"]').addEventListener('click', async (event) => {
    await withBusy(event.currentTarget, 'Sende…', async () => {
      try {
        await pb.collection('users').requestPasswordReset(user.email);
        toast(`Wir haben dir einen Link zum Ändern des Passworts an ${user.email} geschickt.`, 'success');
      } catch (err) {
        toast(errorMessage(err), 'error');
      }
    });
  });

  // ---- Abmelden
  outlet.querySelector('[data-action="logout"]').addEventListener('click', () => {
    pb.authStore.clear();
    toast('Du bist abgemeldet.', 'info');
    navigate('/');
  });

  // ---- Konto löschen
  const form = outlet.querySelector('.danger-zone form');
  const errorBox = form.querySelector('.form-error');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.hidden = true;
    const password = form.elements.password.value;
    if (!password) {
      errorBox.textContent = 'Bitte gib dein Passwort ein.';
      errorBox.hidden = false;
      return;
    }
    if (!window.confirm('Willst du dein Konto und alle Online-Daten wirklich endgültig löschen?')) return;

    await withBusy(form.querySelector('button'), 'Lösche…', async () => {
      try {
        // Passwort prüfen, dann löschen
        await pb.collection('users').authWithPassword(user.email, password);
        await pb.collection('users').delete(user.id);
        pb.authStore.clear();
        toast('Dein Konto und alle Online-Daten wurden gelöscht.', 'success');
        navigate('/');
      } catch (err) {
        errorBox.textContent =
          err.status === 400 ? 'Das Passwort ist falsch.' : errorMessage(err, 'Löschen fehlgeschlagen.');
        errorBox.hidden = false;
      }
    });
  });
}
