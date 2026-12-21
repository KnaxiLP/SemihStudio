// Einfacher Router über den Teil nach "#" in der Adresse (funktioniert auf Website, Android und Windows).

const routes = [];
let outlet = null;
let cleanup = null;

/**
 * Seite registrieren. pattern z. B. "/konto" oder "/passwort-neu/:token".
 * render(outlet, params) darf eine Aufräum-Funktion zurückgeben (wird beim Seitenwechsel aufgerufen).
 */
export function route(pattern, render) {
  const keys = [];
  const regex = new RegExp(
    '^' +
      pattern.replace(/\/:([a-zA-Z]+)/g, (_, key) => {
        keys.push(key);
        return '/([^/]+)';
      }) +
      '/?$',
  );
  routes.push({ regex, keys, render });
}

export function currentPath() {
  return decodeURIComponent(location.hash.replace(/^#/, '')) || '/';
}

export function navigate(path) {
  if (currentPath() === path) refresh();
  else location.hash = '#' + path;
}

/** Aktuelle Seite neu zeichnen (z. B. nach Anmeldung). */
export async function refresh() {
  if (!outlet) return;
  if (typeof cleanup === 'function') {
    try {
      cleanup();
    } catch {
      /* ignorieren */
    }
  }
  cleanup = null;

  const path = currentPath();
  for (const { regex, keys, render } of routes) {
    const match = path.match(regex);
    if (!match) continue;
    const params = Object.fromEntries(keys.map((key, i) => [key, match[i + 1]]));
    cleanup = await render(outlet, params);
    return;
  }
  // Unbekannte Adresse -> Startseite
  location.hash = '#/';
}

export function startRouter(element) {
  outlet = element;
  window.addEventListener('hashchange', () => {
    window.scrollTo(0, 0);
    refresh();
  });
  refresh();
}
