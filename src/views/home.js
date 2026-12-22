// Startseite: Begrüßung, Konto-Status und Notizen (lokal oder online synchron).
import { pb, currentUser, isCloudMode, refreshAuth } from '../api.js';
import { HAS_SERVER } from '../config.js';
import { LEGAL_VERSION } from '../legal/operator.js';
import { bindLegalLinks } from './legal.js';
import { cloudNotes, loadLocalNotes, saveLocalNotes, moveLocalNotesToCloud } from '../notes.js';
import { onSyncStatus } from '../sync.js';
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

  // Liste zeichnen. Einträge: { id, text, pending? }
  // Während eine Notiz bearbeitet wird, wird nicht neu gezeichnet (sonst wäre die Eingabe weg) –
  // das wird direkt danach nachgeholt.
  let deferred = null;
  function draw(items, handlers) {
    if (list.querySelector('li.editing')) {
      deferred = [items, handlers];
      return;
    }
    const { onDelete, onEdit } = handlers;
    list.replaceChildren(
      ...items.map((item) => {
        const li = document.createElement('li');
        const span = document.createElement('span');
        span.textContent = item.text;
        li.append(span);
        if (item.pending) {
          const mark = document.createElement('small');
          mark.className = 'pending';
          mark.title = 'Wird hochgeladen, sobald du online bist';
          mark.textContent = '⏳';
          li.append(mark);
        }
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'icon-btn';
        edit.setAttribute('aria-label', 'Notiz bearbeiten');
        edit.textContent = '✎';
        edit.addEventListener('click', () => startEdit(li, span, item, onEdit));
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'delete';
        del.setAttribute('aria-label', 'Notiz löschen');
        del.textContent = '✕';
        del.addEventListener('click', () => onDelete(item));
        li.append(edit, del);
        return li;
      }),
    );
    empty.hidden = items.length > 0;
  }

  // Notiz direkt in der Liste bearbeiten (Enter = speichern, Esc = abbrechen)
  function startEdit(li, span, item, onEdit) {
    const input = document.createElement('input');
    input.type = 'text';
    input.value = item.text;
    input.maxLength = 500;
    input.setAttribute('aria-label', 'Notiz bearbeiten');
    span.replaceWith(input);
    li.classList.add('editing');
    input.focus();
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const text = input.value.trim();
      if (save && text && text !== item.text) onEdit(item, text);
      else input.replaceWith(span);
      li.classList.remove('editing');
      if (deferred) {
        const [items, handlers] = deferred;
        deferred = null;
        draw(items, handlers);
      }
    };
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') finish(true);
      if (event.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  }

  // ------------------------------------------------ Lokal (ohne Konto / unbestätigt)
  if (!cloud) {
    let local = loadLocalNotes();
    const drawLocal = () =>
      draw(
        local.map((text, index) => ({ id: index, text })),
        {
          onDelete: (item) => {
            local.splice(item.id, 1);
            saveLocalNotes(local);
            drawLocal();
          },
          onEdit: (item, text) => {
            local[item.id] = text;
            saveLocalNotes(local);
            drawLocal();
          },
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
  // Die Liste kommt sofort aus dem Gerätespeicher und funktioniert auch offline (siehe sync.js).
  const drawCloud = () =>
    draw(
      cloudNotes.list().map((n) => ({ ...n, pending: cloudNotes.isPending(n.id) })),
      {
        onDelete: (item) => cloudNotes.remove(item.id),
        onEdit: (item, text) => cloudNotes.update(item.id, { text }),
      },
    );

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const input = form.elements.note;
    const text = input.value.trim();
    if (!text) return;
    cloudNotes.create({ text });
    input.value = '';
  });

  // Lokale Notizen vom Gerät ins Konto übernehmen
  const moved = loadLocalNotes().length ? moveLocalNotesToCloud() : 0;
  if (moved) toast(`${moved} lokale Notiz${moved === 1 ? '' : 'en'} in dein Konto übernommen.`, 'success');

  drawCloud();
  const stopWatching = cloudNotes.watch(drawCloud);
  // Erstes Laden: Hinweis nur zeigen, solange noch gar nichts auf dem Gerät liegt
  if (!cloudNotes.list().length) {
    loading.hidden = false;
    empty.hidden = true;
    cloudNotes
      .refresh()
      .catch((err) => toast(errorMessage(err, 'Notizen konnten nicht geladen werden.'), 'error'))
      .finally(() => {
        loading.hidden = true;
        drawCloud();
      });
  }
  // ⏳-Markierungen aktualisieren, sobald Änderungen hochgeladen sind
  const stopStatus = onSyncStatus(drawCloud);

  return () => {
    stopWatching();
    stopStatus();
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
