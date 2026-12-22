/// <reference path="../pb_data/types.d.ts" />

// SemihStudio – Konto-Funktionen (Profil, E-Mail ändern, Admin-Bereich in der App)
//
// - users.name:   Anzeigename (freiwillig, max. 50 Zeichen)
// - users.avatar: Profilbild (freiwillig) – nur JPEG/PNG/WebP, max. 2 MB, nur für den Besitzer abrufbar
//                 (geschützte Datei: braucht ein kurzlebiges Datei-Token)
// - Anmeldung bleibt 30 Tage gültig (wird bei jedem App-Start erneuert) – wichtig für den Offline-Modus
// - Deutsche E-Mail-Vorlage für „E-Mail-Adresse ändern“ (Link führt in die App)
// - semih_settings: interne Einstellungen (z. B. Einladungscode), nur für Admins/Server-Logik –
//   über die API nicht lesbar
// - Rate-Limits für die neuen Funktionen

migrate((app) => {
  // ---------------------------------------------------------------- users
  const users = app.findCollectionByNameOrId("users");

  const name = users.fields.getByName("name");
  name.max = 50;

  const avatar = users.fields.getByName("avatar");
  avatar.protected = true;
  avatar.maxSize = 2 * 1024 * 1024;
  avatar.mimeTypes = ["image/jpeg", "image/png", "image/webp"]; // kein SVG (könnte Skripte enthalten)
  avatar.thumbs = [];

  const button = (href, label) =>
    `<p><a class="btn" href="${href}" target="_blank" rel="noopener">${label}</a></p>`;

  unmarshal(
    {
      authToken: { duration: 30 * 24 * 60 * 60 },
      confirmEmailChangeTemplate: {
        subject: "Neue E-Mail-Adresse für {APP_NAME} bestätigen",
        body:
          "<p>Hallo,</p>" +
          "<p>du möchtest die E-Mail-Adresse deines {APP_NAME}-Kontos auf diese Adresse ändern. " +
          "Bitte bestätige das:</p>" +
          button("{APP_URL}/#/email-aendern/{TOKEN}", "Neue E-Mail-Adresse bestätigen") +
          "<p><i>Wenn du das nicht warst, kannst du diese E-Mail ignorieren – es ändert sich nichts.</i></p>" +
          "<p>Viele Grüße<br/>{APP_NAME}</p>",
      },
    },
    users,
  );
  app.save(users);

  // ---------------------------------------------------------------- semih_settings
  // Keine API-Regeln (null) = nur Superuser und die Server-Hooks kommen an die Daten.
  const settingsCollection = new Collection({
    type: "base",
    name: "semih_settings",
    listRule: null,
    viewRule: null,
    createRule: null,
    updateRule: null,
    deleteRule: null,
    fields: [
      { name: "key", type: "text", required: true, max: 100 },
      { name: "value", type: "text", max: 1000 },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_semih_settings_key ON semih_settings (`key`)"],
  });
  app.save(settingsCollection);

  // ---------------------------------------------------------------- Rate-Limits
  const settings = app.settings();
  // Go-Liste -> normales JS-Array
  const rules = JSON.parse(JSON.stringify(settings.rateLimits.rules));
  const add = [
    { label: "*:requestEmailChange", audience: "", maxRequests: 2, duration: 300 },
    { label: "*:confirmEmailChange", audience: "", maxRequests: 5, duration: 60 },
    { label: "/api/semih/logout-all", audience: "", maxRequests: 3, duration: 60 },
    { label: "/api/semih/admin/", audience: "", maxRequests: 30, duration: 60 },
  ];
  const existing = new Set(rules.map((r) => r.label));
  const merged = add.filter((r) => !existing.has(r.label));
  unmarshal({ rateLimits: { rules: [...merged, ...rules] } }, settings);
  app.save(settings);
}, (app) => {
  // Rückgängig machen
  try {
    app.delete(app.findCollectionByNameOrId("semih_settings"));
  } catch (_) {}

  const users = app.findCollectionByNameOrId("users");
  users.fields.getByName("name").max = 255;
  const avatar = users.fields.getByName("avatar");
  avatar.protected = false;
  avatar.maxSize = 0;
  avatar.mimeTypes = ["image/jpeg", "image/png", "image/svg+xml", "image/gif", "image/webp"];
  unmarshal({ authToken: { duration: 432000 } }, users);
  app.save(users);

  const settings = app.settings();
  const labels = new Set([
    "*:requestEmailChange",
    "*:confirmEmailChange",
    "/api/semih/logout-all",
    "/api/semih/admin/",
  ]);
  unmarshal(
    {
      rateLimits: {
        rules: JSON.parse(JSON.stringify(settings.rateLimits.rules)).filter((r) => !labels.has(r.label)),
      },
    },
    settings,
  );
  app.save(settings);
});
