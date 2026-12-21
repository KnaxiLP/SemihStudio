// Rechtsseiten als eigene Seite (#/impressum ...) oder als Fenster (z. B. bei der Registrierung).
import { LEGAL_PAGES } from '../legal/pages.js';

export function renderLegalPage(outlet, kind) {
  const page = LEGAL_PAGES[kind];
  document.title = `${page.title} – SemihStudio`;
  outlet.innerHTML = `
    <article class="card legal">${page.html()}</article>
    <p><a href="#/" class="back">← Zurück zur App</a></p>
  `;
}

/** Rechtstext in einem Fenster über der aktuellen Seite anzeigen (Formulareingaben bleiben erhalten). */
export function showLegalDialog(kind) {
  const page = LEGAL_PAGES[kind];
  const dialog = document.createElement('dialog');
  dialog.className = 'legal-dialog';
  dialog.innerHTML = `
    <article class="legal">${page.html()}</article>
    <form method="dialog" class="dialog-actions"><button class="btn primary">Schließen</button></form>
  `;
  dialog.addEventListener('close', () => dialog.remove());
  // Klick auf den abgedunkelten Hintergrund schließt das Fenster
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  document.body.append(dialog);
  dialog.showModal();
}

/** Alle Links mit data-legal="..." in einem Bereich als Fenster öffnen. */
export function bindLegalLinks(root) {
  root.querySelectorAll('[data-legal]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      showLegalDialog(link.dataset.legal);
    });
  });
}
