// Verwaltung für Admin und Teamleitung: Übersicht über alle Aufträge, Team (freischalten, Rollen), Einladen,
// und nur für den Admin: Technik (Server-Status, Gerät, Hilfe bei Problemen).
// - Admin = bestätigtes Konto mit derselben E-Mail wie ein Admin-Konto des Servers (macht die Technik, darf alles)
// - Teamleitung = Konto mit role "lead" (schaltet frei, nimmt Leute aus dem Team, lädt ein)
// Der Server prüft bei jeder Anfrage selbst, wer was darf – diese Seite ist nur die Oberfläche dafür.
import { pb, currentUser, refreshAuth, canManageTeam } from '../api.js';
import { API_URL, WEB_URL } from '../config.js';
import { navigate } from '../router.js';
import { admin, displayName, serverApiVersion, pendingApprovals } from '../session.js';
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
  formatSize,
  refreshTeam,
  memberName,
  teamMembers,
  deviceId,
} from '../orders.js';
import { openBlob, localFilesUsage } from '../localfiles.js';
import { platform } from '../platform.js';
import { syncStatus, pendingChanges, flush, clearSyncData } from '../sync.js';
import { esc, formatDateTime, toast, errorMessage, withBusy } from '../util.js';
import { avatarHtml } from './avatar.js';

/** Diese App-Version erwartet diesen Server-Stand (apiVersion in /api/semih/status). */
const EXPECTED_API = 4;

const TABS = [
  { id: 'uebersicht', label: 'Übersicht' },
  { id: 'team', label: 'Team' },
  { id: 'einladen', label: 'Einladen' },
  { id: 'technik', label: 'Technik', adminOnly: true },
];

const inviteLink = (code) => `${WEB_URL}/#/registrieren?code=${encodeURIComponent(code)}`;

/** Zähler „wartet auf Freischaltung“ im Reiter und im Hauptmenü setzen. */
function showPending(outlet, count) {
  const badge = outlet.querySelector('.tabs .nav-badge');
  if (badge) {
    badge.textContent = count;
    badge.hidden = !count;
  }
  window.dispatchEvent(new CustomEvent('semih:pending', { detail: count }));
}

export async function renderAdmin(outlet, params = {}) {
  if (!currentUser()) return navigate('/login');
  let me = currentUser();
  if (!canManageTeam(me)) {
    me = (await refreshAuth()) || me;
    if (!canManageTeam(me)) return navigate('/konto');
  }
  const isAdmin = !!me.is_admin;
  const title = isAdmin ? 'Admin' : 'Teamleitung';
  document.title = `${title} – SemihStudio`;

  const tabs = TABS.filter((t) => !t.adminOnly || isAdmin);
  const tab = tabs.some((t) => t.id === params.tab) ? params.tab : 'uebersicht';
  outlet.innerHTML = `
    <section class="page-head"><h2>${title}</h2></section>
    <p class="muted small role-hint">${
      isAdmin
        ? 'Du machst die Technik und darfst alles – auch Konten löschen und die Teamleitung bestimmen.'
        : 'Du schaltest neue Leute frei, verwaltest das Team, lädst ein und hast die Übersicht über alle Aufträge.'
    }</p>
    <nav class="tabs" aria-label="Verwaltung">
      ${tabs
        .map(
          (t) =>
            `<a href="#/admin${t.id === 'uebersicht' ? '' : `?tab=${t.id}`}"${t.id === tab ? ' aria-current="page"' : ''}>${t.label}${
              t.id === 'team' ? ' <span class="nav-badge" hidden></span>' : ''
            }</a>`,
        )
        .join('')}
    </nav>
    <div class="tab-body"></div>
  `;
  const body = outlet.querySelector('.tab-body');
  const setPending = (count) => showPending(outlet, count);
  if (tab !== 'team') {
    admin.overview().then(({ users }) => setPending(pendingApprovals(users).length), () => {});
  }
  if (tab === 'team') return renderTeam(body, me, setPending);
  if (tab === 'einladen') return renderInvite(body);
  if (tab === 'technik') return renderTech(body);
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

async function renderTeam(body, me, setPending) {
  const isAdmin = !!me.is_admin;
  body.innerHTML = `
    <section class="card pending-card">
      <h3>Warten auf Freischaltung <span class="muted count"></span></h3>
      <p class="muted small">Erst nach der Freischaltung sehen neue Leute die Aufträge. Kennst du jemanden nicht?
         Dann <strong>ablehnen</strong> und unter „Einladen“ einen neuen Code erzeugen.</p>
      <ul class="user-list pending-list"></ul>
    </section>
    <section class="card unverified-card" hidden>
      <h3>E-Mail noch nicht bestätigt <span class="muted count"></span></h3>
      <p class="muted small">Diese Konten haben den Link in der Bestätigungs-Mail noch nicht angeklickt.
         ${isAdmin ? 'Keine Mail bekommen? „Bestätigungs-Mail neu senden“ (und im Spam-Ordner nachsehen lassen).' : ''}</p>
      <ul class="user-list unverified-list"></ul>
    </section>
    <section class="card">
      <h3>Im Team <span class="muted count"></span></h3>
      <p class="muted small">${
        isAdmin
          ? 'Die <strong>Teamleitung</strong> schaltet neue Konten frei, nimmt Leute aus dem Team, lädt ein und darf alle Aufträge löschen. Rollen vergeben und Konten löschen kannst nur du.'
          : 'Wer aus dem Team genommen wird, behält sein Konto, sieht aber keine Aufträge mehr – bis du die Person wieder freischaltest. Konten löschen kann nur der Admin.'
      }</p>
      <ul class="user-list team-list"><li class="muted">Lade…</li></ul>
    </section>
  `;
  const sections = {
    pending: body.querySelector('.pending-card'),
    unverified: body.querySelector('.unverified-card'),
    team: body.querySelector('.team-list').closest('.card'),
  };

  // Ältere Server (vor apiVersion 4) kennen keine Freischaltung und keine Teamleitung
  const roles = await serverApiVersion().then((v) => v >= 4, () => true);

  const openCount = (id) => orders.list().filter((o) => isOpen(o) && o.assignee === id).length;
  const who = (u) => (u.name || '').trim() || u.email;

  // Was man mit einem Konto machen kann (der Server prüft dasselbe noch einmal)
  const ACTIONS = {
    approve: {
      label: 'Freischalten',
      cls: 'primary',
      run: async (u) => {
        await admin.approve(u.id);
        toast(`${who(u)} ist jetzt im Team und bekommt eine E-Mail.`, 'success');
      },
    },
    reject: {
      label: 'Ablehnen',
      cls: 'danger',
      confirm: (u) => `Anmeldung von ${u.email} ablehnen?\n\nDas Konto wird gelöscht.`,
      run: async (u) => {
        await admin.deleteUser(u.id);
        toast(`Anmeldung von ${u.email} abgelehnt.`, 'success');
      },
    },
    remove: {
      label: 'Aus dem Team nehmen',
      confirm: (u) =>
        `${who(u)} aus dem Team nehmen?\n\nDie Person behält ihr Konto, sieht aber keine Aufträge mehr. ` +
        'Du kannst sie später wieder freischalten.',
      run: async (u) => {
        await admin.removeFromTeam(u.id);
        toast(`${who(u)} ist nicht mehr im Team.`, 'success');
      },
    },
    makeLead: {
      label: 'Zur Teamleitung machen',
      confirm: (u) =>
        `${who(u)} zur Teamleitung machen?\n\nDie Person kann dann neue Konten freischalten, Leute aus dem Team ` +
        'nehmen, einladen, die Übersicht mit allen Beträgen sehen und alle Aufträge löschen.',
      run: async (u) => {
        await admin.setLead(u.id, true);
        toast(`${who(u)} ist jetzt Teamleitung.`, 'success');
      },
    },
    unLead: {
      label: 'Teamleitung wegnehmen',
      confirm: (u) => `${who(u)} die Teamleitung wegnehmen? Die Person bleibt im Team.`,
      run: async (u) => {
        await admin.setLead(u.id, false);
        toast(`${who(u)} ist keine Teamleitung mehr.`, 'success');
      },
    },
    resend: {
      label: 'Bestätigungs-Mail neu senden',
      run: async (u) => {
        await admin.resendVerification(u.email);
        toast(`Bestätigungs-Mail an ${u.email} geschickt.`, 'success');
      },
    },
    password: {
      label: 'Passwort-Link schicken',
      confirm: (u) =>
        `${u.email} einen Link schicken, mit dem die Person ein neues Passwort festlegen kann?\n\n` +
        'Das alte Passwort gilt weiter, bis sie den Link benutzt.',
      run: async (u) => {
        await admin.sendPasswordReset(u.email);
        toast(`Link zum Passwort-Ändern an ${u.email} geschickt.`, 'success');
      },
    },
    delete: {
      label: 'Löschen',
      cls: 'danger',
      confirm: (u) =>
        `Konto ${u.email} endgültig löschen?\n\n` +
        'Die Aufträge, die diese Person angelegt hat, bleiben für das Team erhalten. Ihre Datei-Einträge verschwinden.',
      run: async (u) => {
        await admin.deleteUser(u.id);
        toast(`Konto ${u.email} gelöscht.`, 'success');
      },
    },
  };

  /** Welche Knöpfe gibt es für dieses Konto? */
  function actionsFor(u, group) {
    if (u.id === me.id || u.admin) return [];
    if (!roles) return isAdmin ? ['password', 'delete'] : [];
    if (group === 'pending') return ['approve', 'reject'];
    if (group === 'unverified') return isAdmin ? ['resend', 'delete'] : ['reject'];
    const list = [];
    if (isAdmin) list.push(u.role === 'lead' ? 'unLead' : 'makeLead');
    if (isAdmin || u.role !== 'lead') list.push('remove');
    if (isAdmin) list.push('password', 'delete');
    return list;
  }

  function row(u, group) {
    const li = document.createElement('li');
    const open = group === 'team' ? openCount(u.id) : 0;
    const tags = [
      u.admin && '<span class="tag ok">Admin</span>',
      roles && u.role === 'lead' && '<span class="tag lead">Teamleitung</span>',
      !roles && !u.verified && '<span class="tag warn">nicht bestätigt</span>',
      u.id === me.id && '<span class="tag">du</span>',
    ].filter(Boolean);
    li.innerHTML = `
      ${avatarHtml(u, 'small')}
      <div class="user-info">
        <strong>${esc(displayName(u))}</strong>
        <span class="muted small">${esc(u.email)}</span>
        <span class="muted small">seit ${esc(formatDateTime(u.created))}${open ? ` · ${open} offene Aufträge` : ''}
          ${tags.join(' ')}</span>
      </div>
      <div class="user-actions"></div>`;
    const box = li.querySelector('.user-actions');
    for (const key of actionsFor(u, group)) {
      const action = ACTIONS[key];
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `btn small ${action.cls || ''}`.trim();
      button.dataset.action = key;
      button.textContent = action.label;
      button.addEventListener('click', async () => {
        if (action.confirm && !window.confirm(action.confirm(u))) return;
        await withBusy(button, '…', async () => {
          try {
            await action.run(u);
            await load();
          } catch (err) {
            toast(errorMessage(err), 'error');
          }
        });
      });
      box.append(button);
    }
    return li;
  }

  function fill(section, users, group, emptyText) {
    const ul = section.querySelector('.user-list');
    section.querySelector('.count').textContent = users.length ? `(${users.length})` : '';
    if (!users.length) {
      ul.innerHTML = emptyText ? `<li class="muted empty">${esc(emptyText)}</li>` : '';
      return;
    }
    ul.replaceChildren(...users.map((u) => row(u, group)));
  }

  const rank = (u) => (u.admin ? 0 : u.role === 'lead' ? 1 : 2);
  async function load() {
    let users;
    try {
      ({ users } = await admin.overview());
    } catch (err) {
      sections.team.querySelector('.user-list').innerHTML =
        `<li class="muted">${esc(errorMessage(err, 'Die Konten konnten nicht geladen werden.'))}</li>`;
      if (err.status === 403) navigate('/konto');
      return;
    }
    const inTeam = (u) => u.verified && (!roles || u.approved || u.admin);
    const pending = roles ? pendingApprovals(users) : [];
    const unverified = users.filter((u) => !u.verified);
    const team = users
      .filter(inTeam)
      .sort((a, b) => rank(a) - rank(b) || displayName(a).localeCompare(displayName(b), 'de'));
    sections.pending.hidden = !roles;
    sections.unverified.hidden = !roles || !unverified.length;
    fill(sections.pending, pending, 'pending', 'Niemand wartet gerade. 👍');
    fill(sections.unverified, unverified, 'unverified');
    fill(sections.team, roles ? team : users, 'team');
    setPending(pending.length);
  }

  await load();
}

// ============================================================================ Einladen

async function renderInvite(body) {
  body.innerHTML = `
    <section class="card">
      <h3>Jemanden einladen</h3>
      <p>Wer diesen Link hat, kann ein Konto erstellen. Danach schaltet ihr (Teamleitung oder Admin) das Konto
         frei – erst dann sieht die Person die Aufträge. Schick den Link nur <strong>persönlich</strong> –
         nicht öffentlich posten.</p>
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

// ============================================================================ Technik (nur Admin)

const BACKUP_TEXT = {
  true: '✅ aktuell (jünger als 30 Stunden)',
  false: '❌ zu alt oder fehlt – siehe „Hilfe bei Problemen“',
  null: '⏳ Server ist neu – das erste Backup kommt nachts',
};
const COPY_TEXT = {
  true: '✅ aktuell',
  false: '❌ veraltet – USB-Stick prüfen',
  null: 'nicht eingerichtet (ohne USB-Stick liegen die Backups nur auf der SD-Karte)',
};

function renderTech(body) {
  body.innerHTML = `
    <section class="card">
      <h3>Server</h3>
      <dl class="facts server-facts"><dt>Status</dt><dd>Prüfe…</dd></dl>
      <div class="actions"><button type="button" class="btn small" data-action="recheck">Nochmal prüfen</button></div>
      <p class="muted small">Die Überwachung auf GitHub prüft das alle 30 Minuten und schickt dir bei Problemen eine
         E-Mail („🚨 Server-Alarm“).</p>
    </section>
    <section class="card">
      <h3>Konten</h3>
      <dl class="facts account-facts"><dt>Konten</dt><dd>Lade…</dd></dl>
    </section>
    <section class="card">
      <h3>Dieses Gerät</h3>
      <dl class="facts device-facts"></dl>
      <div class="actions">
        <button type="button" class="btn small" data-action="sync">Jetzt synchronisieren</button>
        <button type="button" class="btn small" data-action="reload-data">Daten neu laden</button>
      </div>
      <p class="muted small">„Daten neu laden“ wirft die zwischengespeicherten Aufträge auf diesem Gerät weg und holt
         sie frisch vom Server – hilft, wenn etwas komisch aussieht. Geht nur, wenn keine Änderungen mehr warten.
         Angehängte Dateien bleiben.</p>
    </section>
    <section class="card">
      <h3>Hilfe bei Problemen</h3>
      <ul class="help-list">
        <li><strong>Keine Bestätigungs-Mail bekommen:</strong> Reiter „Team“ → bei der Person
          „Bestätigungs-Mail neu senden“. Spam-Ordner prüfen lassen.</li>
        <li><strong>Passwort vergessen:</strong> Reiter „Team“ → „Passwort-Link schicken“ – oder die Person tippt
          auf der Anmeldeseite selbst auf „Passwort vergessen?“.</li>
        <li><strong>Jemand sieht keine Aufträge:</strong> E-Mail bestätigt und freigeschaltet? Steht im Reiter
          „Team“. Sonst zeigt die App der Person auf der Startseite, was fehlt (z. B. neuen Bedingungen zustimmen).</li>
        <li><strong>Server antwortet nicht oder „Server-Alarm“:</strong> per SSH auf den Pi,
          <code>cd ~/SemihStudio/server &amp;&amp; claude</code> starten und den Fehler schildern – die Fehlersuche
          steht in <code>server/CLAUDE.md</code>.</li>
        <li><strong>„Server-Update nötig“:</strong> auf dem Pi <code>cd ~/SemihStudio &amp;&amp; git pull &amp;&amp; cd server &amp;&amp; claude</code>
          und sagen: „Bitte W1 aus CLAUDE.md ausführen.“</li>
      </ul>
    </section>
  `;

  const serverFacts = body.querySelector('.server-facts');
  async function checkServer() {
    serverFacts.innerHTML = '<dt>Status</dt><dd>Prüfe…</dd>';
    const started = performance.now();
    try {
      const st = await pb.send('/api/semih/status', {});
      const ms = Math.round(performance.now() - started);
      const version = Number(st.apiVersion) || 1;
      serverFacts.innerHTML = `
        <dt>Status</dt><dd>✅ erreichbar <span class="muted small">(${ms} ms)</span></dd>
        <dt>Adresse</dt><dd><code>${esc(API_URL)}</code></dd>
        <dt>Server-Stand</dt><dd>${
          version >= EXPECTED_API
            ? `✅ aktuell (Version ${version})`
            : `⚠️ Version ${version} – Update nötig (siehe unten: „Server-Update nötig“)`
        }</dd>
        <dt>Backup</dt><dd>${esc(BACKUP_TEXT[st.backupOk] ?? '–')}</dd>
        <dt>Backup-Kopie</dt><dd>${esc(COPY_TEXT[st.backupCopyOk] ?? '–')}</dd>`;
    } catch (err) {
      serverFacts.innerHTML = `
        <dt>Status</dt><dd>❌ nicht erreichbar – ${esc(errorMessage(err))}</dd>
        <dt>Adresse</dt><dd><code>${esc(API_URL)}</code></dd>`;
    }
  }
  body.querySelector('[data-action="recheck"]').addEventListener('click', checkServer);
  checkServer();

  admin.overview().then(
    ({ users }) => {
      const count = (fn) => users.filter(fn).length;
      body.querySelector('.account-facts').innerHTML = `
        <dt>Konten</dt><dd>${users.length}</dd>
        <dt>Im Team</dt><dd>${count((u) => u.verified && u.approved !== false)}</dd>
        <dt>Teamleitung</dt><dd>${esc(users.filter((u) => u.role === 'lead').map((u) => displayName(u)).join(', ') || 'noch niemand – im Reiter „Team“ bestimmen')}</dd>
        <dt>Warten auf Freischaltung</dt><dd>${pendingApprovals(users).length}</dd>
        <dt>E-Mail nicht bestätigt</dt><dd>${count((u) => !u.verified)}</dd>`;
    },
    (err) => {
      body.querySelector('.account-facts').innerHTML = `<dt>Konten</dt><dd>${esc(errorMessage(err))}</dd>`;
    },
  );

  const deviceFacts = body.querySelector('.device-facts');
  async function showDevice() {
    const { online } = syncStatus();
    const pending = pendingChanges();
    const files = await localFilesUsage().catch(() => ({ count: 0, bytes: 0 }));
    deviceFacts.innerHTML = `
      <dt>App</dt><dd>Version ${esc(__APP_VERSION__)} · ${esc(platform.label)}</dd>
      <dt>Verbindung</dt><dd>${online ? '✅ online' : '📴 offline'}</dd>
      <dt>Wartende Änderungen</dt><dd>${pending ? `${pending} – werden hochgeladen, sobald der Server erreichbar ist` : 'keine'}</dd>
      <dt>Dateien auf diesem Gerät</dt><dd>${files.count} (${esc(formatSize(files.bytes))})</dd>
      <dt>Geräte-Kennung</dt><dd><code>${esc(deviceId())}</code></dd>`;
  }
  showDevice();

  body.querySelector('[data-action="sync"]').addEventListener('click', async (event) => {
    await withBusy(event.currentTarget, 'Synchronisiere…', async () => {
      await flush().catch(() => {});
      await Promise.all([orders.refresh?.(), orderTasks.refresh?.()].filter(Boolean)).catch(() => {});
      await showDevice();
      toast(pendingChanges() ? 'Noch nicht alles hochgeladen – der Server ist gerade nicht erreichbar.' : 'Alles synchronisiert.', pendingChanges() ? 'info' : 'success');
    });
  });

  body.querySelector('[data-action="reload-data"]').addEventListener('click', () => {
    if (pendingChanges()) {
      toast('Erst müssen die wartenden Änderungen hochgeladen sein – „Jetzt synchronisieren“ versuchen.', 'info');
      return;
    }
    if (!window.confirm('Zwischengespeicherte Aufträge auf diesem Gerät wegwerfen und neu vom Server laden?')) return;
    clearSyncData(currentUser().id);
    location.reload();
  });
}
