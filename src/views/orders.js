// Aufträge: Liste (Startseite), neuer Auftrag, Detailseite mit Checkliste und Dateien.
// Alles funktioniert auch offline (src/sync.js) – Änderungen werden später hochgeladen.
import { currentUser } from '../api.js';
import {
  orders,
  orderTasks,
  orderFiles,
  STATUSES,
  statusInfo,
  isOpen,
  dateOnly,
  toServerDate,
  dueInfo,
  formatPrice,
  priceInput,
  parsePrice,
  teamMembers,
  refreshTeam,
  memberName,
  deviceId,
  deviceKind,
  fileLocation,
  formatSize,
  canDeleteOrder,
  canRemoveFile,
} from '../orders.js';
import {
  saveLocalFile,
  getLocalFile,
  deleteLocalFile,
  localFileIds,
  isImage,
  openBlob,
  canShare,
  MAX_FILE_BYTES,
} from '../localfiles.js';
import { onSyncStatus } from '../sync.js';
import { serverApiVersion, saveName, displayName } from '../session.js';
import { accountCardHtml, bindAccountCard } from './status-cards.js';
import { bindLegalLinks } from './legal.js';
import { navigate } from '../router.js';
import { esc, toast, errorMessage, withBusy, formatDateTime } from '../util.js';

// ============================================================================ gemeinsame Teile

/** Kann das Konto die Aufträge sehen? Sonst Hinweis-Karte zeigen und false zurückgeben. */
function ready(outlet) {
  const user = currentUser();
  const card = accountCardHtml(user);
  if (!card) return true;
  outlet.innerHTML = card;
  bindLegalLinks(outlet);
  bindAccountCard(outlet, user);
  return false;
}

/** Ist der Server noch zu alt für Aufträge, wird die Seite durch einen Hinweis ersetzt. */
function checkServer(outlet, isStopped) {
  serverApiVersion()
    .then((version) => {
      if (version >= 3 || isStopped()) return;
      outlet.innerHTML = `
        <section class="card notice-card">
          <h2>Aufträge kommen mit dem nächsten Server-Update</h2>
          <p>Die App ist schon so weit – der Server auf dem Raspberry Pi braucht noch das Update
             (<strong>„Auftrag 2“</strong> in <code>server/AUFTRAG.md</code>).</p>
          <div class="actions"><a class="btn" href="#/konto">Zum Konto</a></div>
        </section>`;
    })
    .catch(() => {
      /* offline – mit den Daten auf dem Gerät weitermachen */
    });
}

const statusPill = (status) => {
  const info = statusInfo(status);
  return `<span class="status-pill s-${esc(info.id)}">${esc(info.label)}</span>`;
};

function memberOptions(selected) {
  const me = currentUser()?.id;
  const members = teamMembers();
  // Zuständige Person, die (noch) nicht in der Liste ist (z. B. offline geladen), trotzdem anzeigen
  if (selected && !members.some((m) => m.id === selected)) {
    members.push({ id: selected, name: selected === me ? displayName(currentUser()) : memberName(selected) });
  }
  const options = members
    .map((m) => ({ id: m.id, name: m.id === me ? `Ich (${m.name})` : m.name }))
    .sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : a.name.localeCompare(b.name, 'de')));
  return [
    `<option value="">– niemand –</option>`,
    ...options.map(
      (m) => `<option value="${esc(m.id)}"${m.id === selected ? ' selected' : ''}>${esc(m.name)}</option>`,
    ),
  ].join('');
}

/** Gruppiert Einträge nach Auftrag: Map(orderId -> [eintraege]) */
function byOrder(records) {
  const map = new Map();
  for (const r of records) {
    if (!map.has(r.order)) map.set(r.order, []);
    map.get(r.order).push(r);
  }
  return map;
}

// ============================================================================ Liste (Startseite)

const FILTER_KEY = 'semihstudio.orders.filter';
const FILTERS = {
  offen: { label: 'Offen', test: (o) => isOpen(o), empty: 'Keine offenen Aufträge 🎉' },
  meine: {
    label: 'Meine',
    test: (o) => isOpen(o) && o.assignee === currentUser()?.id,
    empty: 'Dir ist gerade kein offener Auftrag zugewiesen.',
  },
  fertig: { label: 'Fertig', test: (o) => o.status === 'fertig', empty: 'Noch nichts fertig.' },
  alle: { label: 'Alle', test: () => true, empty: 'Noch keine Aufträge.' },
};

/** Offene zuerst (nach Fälligkeit), danach zuletzt geänderte. */
function compareOrders(a, b) {
  const ao = isOpen(a);
  const bo = isOpen(b);
  if (ao !== bo) return ao ? -1 : 1;
  if (ao) {
    const ad = dateOnly(a.due) || '9999';
    const bd = dateOnly(b.due) || '9999';
    if (ad !== bd) return ad < bd ? -1 : 1;
    return String(b.created).localeCompare(String(a.created));
  }
  return String(b.updated).localeCompare(String(a.updated));
}

function orderItemHtml(order, tasks, fileCount) {
  const meta = [];
  const due = dueInfo(order);
  if (due) meta.push(`<span class="due ${due.level}">⏰ ${esc(due.text)}</span>`);
  if (order.customer_name) meta.push(`<span title="Kunde">🏷️ ${esc(order.customer_name)}</span>`);
  if (order.assignee) meta.push(`<span title="Zuständig">👤 ${esc(memberName(order.assignee))}</span>`);
  if (tasks.length) {
    const done = tasks.filter((t) => t.done).length;
    meta.push(`<span title="Checkliste">☑️ ${done}/${tasks.length}</span>`);
  }
  if (fileCount) meta.push(`<span title="Dateien">📎 ${fileCount}</span>`);
  if (order.price_cents) {
    const note = order.paid ? ' · bezahlt' : order.status === 'fertig' ? ' · noch offen' : '';
    const cls = order.paid ? 'paid' : order.status === 'fertig' ? 'unpaid' : '';
    meta.push(`<span class="money ${cls}">💶 ${esc(formatPrice(order.price_cents))}${note}</span>`);
  }
  if (orders.isPending(order.id)) {
    meta.push('<span class="pending" title="Wird hochgeladen, sobald du online bist">⏳</span>');
  }
  return `
    <li>
      <a class="order-item" href="#/auftrag/${encodeURIComponent(order.id)}" data-status="${esc(order.status)}">
        <span class="order-top">
          <span class="order-title">${esc(order.title)}</span>
          ${statusPill(order.status)}
        </span>
        ${meta.length ? `<span class="order-meta">${meta.join('')}</span>` : ''}
      </a>
    </li>`;
}

export function renderOrders(outlet) {
  document.title = 'Aufträge – SemihStudio';
  if (!ready(outlet)) return undefined;
  const user = currentUser();

  let filter = localStorage.getItem(FILTER_KEY);
  if (!FILTERS[filter]) filter = 'offen';

  outlet.innerHTML = `
    <section class="page-head">
      <h2>Aufträge</h2>
      <a class="btn primary" href="#/auftrag/neu">+ Neuer Auftrag</a>
    </section>

    ${
      user.name
        ? ''
        : `<section class="card name-hint">
            <h2>Wie soll dich dein Team sehen?</h2>
            <p class="muted small">Ohne Namen sehen die anderen den Teil deiner E-Mail-Adresse vor dem @
              (<strong>${esc(String(user.email).split('@')[0])}</strong>).</p>
            <form class="inline-form">
              <input name="name" type="text" maxlength="50" placeholder="z. B. dein Vorname" autocomplete="given-name" required aria-label="Name" />
              <button type="submit" class="btn primary">Speichern</button>
            </form>
          </section>`
    }

    <section class="orders">
      <div class="filters" role="group" aria-label="Filter">
        ${Object.entries(FILTERS)
          .map(
            ([id, f]) =>
              `<button type="button" class="chip" data-filter="${id}" aria-pressed="${id === filter}">${f.label} <span class="count"></span></button>`,
          )
          .join('')}
      </div>
      <input class="order-search" type="search" placeholder="Suchen: Titel, Kunde, Beschreibung…" aria-label="Aufträge durchsuchen" />
      <ul class="order-list"></ul>
      <p class="empty" hidden></p>
    </section>
  `;

  const list = outlet.querySelector('.order-list');
  const empty = outlet.querySelector('.empty');
  const search = outlet.querySelector('.order-search');

  function draw() {
    const all = orders.list();
    const tasks = byOrder(orderTasks.list());
    const files = byOrder(orderFiles.list());

    for (const button of outlet.querySelectorAll('[data-filter]')) {
      const count = all.filter(FILTERS[button.dataset.filter].test).length;
      button.querySelector('.count').textContent = count ? String(count) : '';
      button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
    }

    const query = search.value.trim().toLowerCase();
    const items = all
      .filter(FILTERS[filter].test)
      .filter(
        (o) =>
          !query ||
          [o.title, o.customer_name, o.customer_contact, o.description].some((t) =>
            String(t || '').toLowerCase().includes(query),
          ),
      )
      .sort(compareOrders);

    list.innerHTML = items
      .map((o) => orderItemHtml(o, tasks.get(o.id) || [], (files.get(o.id) || []).length))
      .join('');

    empty.hidden = items.length > 0;
    if (!orders.hasData()) empty.textContent = 'Lade Aufträge…';
    else if (query) empty.textContent = 'Nichts gefunden.';
    else if (!all.length) empty.textContent = 'Noch keine Aufträge. Leg oben den ersten an!';
    else empty.textContent = FILTERS[filter].empty;
  }

  outlet.querySelectorAll('[data-filter]').forEach((button) =>
    button.addEventListener('click', () => {
      filter = button.dataset.filter;
      localStorage.setItem(FILTER_KEY, filter);
      draw();
    }),
  );
  search.addEventListener('input', draw);

  outlet.querySelector('.name-hint form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = event.currentTarget.elements.name.value.trim();
    const button = event.currentTarget.querySelector('button');
    await withBusy(button, 'Speichere…', async () => {
      try {
        await saveName(name);
        outlet.querySelector('.name-hint')?.remove();
        toast('Gespeichert – so sieht dich jetzt dein Team.', 'success');
        refreshTeam().then(draw, () => {});
      } catch (err) {
        toast(errorMessage(err), 'error');
      }
    });
  });

  let stopped = false;
  const stops = [orders.watch(draw), orderTasks.watch(draw), orderFiles.watch(draw), onSyncStatus(draw)];
  refreshTeam().then(draw, () => {});
  draw();
  checkServer(outlet, () => stopped);

  return () => {
    stopped = true;
    stops.forEach((stop) => stop());
  };
}

// ============================================================================ Neuer Auftrag

export function renderNewOrder(outlet) {
  document.title = 'Neuer Auftrag – SemihStudio';
  if (!ready(outlet)) return undefined;
  const me = currentUser().id;

  outlet.innerHTML = `
    <a class="back" href="#/">← Aufträge</a>
    <section class="card">
      <h2>Neuer Auftrag</h2>
      <form class="stack order-form" novalidate>
        <label>Titel
          <input name="title" type="text" required maxlength="200" placeholder="z. B. Logo für Bäckerei Yilmaz" />
        </label>
        <div class="grid-2">
          <label>Kunde <small class="muted">optional</small>
            <input name="customer_name" type="text" maxlength="200" autocomplete="off" />
          </label>
          <label>Kontakt <small class="muted">Telefon oder E-Mail</small>
            <input name="customer_contact" type="text" maxlength="500" autocomplete="off" />
          </label>
          <label>Fällig am
            <input name="due" type="date" />
          </label>
          <label>Zuständig
            <select name="assignee">${memberOptions(me)}</select>
          </label>
          <label>Preis <small class="muted">in Euro</small>
            <input name="price" type="text" inputmode="decimal" placeholder="z. B. 250 oder 250,50" autocomplete="off" />
          </label>
        </div>
        <label>Beschreibung
          <textarea name="description" class="plain" rows="4" maxlength="10000" placeholder="Was genau soll gemacht werden?"></textarea>
        </label>
        <p class="form-error" hidden></p>
        <div class="actions">
          <button type="submit" class="btn primary">Auftrag anlegen</button>
          <a class="btn" href="#/">Abbrechen</a>
        </div>
      </form>
    </section>
  `;

  const form = outlet.querySelector('form');
  const error = form.querySelector('.form-error');
  form.elements.title.focus();

  // Teamliste aktualisieren (Auswahl „Zuständig“)
  refreshTeam()
    .then(() => {
      const select = form.elements.assignee;
      select.innerHTML = memberOptions(select.value);
    })
    .catch(() => {});

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const f = form.elements;
    const title = f.title.value.trim();
    const price = parsePrice(f.price.value);
    error.hidden = true;
    if (!title) {
      error.textContent = 'Bitte gib dem Auftrag einen Titel.';
      error.hidden = false;
      f.title.focus();
      return;
    }
    if (price === null) {
      error.textContent = 'Bitte gib den Preis als Zahl ein, z. B. 250 oder 250,50.';
      error.hidden = false;
      f.price.focus();
      return;
    }
    const record = orders.create({
      title,
      status: 'neu',
      description: f.description.value.trim(),
      customer_name: f.customer_name.value.trim(),
      customer_contact: f.customer_contact.value.trim(),
      due: toServerDate(f.due.value),
      assignee: f.assignee.value,
      price_cents: price,
      paid: false,
      paid_at: '',
    });
    toast('Auftrag angelegt.', 'success');
    navigate(`/auftrag/${record.id}`);
  });

  return undefined;
}

// ============================================================================ Detailseite

/** Telefon-/E-Mail-Links aus dem Kontaktfeld */
function contactLinks(contact) {
  const links = [];
  const email = String(contact).match(/[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+/);
  if (email) links.push(`<a class="btn small" href="mailto:${esc(email[0])}">✉️ E-Mail</a>`);
  const phone = String(contact).match(/\+?\d[\d\s/()-]{5,}\d/);
  if (phone) links.push(`<a class="btn small" href="tel:${esc(phone[0].replace(/[^\d+]/g, ''))}">📞 Anrufen</a>`);
  return links.join('');
}

function showImage(blob, name) {
  const url = URL.createObjectURL(blob);
  const dialog = document.createElement('dialog');
  dialog.className = 'lightbox';
  dialog.innerHTML = `
    <img src="${url}" alt="${esc(name)}" />
    <div class="dialog-actions">
      <button type="button" class="btn" data-action="open">${canShare() ? 'Öffnen mit …' : 'Speichern'}</button>
      ${canShare() ? '<button type="button" class="btn" data-action="share">Teilen</button>' : ''}
      <button type="button" class="btn primary" data-action="close">Schließen</button>
    </div>`;
  dialog.addEventListener('close', () => {
    URL.revokeObjectURL(url);
    dialog.remove();
  });
  dialog.addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (event.target === dialog || action === 'close') dialog.close();
    else if (action === 'open' || action === 'share') {
      openBlob(blob, name, blob.type, { share: action === 'share' }).catch((err) => toast(err.message, 'error'));
    }
  });
  document.body.append(dialog);
  dialog.showModal();
}

export function renderOrderDetail(outlet, { id }) {
  document.title = 'Auftrag – SemihStudio';
  if (!ready(outlet)) return undefined;

  outlet.innerHTML = `
    <a class="back" href="#/">← Aufträge</a>
    <div class="order-page"><p class="muted">Lade Auftrag…</p></div>
  `;
  const page = outlet.querySelector('.order-page');
  let built = false;
  let loaded = false; // erst nach dem Laden vom Server (oder offline) heißt „nicht da“ wirklich „gibt es nicht“
  let localIds = new Set();
  const thumbs = new Map(); // Datei-ID -> Objekt-URL der Vorschau

  function build() {
    page.innerHTML = `
      <section class="card order-main">
        <label class="sr-only" for="order-title">Titel</label>
        <input id="order-title" class="title-input" name="title" type="text" maxlength="200" />
        <div class="status-picker" role="group" aria-label="Status">
          ${STATUSES.map(
            (s) =>
              `<button type="button" class="chip s-${s.id}" data-status="${s.id}"${s.hint ? ` title="${esc(s.hint)}"` : ''}>${esc(s.label)}</button>`,
          ).join('')}
        </div>
        <p class="pending-note small" hidden>⏳ Änderungen werden hochgeladen, sobald du online bist.</p>
        <div class="grid-2 stack">
          <label>Fällig am <input name="due" type="date" /></label>
          <label>Zuständig <select name="assignee"></select></label>
        </div>
        <label class="stack-label">Beschreibung
          <textarea name="description" class="plain" rows="4" maxlength="10000" placeholder="Was genau soll gemacht werden?"></textarea>
        </label>
        <p class="muted small">Änderungen werden automatisch gespeichert.</p>
      </section>

      <section class="card">
        <h3>Kunde</h3>
        <div class="grid-2 stack">
          <label>Name <input name="customer_name" type="text" maxlength="200" autocomplete="off" /></label>
          <label>Kontakt <small class="muted">Telefon oder E-Mail</small>
            <input name="customer_contact" type="text" maxlength="500" autocomplete="off" />
          </label>
        </div>
        <div class="actions contact-links"></div>
      </section>

      <section class="card">
        <h3>Preis</h3>
        <div class="grid-2 stack price-row">
          <label>Betrag in Euro <input name="price" type="text" inputmode="decimal" placeholder="z. B. 250,50" autocomplete="off" /></label>
          <label class="check paid-check"><input name="paid" type="checkbox" /> <span>Bezahlt <small class="muted paid-at"></small></span></label>
        </div>
      </section>

      <section class="card">
        <h3>Checkliste <small class="muted task-progress"></small></h3>
        <ul class="checklist"></ul>
        <form class="inline-form task-form">
          <input name="text" type="text" maxlength="500" placeholder="Neuer Punkt, z. B. Entwurf schicken" autocomplete="off" aria-label="Neuer Punkt" required />
          <button type="submit" class="btn">Hinzufügen</button>
        </form>
      </section>

      <section class="card">
        <h3>Dateien &amp; Fotos</h3>
        <ul class="file-list"></ul>
        <label class="btn file-btn">+ Datei oder Foto anhängen
          <input name="files" type="file" multiple hidden />
        </label>
        <p class="muted small">Dateien werden <strong>nicht hochgeladen</strong> – sie bleiben auf dem Gerät, auf dem du sie
          anhängst. Die anderen sehen nur, dass es sie gibt und wo sie liegen (z. B. „auf dem Handy von Cem“).</p>
      </section>

      <section class="card order-footer">
        <p class="muted small order-created"></p>
        <div class="actions">
          <button type="button" class="btn danger" data-action="delete-order" hidden>Auftrag löschen</button>
        </div>
      </section>
    `;
    bindEvents();
    built = true;
  }

  // Felder füllen – aber nicht das, in dem gerade jemand tippt
  function setValue(el, value) {
    if (document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = !!value;
    else if (el.value !== value) el.value = value;
  }

  function draw() {
    const order = orders.get(id);
    if (!order) {
      if (built || loaded) {
        page.innerHTML = `
          <section class="card">
            <h2>Diesen Auftrag gibt es nicht (mehr)</h2>
            <p class="muted">Vielleicht wurde er gelöscht.</p>
            <div class="actions"><a class="btn" href="#/">Zu den Aufträgen</a></div>
          </section>`;
        built = false;
      }
      return;
    }
    if (!built) build();
    document.title = `${order.title} – SemihStudio`;

    const el = (name) => page.querySelector(`[name="${name}"]`);
    setValue(el('title'), order.title);
    setValue(el('due'), dateOnly(order.due));
    const assignee = el('assignee');
    if (document.activeElement !== assignee) assignee.innerHTML = memberOptions(order.assignee || '');
    setValue(el('description'), order.description || '');
    setValue(el('customer_name'), order.customer_name || '');
    setValue(el('customer_contact'), order.customer_contact || '');
    setValue(el('price'), priceInput(order.price_cents));
    setValue(el('paid'), order.paid);
    page.querySelector('.paid-at').textContent = order.paid && order.paid_at ? `am ${formatDateTime(order.paid_at).split(',')[0]}` : '';
    page.querySelector('.contact-links').innerHTML = contactLinks(order.customer_contact || '');

    for (const button of page.querySelectorAll('[data-status]')) {
      button.setAttribute('aria-pressed', String(button.dataset.status === order.status));
    }
    page.querySelector('.pending-note').hidden = !(
      orders.isPending(id) ||
      orderTasks.list().some((t) => t.order === id && orderTasks.isPending(t.id)) ||
      orderFiles.list().some((f) => f.order === id && orderFiles.isPending(f.id))
    );

    const creator = order.created_by ? memberName(order.created_by, { self: 'dir' }) : 'einem gelöschten Konto';
    page.querySelector('.order-created').textContent =
      `Angelegt von ${creator} am ${formatDateTime(order.created)} · zuletzt geändert ${formatDateTime(order.updated)}`;
    page.querySelector('[data-action="delete-order"]').hidden = !canDeleteOrder(order);

    drawTasks();
    drawFiles();
  }

  function drawTasks() {
    const list = page.querySelector('.checklist');
    if (list.contains(document.activeElement) && document.activeElement.type === 'text') return;
    const tasks = orderTasks
      .list()
      .filter((t) => t.order === id)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || String(a.created).localeCompare(String(b.created)));
    const done = tasks.filter((t) => t.done).length;
    page.querySelector('.task-progress').textContent = tasks.length ? `${done}/${tasks.length} erledigt` : '';
    list.innerHTML = tasks
      .map(
        (t) => `
        <li class="${t.done ? 'done' : ''}" data-id="${esc(t.id)}">
          <input type="checkbox" class="task-done" ${t.done ? 'checked' : ''} aria-label="Erledigt" />
          <input type="text" class="task-text" value="${esc(t.text)}" maxlength="500" aria-label="Punkt" />
          ${orderTasks.isPending(t.id) ? '<span class="pending" title="Wird hochgeladen">⏳</span>' : ''}
          <button type="button" class="delete" data-action="delete-task" aria-label="Punkt löschen" title="Löschen">✕</button>
        </li>`,
      )
      .join('');
  }

  function drawFiles() {
    const files = orderFiles.list().filter((f) => f.order === id);
    page.querySelector('.file-list').innerHTML = files
      .map((f) => {
        const here = f.device === deviceId();
        const available = here && localIds.has(f.id);
        const thumb = thumbs.get(f.id);
        const icon = thumb
          ? `<img src="${thumb}" alt="" />`
          : `<span aria-hidden="true">${isImage(f.mime) ? '🖼️' : '📄'}</span>`;
        const where = here && !available ? 'fehlt auf diesem Gerät (Speicher gelöscht?)' : `liegt ${fileLocation(f)}`;
        return `
          <li data-id="${esc(f.id)}">
            <span class="file-thumb">${icon}</span>
            <span class="file-info">
              <span class="file-name">${esc(f.name)}</span>
              <span class="muted small">${esc(formatSize(f.size))} · ${esc(where)}${orderFiles.isPending(f.id) ? ' · ⏳' : ''}</span>
            </span>
            ${available ? '<button type="button" class="btn small" data-action="open-file">Öffnen</button>' : ''}
            ${canRemoveFile(f) ? '<button type="button" class="delete" data-action="remove-file" aria-label="Datei entfernen" title="Entfernen">✕</button>' : ''}
          </li>`;
      })
      .join('');
  }

  // Vorschaubilder für Fotos auf diesem Gerät
  async function loadLocal() {
    localIds = await localFileIds();
    const mine = orderFiles.list().filter((f) => f.order === id && localIds.has(f.id) && isImage(f.mime));
    for (const f of mine) {
      if (thumbs.has(f.id)) continue;
      const stored = await getLocalFile(f.id).catch(() => null);
      if (stored?.blob) thumbs.set(f.id, URL.createObjectURL(stored.blob));
    }
    if (built) drawFiles();
  }

  function update(changes) {
    orders.update(id, changes);
  }

  function bindEvents() {
    const el = (name) => page.querySelector(`[name="${name}"]`);

    el('title').addEventListener('change', (event) => {
      const title = event.target.value.trim();
      if (!title) {
        toast('Der Titel darf nicht leer sein.', 'error');
        event.target.value = orders.get(id)?.title ?? '';
        return;
      }
      update({ title });
    });
    el('due').addEventListener('change', (event) => update({ due: toServerDate(event.target.value) }));
    el('assignee').addEventListener('change', (event) => update({ assignee: event.target.value }));
    for (const name of ['description', 'customer_name', 'customer_contact']) {
      el(name).addEventListener('change', (event) => update({ [name]: event.target.value.trim() }));
    }
    el('price').addEventListener('change', (event) => {
      const cents = parsePrice(event.target.value);
      if (cents === null) {
        toast('Bitte gib den Preis als Zahl ein, z. B. 250 oder 250,50.', 'error');
        event.target.value = priceInput(orders.get(id)?.price_cents);
        return;
      }
      event.target.value = priceInput(cents);
      update({ price_cents: cents });
    });
    el('paid').addEventListener('change', (event) => {
      const paid = event.target.checked;
      update({ paid, paid_at: paid ? new Date().toISOString().replace('T', ' ') : '' });
    });

    page.querySelector('.status-picker').addEventListener('click', (event) => {
      const status = event.target.closest('[data-status]')?.dataset.status;
      if (status && status !== orders.get(id)?.status) update({ status });
    });

    // Checkliste
    page.querySelector('.task-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const input = event.currentTarget.elements.text;
      const text = input.value.trim();
      if (!text) return;
      orderTasks.create({ order: id, text, done: false, position: Date.now() });
      input.value = '';
      input.focus();
    });
    const checklist = page.querySelector('.checklist');
    checklist.addEventListener('change', (event) => {
      const taskId = event.target.closest('li')?.dataset.id;
      if (!taskId) return;
      if (event.target.classList.contains('task-done')) {
        orderTasks.update(taskId, { done: event.target.checked });
      } else if (event.target.classList.contains('task-text')) {
        const text = event.target.value.trim();
        if (text) orderTasks.update(taskId, { text });
        else orderTasks.remove(taskId);
      }
    });
    checklist.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.target.classList.contains('task-text')) event.target.blur();
    });
    checklist.addEventListener('focusout', () => setTimeout(drawTasks, 0));
    checklist.addEventListener('click', (event) => {
      if (event.target.closest('[data-action="delete-task"]')) {
        orderTasks.remove(event.target.closest('li').dataset.id);
      }
    });

    // Dateien
    el('files').addEventListener('change', async (event) => {
      const input = event.target;
      const uid = currentUser()?.id;
      for (const file of [...input.files]) {
        if (file.size > MAX_FILE_BYTES) {
          toast(`„${file.name}“ ist zu groß (höchstens 50 MB).`, 'error');
          continue;
        }
        const record = orderFiles.create({
          order: id,
          name: file.name.slice(-255) || 'Datei',
          size: file.size,
          mime: (file.type || '').slice(0, 150),
          device: deviceId(),
          device_kind: deviceKind(),
        });
        try {
          await saveLocalFile(record.id, file, uid);
        } catch (err) {
          orderFiles.remove(record.id);
          toast(`„${file.name}“ konnte nicht gespeichert werden: ${err.message}`, 'error');
        }
      }
      input.value = '';
      await loadLocal();
    });

    page.querySelector('.file-list').addEventListener('click', async (event) => {
      const action = event.target.closest('[data-action]')?.dataset.action;
      const fileId = event.target.closest('li')?.dataset.id;
      if (!action || !fileId) return;
      const entry = orderFiles.get(fileId);
      if (action === 'open-file') {
        try {
          const stored = await getLocalFile(fileId);
          if (!stored) throw new Error('Die Datei ist auf diesem Gerät nicht mehr vorhanden.');
          if (isImage(stored.type)) showImage(stored.blob, stored.name);
          else await openBlob(stored.blob, stored.name, stored.type);
        } catch (err) {
          toast(err.message || 'Die Datei konnte nicht geöffnet werden.', 'error');
        }
      } else if (action === 'remove-file' && entry) {
        const here = entry.device === deviceId();
        const question = here
          ? `„${entry.name}“ entfernen? Die Datei wird auch von diesem Gerät gelöscht.`
          : `„${entry.name}“ aus dem Auftrag entfernen? (Die Datei selbst bleibt auf dem anderen Gerät.)`;
        if (!window.confirm(question)) return;
        orderFiles.remove(fileId);
        if (here) await deleteLocalFile(fileId).catch(() => {});
        if (thumbs.has(fileId)) URL.revokeObjectURL(thumbs.get(fileId));
        thumbs.delete(fileId);
      }
    });

    page.querySelector('[data-action="delete-order"]').addEventListener('click', async () => {
      const order = orders.get(id);
      if (!order) return;
      if (!window.confirm(`Auftrag „${order.title}“ wirklich löschen? Checkliste und Datei-Einträge werden mitgelöscht.`)) return;
      for (const task of orderTasks.list().filter((t) => t.order === id)) orderTasks.remove(task.id);
      for (const file of orderFiles.list().filter((f) => f.order === id)) {
        orderFiles.remove(file.id);
        if (file.device === deviceId()) await deleteLocalFile(file.id).catch(() => {});
      }
      orders.remove(id);
      toast('Auftrag gelöscht.', 'success');
      navigate('/');
    });
  }

  let stopped = false;
  const stops = [
    orders.watch(draw),
    orderTasks.watch(draw),
    orderFiles.watch(() => {
      draw();
      loadLocal();
    }),
    onSyncStatus(draw),
  ];
  orders
    .refresh()
    .catch(() => {})
    .finally(() => {
      loaded = true;
      if (!stopped) draw();
    });
  refreshTeam().then(() => !stopped && draw(), () => {});
  draw();
  loadLocal();
  checkServer(outlet, () => stopped);

  return () => {
    stopped = true;
    stops.forEach((stop) => stop());
    for (const url of thumbs.values()) URL.revokeObjectURL(url);
  };
}
