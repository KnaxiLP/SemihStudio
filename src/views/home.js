// Startseite: Begrüßung, Konto-Status und Notizen (lokal oder online synchron).
import { pb, currentUser, isCloudMode, refreshAuth } from '../api.js';
import { HAS_SERVER } from '../config.js';
import { LEGAL_VERSION } from '../legal/operator.js';
import { bindLegalLinks } from './legal.js';
import { cloudNotes, loadLocalNotes, saveLocalNotes, moveLocalNotesToCloud } from '../notes.js';
import { esc, toast, errorMessage, withBusy } from '../util.js';
import { refresh } from '../router.js';

export async function renderHome(outlet) {
  document.title = 'SemihStudio';
  const user = currentUser();
  const cloud = isCloudMode();

  outlet.innerHTML = `
    <section class="card hero">
      <h2>Willkommen 👋</h2>
      <p>
        Eine Codebasis – drei Plattformen: <strong>Website</strong>,
        <strong>Android (APK)</strong> und <strong>Windows (EXE)</strong>.
      </p>
    </section>

    ${accountCardHtml(user)}

    <section class="card">
      <h2>Notizen</h2>
      <p class="muted small mode">${cloud ? '☁️ Online in deinem Konto – auf allen Geräten synchron' : '📱 Nur auf diesem Gerät gespeichert'}</p>
      <form class="note-form">
        <input name="note" type="text" placeholder="Neue Notiz…" autocomplete="off" maxlength="500" required aria-label="Neue Notiz" />
        <button type="submit" class="btn primary">Hinzufügen</button>
      </form>
      <ul class="notes"></ul>
      <p class="empty" hidden>Noch keine Notizen.</p>
      <p class="loading muted" hidden>Lade Notizen…</p>
    </section>
  `;

  bindLegalLinks(outlet);
  bindAccountCard(outlet, user);

  const form = outlet.querySelector('.note-form');
  const list = outlet.querySelector('.notes');
  const empty = outlet.querySelector('.empty');
  const loading = outlet.querySelector('.loading');

  // Liste zeichnen. Einträge: { id?, text }
  function draw(items, onDelete) {
    list.replaceChildren(
      ...items.map((item) => {
        const li = document.createElement('li');
        const span = document.createElement('span');
        span.textContent = item.text;
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'delete';
        del.setAttribute('aria-label', 'Notiz löschen');
        del.textContent = '✕';
        del.addEventListener('click', () => onDelete(item, del));
        li.append(span, del);
        return li;
      }),
    );
    empty.hidden = items.length > 0;
  }

  // ------------------------------------------------ Lokal (ohne Konto / unbestätigt)
  if (!cloud) {
    let local = loadLocalNotes();
    const drawLocal = () =>
      draw(
        local.map((text, index) => ({ id: index, text })),
        (item) => {
          local.splice(item.id, 1);
          saveLocalNotes(local);
          drawLocal();
        },
      );

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = form.elements.note.value.trim();
      if (!text) return;
      local.unshift(text);
      saveLocalNotes(local);
      form.elements.note.value = '';
      drawLocal();
    });

    drawLocal();
    return;
  }

  // ------------------------------------------------ Online (Konto mit bestätigter E-Mail)
  let notes = [];
  let alive = true;

  async function reload() {
    try {
      notes = await cloudNotes.list();
      if (alive) draw(notes, removeCloud);
    } catch (err) {
      toast(errorMessage(err, 'Notizen konnten nicht geladen werden.'), 'error');
    }
  }

  async function removeCloud(item, button) {
    button.disabled = true;
    try {
      await cloudNotes.remove(item.id);
      notes = notes.filter((n) => n.id !== item.id);
      draw(notes, removeCloud);
    } catch (err) {
      button.disabled = false;
      toast(errorMessage(err, 'Notiz konnte nicht gelöscht werden.'), 'error');
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = form.elements.note;
    const text = input.value.trim();
    if (!text) return;
    await withBusy(form.querySelector('button'), 'Speichere…', async () => {
      try {
        const created = await cloudNotes.add(text);
        if (!notes.some((n) => n.id === created.id)) notes.unshift(created);
        input.value = '';
        draw(notes, removeCloud);
      } catch (err) {
        toast(errorMessage(err, 'Notiz konnte nicht gespeichert werden.'), 'error');
      }
    });
  });

  loading.hidden = false;

  // Lokale Notizen vom Gerät ins Konto übernehmen
  if (loadLocalNotes().length > 0) {
    try {
      const moved = await moveLocalNotesToCloud();
      if (moved) toast(`${moved} lokale Notiz${moved === 1 ? '' : 'en'} in dein Konto übernommen.`, 'success');
    } catch (err) {
      toast(errorMessage(err, 'Lokale Notizen konnten nicht übernommen werden.'), 'error');
    }
  }

  await reload();
  loading.hidden = true;

  // Live-Aktualisierung: Änderungen von anderen Geräten sofort anzeigen
  let unsubscribe = null;
  try {
    unsubscribe = await cloudNotes.subscribe(() => reload());
  } catch {
    /* Live-Aktualisierung nicht verfügbar – Liste funktioniert trotzdem */
  }

  return () => {
    alive = false;
    if (unsubscribe) unsubscribe().catch(() => {});
  };
}

// ---------------------------------------------------------------------------- Konto-Karte

function accountCardHtml(user) {
  if (!HAS_SERVER) return '';

  if (!user) {
    return `
      <section class="card account-card">
        <h2>Online speichern</h2>
        <p class="muted">Mit einem kostenlosen Konto hast du deine Notizen auf allen Geräten – Web, Android und Windows.</p>
        <div class="actions">
          <a class="btn primary" href="#/registrieren">Konto erstellen</a>
          <a class="btn" href="#/login">Anmelden</a>
        </div>
      </section>`;
  }

  if (!user.verified) {
    return `
      <section class="card account-card notice-card">
        <h2>Bitte bestätige deine E-Mail-Adresse</h2>
        <p>Wir haben dir eine E-Mail an <strong>${esc(user.email)}</strong> geschickt. Klicke auf den Link darin,
           um dein Konto freizuschalten. Bis dahin bleiben deine Notizen nur auf diesem Gerät.</p>
        <div class="actions">
          <button type="button" class="btn primary" data-action="check">Ich habe bestätigt</button>
          <button type="button" class="btn" data-action="resend">E-Mail erneut senden</button>
        </div>
        <p class="muted small">Keine E-Mail bekommen? Schau auch im Spam-Ordner nach.</p>
      </section>`;
  }

  if (user.terms_version !== LEGAL_VERSION) {
    return `
      <section class="card account-card notice-card">
        <h2>Neue Nutzungsbedingungen</h2>
        <p>Wir haben unsere <a href="#/nutzungsbedingungen" data-legal="nutzungsbedingungen">Nutzungsbedingungen</a>
           und die <a href="#/datenschutz" data-legal="datenschutz">Datenschutzerklärung</a> aktualisiert.
           Bitte lies sie dir durch und stimme zu, um dein Konto weiter zu nutzen.</p>
        <div class="actions">
          <button type="button" class="btn primary" data-action="accept-terms">Zustimmen</button>
          <a class="btn" href="#/konto">Zum Konto</a>
        </div>
      </section>`;
  }

  return '';
}

function bindAccountCard(outlet, user) {
  const card = outlet.querySelector('.account-card');
  if (!card || !user) return;

  card.querySelector('[data-action="check"]')?.addEventListener('click', async (event) => {
    await withBusy(event.currentTarget, 'Prüfe…', async () => {
      const fresh = await refreshAuth();
      if (fresh?.verified) {
        toast('E-Mail bestätigt – deine Notizen werden jetzt online gespeichert.', 'success');
        refresh();
      } else {
        toast('Noch nicht bestätigt. Klicke auf den Link in der E-Mail.', 'info');
      }
    });
  });

  card.querySelector('[data-action="resend"]')?.addEventListener('click', async (event) => {
    await withBusy(event.currentTarget, 'Sende…', async () => {
      try {
        await pb.collection('users').requestVerification(user.email);
        toast('E-Mail wurde erneut gesendet.', 'success');
      } catch (err) {
        toast(errorMessage(err), 'error');
      }
    });
  });

  card.querySelector('[data-action="accept-terms"]')?.addEventListener('click', async (event) => {
    await withBusy(event.currentTarget, 'Speichere…', async () => {
      try {
        await pb.collection('users').update(user.id, { terms_version: LEGAL_VERSION });
        toast('Danke! Deine Zustimmung wurde gespeichert.', 'success');
        refresh();
      } catch (err) {
        toast(errorMessage(err), 'error');
      }
    });
  });
}
