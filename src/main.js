import { Capacitor } from '@capacitor/core';
import './style.css';

// Erkennt, ob die App als Website, Android-App oder Windows-App läuft.
function detectPlatform() {
  if (window.desktop?.isDesktop) {
    return window.desktop.platform === 'win32'
      ? { id: 'windows', label: 'Windows-App' }
      : { id: 'desktop', label: 'Desktop-App' };
  }
  if (Capacitor.isNativePlatform()) {
    return Capacitor.getPlatform() === 'android'
      ? { id: 'android', label: 'Android-App' }
      : { id: Capacitor.getPlatform(), label: 'Mobile App' };
  }
  return { id: 'web', label: 'Website' };
}

const platform = detectPlatform();
document.documentElement.dataset.platform = platform.id;

const app = document.querySelector('#app');
app.innerHTML = `
  <header class="topbar">
    <img class="logo" src="./icon.svg" alt="" width="36" height="36" />
    <h1>SemihStudio</h1>
    <span class="badge" title="Aktuelle Plattform">${platform.label}</span>
  </header>

  <main class="content">
    <section class="card hero">
      <h2>Willkommen 👋</h2>
      <p>
        Eine Codebasis – drei Plattformen: <strong>Website</strong>,
        <strong>Android (APK)</strong> und <strong>Windows (EXE)</strong>.
        Alles, was du hier änderst, landet automatisch in allen drei Versionen.
      </p>
    </section>

    <section class="card">
      <h2>Notizen <small>(Demo – wird lokal gespeichert)</small></h2>
      <form class="note-form">
        <input name="note" type="text" placeholder="Neue Notiz…" autocomplete="off" maxlength="200" required />
        <button type="submit">Hinzufügen</button>
      </form>
      <ul class="notes"></ul>
      <p class="empty">Noch keine Notizen.</p>
    </section>
  </main>

  <footer class="footer">v${__APP_VERSION__}</footer>
`;

// --- Kleine Notizen-Demo (localStorage funktioniert in Web, Android und Windows) ---
const STORAGE_KEY = 'semihstudio.notes';
const form = app.querySelector('.note-form');
const list = app.querySelector('.notes');
const empty = app.querySelector('.empty');

function loadNotes() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? [];
  } catch {
    return [];
  }
}

function saveNotes(notes) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
  } catch {
    /* Speicher nicht verfügbar – Notizen bleiben nur bis zum Neuladen */
  }
}

let notes = loadNotes();

function render() {
  list.replaceChildren(
    ...notes.map((text, index) => {
      const li = document.createElement('li');
      const span = document.createElement('span');
      span.textContent = text;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'delete';
      del.setAttribute('aria-label', 'Notiz löschen');
      del.textContent = '✕';
      del.addEventListener('click', () => {
        notes.splice(index, 1);
        saveNotes(notes);
        render();
      });
      li.append(span, del);
      return li;
    }),
  );
  empty.hidden = notes.length > 0;
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const input = form.elements.note;
  const text = input.value.trim();
  if (!text) return;
  notes.unshift(text);
  saveNotes(notes);
  input.value = '';
  render();
});

render();
