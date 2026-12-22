// Admin-Panel: Übersicht über alle Aufträge, Team verwalten, Leute einladen.
// Sichtbar nur für Admins (bestätigtes Konto mit derselben E-Mail wie ein Admin-Konto des Servers).
// Der Server prüft das bei jeder Anfrage selbst – diese Seite ist nur die Oberfläche dafür.
import { currentUser, refreshAuth } from '../api.js';
import { WEB_URL } from '../config.js';
import { navigate } from '../router.js';
import { admin, displayName, serverApiVersion } from '../session.js';
import {
  orders,
  orderTasks,
  statusInfo,
  isOpen,
  isOverdue,
  dateOnly,
  daysUntil,
  formatDay,
  formatPrice,
  refreshTeam,
  memberName,
  teamMembers,
} from '../orders.js';
import { openBlob } from '../localfiles.js';
import { esc, formatDateTime, toast, errorMessage, withBusy } from '../util.js';
import { avatarHtml } from './avatar.js';

const TABS = [
  { id: 'uebersicht', label: 'Übersicht' },
  { id: 'team', label: 'Team' },
  { id: 'einladen', label: 'Einladen' },
];

const inviteLink = (code) => `${WEB_URL}/#/registrieren?code=${encodeURIComponent(code)}`;

export async function renderAdmin(outlet, params = {}) {
  document.title = 'Admin – SemihStudio';
  if (!currentUser()) return navigate('/login');
  let me = currentUser();
  if (!me.is_admin) {
    me = (await refreshAuth()) || me;
    if (!me?.is_admin) return navigate('/konto');
  }

  const tab = TABS.some((t) => t.id === params.tab) ? params.tab : 'uebersicht';
  outlet.innerHTML = `
    <section class="page-head"><h2>Admin</h2></section>
    <nav class="tabs" aria-label="Admin-Bereiche">
      ${TABS.map(
        (t) =>
          `<a href="#/admin${t.id === 'uebersicht' ? '' : `?tab=${t.id}`}"${t.id === tab ? ' aria-current="page"' : ''}>${t.label}</a>`,
      ).join('')}
    </nav>
    <div class="tab-body"></div>
  `;
  const body = outlet.querySelector('.tab-body');
  if (tab === 'team') return renderTeam(body, me);
  if (tab === 'einladen') return renderInvite(body);
  return renderOverview(body);
}

// ============================================================================ Übersicht

const sum = (list) => list.reduce((total, o) => total + (Number(o.price_cents) || 0), 0);
/** Liegt der Zeitpunkt höchstens `days` Tage zurück? */
const within = (value, days) => {
  const day = dateOnly(value);
  return !!day && daysUntil(day) >= -days;
};

function orderLinks(list, extra) {
  if (!list.length) return '<p class="muted small">Keine.</p>';
  return `<ul class="mini-list">${list
    .map(
      (o) =>
        `<li><a href="#/auftrag/${encodeURIComponent(o.id)}">${esc(o.title)}</a> <span class="muted small">${esc(extra(o))}</span></li>`,
    )
    .join('')}</ul>`;
}

function renderOverview(body) {
  body.innerHTML = `
    <section class="tiles"></section>
    <section class="card">
      <h3>Geld</h3>
      <dl class="facts money-facts"></dl>
    </section>
    <section class="card">
      <h3>Wer hat was?</h3>
      <div class="table-wrap"><table class="people">
        <thead><tr><th>Person</th><th>Offen</th><th>Überfällig</th><th>Fertig <small>(30 Tage)</small></th></tr></thead>
        <tbody></tbody>
      </table></div>
    </section>
    <section class="card">
      <h3>Überfällig</h3>
      <div class="overdue-list"></div>
      <h3>Fertig, aber noch nicht bezahlt</h3>
      <div class="unpaid-list"></div>
    </section>
    <section class="card">
      <h3>Export</h3>
      <p class="muted small">Alle Aufträge als Tabelle – lässt sich mit Excel, LibreOffice oder Google Tabellen öffnen
        (z. B. für die Buchhaltung).</p>
      <div class="actions"><button type="button" class="btn" data-action="csv">📥 Aufträge als CSV</button></div>
    </section>
  `;

  function draw() {
    const all = orders.list();
    const open = all.filter(isOpen);
    const overdue = open.filter(isOverdue);
    const thisWeek = open.filter((o) => {
      const day = dateOnly(o.due);
      return day && daysUntil(day) >= 0 && daysUntil(day) < 7;
    });
    const doneRecently = all.filter((o) => o.status === 'fertig' && within(o.updated, 30));
    const unpaid = all.filter((o) => o.status === 'fertig' && !o.paid && o.price_cents > 0);
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const paidIn = (prefix) => all.filter((o) => o.paid && String(o.paid_at || '').startsWith(prefix));

    const tile = (label, value, cls = '') =>
      `<div class="tile ${cls}"><span class="tile-value">${esc(value)}</span><span class="tile-label">${esc(label)}</span></div>`;
    body.querySelector('.tiles').innerHTML = [
      tile('Offen', open.length),
      tile('Überfällig', overdue.length, overdue.length ? 'bad' : ''),
      tile('Diese Woche fällig', thisWeek.length, thisWeek.length ? 'warn' : ''),
      tile('Fertig (30 Tage)', doneRecently.length, 'good'),
    ].join('');

    body.querySelector('.money-facts').innerHTML = `
      <dt>Noch nicht bezahlt</dt><dd><strong>${esc(formatPrice(sum(unpaid)))}</strong> <span class="muted small">(${unpaid.length} fertige Aufträge)</span></dd>
      <dt>Eingenommen diesen Monat</dt><dd>${esc(formatPrice(sum(paidIn(month))))}</dd>
      <dt>Eingenommen ${now.getFullYear()}</dt><dd>${esc(formatPrice(sum(paidIn(String(now.getFullYear())))))}</dd>
      <dt>Wert der offenen Aufträge</dt><dd>${esc(formatPrice(sum(open)))}</dd>`;

    // Pro Person (alle Team-Mitglieder + „niemand“)
    const ids = new Set([...teamMembers().map((m) => m.id), ...all.map((o) => o.assignee || '')]);
    const rows = [...ids].map((id) => {
      const mine = all.filter((o) => (o.assignee || '') === id);
      return {
        name: id ? memberName(id, { self: '' }) : 'Nicht zugewiesen',
        open: mine.filter(isOpen).length,
        overdue: mine.filter(isOverdue).length,
        done: mine.filter((o) => o.status === 'fertig' && within(o.updated, 30)).length,
        none: !id,
      };
    });
    rows.sort((a, b) => (a.none ? 1 : b.none ? -1 : b.open - a.open || a.name.localeCompare(b.name, 'de')));
    body.querySelector('.people tbody').innerHTML = rows
      .filter((r) => !r.none || r.open || r.done)
      .map(
        (r) =>
          `<tr><td>${esc(r.name)}</td><td>${r.open}</td><td class="${r.overdue ? 'bad' : ''}">${r.overdue}</td><td>${r.done}</td></tr>`,
      )
      .join('');

    body.querySelector('.overdue-list').innerHTML = orderLinks(
      overdue.sort((a, b) => dateOnly(a.due).localeCompare(dateOnly(b.due))),
      (o) => `fällig ${formatDay(dateOnly(o.due))}${o.assignee ? ` · ${memberName(o.assignee)}` : ''}`,
    );
    body.querySelector('.unpaid-list').innerHTML = orderLinks(unpaid, (o) =>
      [formatPrice(o.price_cents), o.customer_name].filter(Boolean).join(' · '),
    );
  }

  body.querySelector('[data-action="csv"]').addEventListener('click', async () => {
    try {
      const day = new Date().toISOString().slice(0, 10);
      await openBlob(ordersCsv(), `SemihStudio-Auftraege-${day}.csv`, 'text/csv');
    } catch (err) {
      toast(err.message || 'Export fehlgeschlagen.', 'error');
    }
  });

  let stopped = false;
  const stops = [orders.watch(draw), orderTasks.watch(() => {})];
  refreshTeam().then(() => !stopped && draw(), () => {});
  draw();
  serverApiVersion()
    .then((version) => {
      if (version < 3 && !stopped) {
        body.innerHTML = `<section class="card notice-card"><h3>Aufträge kommen mit dem nächsten Server-Update</h3>
          <p>Team und Einladen funktionieren schon (Reiter oben).</p></section>`;
      }
    })
    .catch(() => {});
  return () => {
    stopped = true;
    stops.forEach((stop) => stop());
  };
}

/** Alle Aufträge als CSV für Excel (Semikolon, Komma als Dezimalzeichen, UTF-8 mit BOM). */
function ordersCsv() {
  // Felder, die mit = + - @ beginnen, würde Excel als Formel ausführen -> mit ' entschärfen
  const cell = (value) => {
    let text = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[;"\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const tasks = orderTasks.list();
  const header = [
    'Titel',
    'Status',
    'Fällig',
    'Kunde',
    'Kontakt',
    'Preis (EUR)',
    'Bezahlt',
    'Bezahlt am',
    'Zuständig',
    'Angelegt von',
    'Angelegt am',
    'Checkliste',
    'Beschreibung',
  ];
  const rows = orders
    .list()
    .sort((a, b) => String(a.created).localeCompare(String(b.created)))
    .map((o) => {
      const mine = tasks.filter((t) => t.order === o.id);
      return [
        o.title,
        statusInfo(o.status).label,
        formatDay(dateOnly(o.due)),
        o.customer_name,
        o.customer_contact,
        o.price_cents ? (o.price_cents / 100).toFixed(2).replace('.', ',') : '',
        o.paid ? 'ja' : 'nein',
        formatDay(dateOnly(o.paid_at)),
        memberName(o.assignee, { self: '' }),
        o.created_by ? memberName(o.created_by, { self: '' }) : '(gelöschtes Konto)',
        formatDay(dateOnly(o.created)),
        mine.length ? `${mine.filter((t) => t.done).length}/${mine.length}` : '',
        o.description,
      ];
    });
  const csv = [header, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
  return new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
}

// ============================================================================ Team

async function renderTeam(body, me) {
  body.innerHTML = `
    <section class="card">
      <h3>Konten <span class="muted user-count"></span></h3>
      <p class="muted small">Alle bestätigten Konten gehören zum Team und sehen alle Aufträge. Kennst du jemanden
         nicht? Dann ist der Einladungscode wohl in falsche Hände geraten: Konto löschen und unter „Einladen“
         einen neuen Code erzeugen.</p>
      <ul class="user-list"><li class="muted">Lade…</li></ul>
    </section>
  `;
  const list = body.querySelector('.user-list');
  const count = body.querySelector('.user-count');

  const openCount = (id) => orders.list().filter((o) => isOpen(o) && o.assignee === id).length;

  function showUsers(users) {
    count.textContent = `(${users.length})`;
    list.replaceChildren(
      ...users.map((u) => {
        const li = document.createElement('li');
        const deletable = !u.admin && u.id !== me.id;
        const open = openCount(u.id);
        li.innerHTML = `
          ${avatarHtml(u, 'small')}
          <div class="user-info">
            <strong>${esc(displayName(u))}</strong>
            <span class="muted small">${esc(u.email)}</span>
            <span class="muted small">seit ${esc(formatDateTime(u.created))}${open ? ` · ${open} offene Aufträge` : ''}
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
      showUsers((await admin.overview()).users);
    } catch (err) {
      list.innerHTML = `<li class="muted">${esc(errorMessage(err, 'Die Konten konnten nicht geladen werden.'))}</li>`;
      if (err.status === 403) navigate('/konto');
    }
  }

  async function deleteUser(u, button) {
    const question =
      `Konto ${u.email} endgültig löschen?\n\n` +
      'Die Aufträge, die diese Person angelegt hat, bleiben für das Team erhalten. Ihre Datei-Einträge verschwinden.';
    if (!window.confirm(question)) return;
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

  await load();
}

// ============================================================================ Einladen

async function renderInvite(body) {
  body.innerHTML = `
    <section class="card">
      <h3>Jemanden einladen</h3>
      <p>Wer diesen Link hat, kann ein Konto erstellen und gehört dann zum Team (sieht alle Aufträge).
         Schick ihn nur <strong>persönlich</strong> – nicht öffentlich posten.</p>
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
  `;

  const linkInput = body.querySelector('.invite-link');
  const codeEl = body.querySelector('.invite-code');
  const copyBtn = body.querySelector('[data-action="copy"]');
  const shareBtn = body.querySelector('[data-action="share"]');
  const renewBtn = body.querySelector('[data-action="renew"]');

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

  try {
    showCode((await admin.overview()).inviteCode);
    renewBtn.disabled = false;
  } catch (err) {
    linkInput.value = errorMessage(err, 'Der Einladungscode konnte nicht geladen werden.');
    if (err.status === 403) navigate('/konto');
  }
}
