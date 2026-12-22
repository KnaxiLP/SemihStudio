// Admin-Bereich: Einladungslink verschicken, Einladungscode erneuern, Konten ansehen und löschen.
// Sichtbar nur für Admins (bestätigtes Konto mit derselben E-Mail wie ein Admin-Konto des Servers).
// Der Server prüft das bei jeder Anfrage selbst – diese Seite ist nur die Oberfläche dafür.
import { currentUser, refreshAuth } from '../api.js';
import { WEB_URL } from '../config.js';
import { navigate } from '../router.js';
import { admin, displayName } from '../session.js';
import { esc, formatDateTime, toast, errorMessage, withBusy } from '../util.js';
import { avatarHtml } from './avatar.js';

const inviteLink = (code) => `${WEB_URL}/#/registrieren?code=${encodeURIComponent(code)}`;

export async function renderAdmin(outlet) {
  document.title = 'Admin – SemihStudio';
  if (!currentUser()) return navigate('/login');
  const me = (await refreshAuth()) || currentUser();
  if (!me?.is_admin) return navigate('/konto');

  outlet.innerHTML = `
    <section class="card">
      <h2>Einladen</h2>
      <p>Wer diesen Link hat, kann ein Konto erstellen. Schick ihn nur <strong>persönlich</strong> an Familie und
         Freunde (z. B. per WhatsApp) – nicht öffentlich posten. So bleibt SemihStudio privat.</p>
      <label>Einladungslink
        <input class="invite-link" type="text" readonly value="Lade…" />
      </label>
      <p class="muted small">Oder nur den Code: <code class="invite-code">…</code></p>
      <div class="actions">
        <button type="button" class="btn primary" data-action="copy" disabled>Link kopieren</button>
        <button type="button" class="btn" data-action="share" hidden>Teilen…</button>
        <button type="button" class="btn" data-action="renew" disabled>Neuen Code erzeugen</button>
      </div>
      <p class="muted small">Neuer Code: Der alte Code und alte Links funktionieren dann nicht mehr. Bestehende
         Konten bleiben, wie sie sind.</p>
    </section>

    <section class="card">
      <h2>Konten <span class="muted user-count"></span></h2>
      <p class="muted small">Kennst du jemanden in der Liste nicht? Dann ist der Code wohl in falsche Hände geraten:
         Konto löschen und einen neuen Code erzeugen.</p>
      <ul class="user-list"><li class="muted">Lade…</li></ul>
    </section>

    <p><a href="#/konto">← Zurück zum Konto</a></p>
  `;

  const linkInput = outlet.querySelector('.invite-link');
  const codeEl = outlet.querySelector('.invite-code');
  const copyBtn = outlet.querySelector('[data-action="copy"]');
  const shareBtn = outlet.querySelector('[data-action="share"]');
  const renewBtn = outlet.querySelector('[data-action="renew"]');
  const list = outlet.querySelector('.user-list');
  const count = outlet.querySelector('.user-count');

  function showCode(code) {
    if (!code) {
      linkInput.value = 'Kein Einladungscode eingerichtet – „Neuen Code erzeugen“ drücken.';
      codeEl.textContent = '–';
      copyBtn.disabled = true;
      shareBtn.hidden = true;
      return;
    }
    linkInput.value = inviteLink(code);
    codeEl.textContent = code;
    copyBtn.disabled = false;
    shareBtn.hidden = typeof navigator.share !== 'function';
  }

  function showUsers(users) {
    count.textContent = `(${users.length})`;
    list.replaceChildren(
      ...users.map((u) => {
        const li = document.createElement('li');
        const deletable = !u.admin && u.id !== me.id;
        li.innerHTML = `
          ${avatarHtml(u, 'small')}
          <div class="user-info">
            <strong>${esc(displayName(u))}</strong>
            <span class="muted small">${esc(u.email)}</span>
            <span class="muted small">seit ${esc(formatDateTime(u.created))}
              ${u.admin ? '<span class="tag ok">Admin</span>' : ''}
              ${u.verified ? '' : '<span class="tag warn">nicht bestätigt</span>'}
              ${u.id === me.id ? '<span class="tag">du</span>' : ''}</span>
          </div>
          ${deletable ? '<button type="button" class="btn small danger" data-action="delete">Löschen</button>' : ''}`;
        li.querySelector('[data-action="delete"]')?.addEventListener('click', (event) =>
          deleteUser(u, event.currentTarget),
        );
        return li;
      }),
    );
  }

  async function load() {
    try {
      const data = await admin.overview();
      showCode(data.inviteCode);
      showUsers(data.users);
      renewBtn.disabled = false;
    } catch (err) {
      const message = errorMessage(err, 'Der Admin-Bereich konnte nicht geladen werden.');
      linkInput.value = message;
      list.innerHTML = `<li class="muted">${esc(message)}</li>`;
      if (err.status === 403) navigate('/konto');
    }
  }

  async function deleteUser(u, button) {
    if (!window.confirm(`Konto ${u.email} und alle Daten darin endgültig löschen?`)) return;
    await withBusy(button, 'Lösche…', async () => {
      try {
        await admin.deleteUser(u.id);
        toast(`Konto ${u.email} gelöscht.`, 'success');
        await load();
      } catch (err) {
        toast(errorMessage(err, 'Löschen fehlgeschlagen.'), 'error');
      }
    });
  }

  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(linkInput.value);
      toast('Link kopiert – jetzt z. B. in WhatsApp einfügen.', 'success');
    } catch {
      linkInput.select();
      toast('Markiere den Link und kopiere ihn.', 'info');
    }
  });

  shareBtn.addEventListener('click', async () => {
    try {
      await navigator.share({
        title: 'Einladung zu SemihStudio',
        text: 'Hier kannst du dir ein SemihStudio-Konto erstellen:',
        url: linkInput.value,
      });
    } catch {
      /* Teilen abgebrochen */
    }
  });

  renewBtn.addEventListener('click', async () => {
    if (!window.confirm('Neuen Einladungscode erzeugen? Der alte Code und alte Links funktionieren dann nicht mehr.')) {
      return;
    }
    await withBusy(renewBtn, 'Erzeuge…', async () => {
      try {
        const { inviteCode } = await admin.renewInviteCode();
        showCode(inviteCode);
        toast('Neuer Einladungscode erzeugt.', 'success');
      } catch (err) {
        toast(errorMessage(err), 'error');
      }
    });
  });

  await load();
}
