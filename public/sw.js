// Service Worker der Website: Damit startet SemihStudio im Browser auch ohne Internet.
//
// - Immer zuerst aus dem Netz -> man bekommt immer die neueste Version.
// - Nur wenn das Netz nicht antwortet (offline oder länger als 4 Sekunden), kommt die Seite aus dem
//   Zwischenspeicher.
// - Anfragen an den Server (Konten, Notizen …) laufen nie hierüber – um die kümmert sich src/sync.js.
// - Jede App-Version hat einen eigenen Zwischenspeicher; alte werden beim Wechsel gelöscht.

const VERSION = new URL(self.location.href).searchParams.get('v') || 'dev';
const CACHE = `semihstudio-${VERSION}`;
const SCOPE = self.registration.scope; // z. B. https://knaxilp.github.io/SemihStudio/
const NETWORK_TIMEOUT_MS = 4000;

// Beim Installieren die Startseite und alle Dateien, die sie lädt, vorab speichern
async function precache() {
  const cache = await caches.open(CACHE);
  const response = await fetch(SCOPE, { cache: 'no-cache' });
  if (!response.ok) return;
  const html = await response.clone().text();
  await cache.put(SCOPE, response);
  const files = new Set();
  for (const [, path] of html.matchAll(/(?:src|href)="([^"#:]+)"/g)) {
    files.add(new URL(path, SCOPE).href);
  }
  await Promise.all(
    [...files].map((url) =>
      fetch(url)
        .then((res) => (res.ok ? cache.put(url, res) : null))
        .catch(() => null),
    ),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    precache()
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith('semihstudio-') && name !== CACHE) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  // Seitenaufrufe (egal ob / oder /index.html) unter einem Schlüssel speichern
  const key = request.mode === 'navigate' ? SCOPE : request;
  // ignoreVary: Der Browser schickt beim Laden der Skripte andere Kopfzeilen (z. B. Origin) als beim
  // Vorab-Speichern – für unsere eigenen Dateien spielt das keine Rolle.
  const cached = cache.match(key, { ignoreSearch: request.mode === 'navigate', ignoreVary: true });

  const network = fetch(request).then((response) => {
    if (response.ok && response.type === 'basic') cache.put(key, response.clone());
    return response;
  });
  network.catch(() => {}); // Fehler werden unten behandelt

  try {
    return await Promise.race([
      network,
      wait(NETWORK_TIMEOUT_MS).then(async () => (await cached) || network),
    ]);
  } catch (err) {
    const hit = await cached;
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!url.href.startsWith(SCOPE) || url.pathname.endsWith('/sw.js')) return;
  event.respondWith(networkFirst(request));
});
