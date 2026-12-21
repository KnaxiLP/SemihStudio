/// <reference path="../pb_data/types.d.ts" />

// SemihStudio – Grundeinrichtung der Datenbank
//
// - users:      Konten (E-Mail + Passwort), Zustimmung zu Nutzungsbedingungen/Datenschutz, Alter 16+
// - notes:      Notizen, je Konto, nur für den Besitzer sichtbar
// - user_data:  Allgemeiner Speicher (Schlüssel -> JSON) je Konto für alles, was später dazukommt
// - Einstellungen: App-Name/URL, deutsche E-Mail-Vorlagen, Schutz gegen zu viele Anfragen,
//   echte Besucher-IP hinter dem Cloudflare Tunnel, Log-Aufbewahrung, tägliche Backups
//
// Hinweis: Diese Datei wird beim Start von PocketBase automatisch einmalig ausgeführt.

migrate((app) => {
  // Adresse der Web-App (für Links in E-Mails). Kann später im Admin-Bereich unter
  // Settings -> Application URL geändert werden, z. B. bei eigener Domain.
  const FRONTEND_URL = "https://knaxilp.github.io/SemihStudio";

  // ---------------------------------------------------------------- users
  const users = app.findCollectionByNameOrId("users");

  // Mindestens 10 Zeichen für Passwörter
  users.fields.getByName("password").min = 10;

  users.fields.add(new BoolField({ name: "age_confirmed" }));
  users.fields.add(new TextField({ name: "terms_version", max: 50 }));
  users.fields.add(new DateField({ name: "terms_accepted_at" }));

  // Nur der Besitzer darf sein Konto sehen, ändern und löschen (Standard), Registrierung offen
  users.listRule = "id = @request.auth.id";
  users.viewRule = "id = @request.auth.id";
  users.createRule = "";
  users.updateRule = "id = @request.auth.id";
  users.deleteRule = "id = @request.auth.id";

  const button = (href, label) =>
    `<p><a class="btn" href="${href}" target="_blank" rel="noopener">${label}</a></p>`;

  unmarshal(
    {
      verificationTemplate: {
        subject: "Bitte bestätige deine E-Mail-Adresse für {APP_NAME}",
        body:
          "<p>Hallo,</p>" +
          "<p>danke für deine Registrierung bei {APP_NAME}. Bitte bestätige deine E-Mail-Adresse:</p>" +
          button("{APP_URL}/#/email-bestaetigen/{TOKEN}", "E-Mail bestätigen") +
          "<p><i>Wenn du dich nicht registriert hast, kannst du diese E-Mail ignorieren.</i></p>" +
          "<p>Viele Grüße<br/>{APP_NAME}</p>",
      },
      resetPasswordTemplate: {
        subject: "Neues Passwort für {APP_NAME}",
        body:
          "<p>Hallo,</p>" +
          "<p>du hast ein neues Passwort angefordert. Klicke auf den Button, um es festzulegen:</p>" +
          button("{APP_URL}/#/passwort-neu/{TOKEN}", "Neues Passwort festlegen") +
          "<p><i>Wenn du kein neues Passwort angefordert hast, kannst du diese E-Mail ignorieren.</i></p>" +
          "<p>Viele Grüße<br/>{APP_NAME}</p>",
      },
      authAlert: {
        enabled: true,
        emailTemplate: {
          subject: "Neue Anmeldung bei {APP_NAME}",
          body:
            "<p>Hallo,</p>" +
            "<p>wir haben eine Anmeldung bei deinem {APP_NAME}-Konto von einem neuen Ort/Gerät bemerkt:</p>" +
            "<p><em>{ALERT_INFO}</em></p>" +
            "<p><strong>Warst du das nicht? Dann ändere sofort dein Passwort (über „Passwort vergessen“). " +
            "Dadurch werden alle anderen Geräte abgemeldet.</strong></p>" +
            "<p>Warst du es selbst, kannst du diese E-Mail ignorieren.</p>" +
            "<p>Viele Grüße<br/>{APP_NAME}</p>",
        },
      },
    },
    users,
  );

  app.save(users);

  // ---------------------------------------------------------------- notes
  const notes = new Collection({
    type: "base",
    name: "notes",
    // Lesen/Löschen: nur eigene Einträge. Anlegen/Ändern: nur mit bestätigter E-Mail.
    listRule: "user = @request.auth.id",
    viewRule: "user = @request.auth.id",
    createRule:
      "@request.auth.id != '' && @request.auth.verified = true && @request.body.user = @request.auth.id",
    updateRule:
      "user = @request.auth.id && @request.auth.verified = true && (@request.body.user:isset = false || @request.body.user = @request.auth.id)",
    deleteRule: "user = @request.auth.id",
    fields: [
      {
        name: "user",
        type: "relation",
        required: true,
        maxSelect: 1,
        collectionId: users.id,
        cascadeDelete: true, // Konto gelöscht -> Notizen gelöscht
      },
      { name: "text", type: "text", required: true, max: 5000 },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: ["CREATE INDEX idx_notes_user_created ON notes (user, created)"],
  });
  app.save(notes);

  // ---------------------------------------------------------------- user_data
  // Allgemeiner Speicher für spätere Funktionen: pro Konto beliebige JSON-Werte unter einem Schlüssel.
  const userData = new Collection({
    type: "base",
    name: "user_data",
    listRule: "user = @request.auth.id",
    viewRule: "user = @request.auth.id",
    createRule:
      "@request.auth.id != '' && @request.auth.verified = true && @request.body.user = @request.auth.id",
    updateRule:
      "user = @request.auth.id && @request.auth.verified = true && (@request.body.user:isset = false || @request.body.user = @request.auth.id)",
    deleteRule: "user = @request.auth.id",
    fields: [
      {
        name: "user",
        type: "relation",
        required: true,
        maxSelect: 1,
        collectionId: users.id,
        cascadeDelete: true,
      },
      { name: "key", type: "text", required: true, max: 100, pattern: "^[a-zA-Z0-9_.-]+$" },
      { name: "value", type: "json", maxSize: 200000 },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_user_data_user_key ON user_data (user, `key`)"],
  });
  app.save(userData);

  // ---------------------------------------------------------------- Einstellungen
  const settings = app.settings();
  unmarshal(
    {
      meta: {
        appName: "SemihStudio",
        appURL: FRONTEND_URL,
      },
      // Hinter dem Cloudflare Tunnel kommt jede Anfrage von localhost.
      // Die echte Besucher-IP steht im Header CF-Connecting-IP (wichtig fürs Rate-Limiting).
      trustedProxy: {
        headers: ["CF-Connecting-IP"],
        useLeftmostIP: false,
      },
      // Admin-Rechte nur direkt auf dem Raspberry Pi (bzw. per SSH-Weiterleitung), nie über das Internet.
      // Über den Tunnel ist die Besucher-IP nie 127.0.0.1, daher werden Admin-Anfragen von dort abgelehnt.
      superuserIPs: ["127.0.0.1", "::1"],
      // Schutz gegen Passwort-Raten und Spam
      rateLimits: {
        enabled: true,
        excludedIPs: [],
        rules: [
          { label: "*:auth", audience: "", maxRequests: 10, duration: 60 },
          { label: "*:requestPasswordReset", audience: "", maxRequests: 2, duration: 300 },
          { label: "*:requestVerification", audience: "", maxRequests: 2, duration: 300 },
          { label: "users:create", audience: "", maxRequests: 3, duration: 600 },
          { label: "*:create", audience: "", maxRequests: 30, duration: 10 },
          { label: "/api/semih/export", audience: "", maxRequests: 3, duration: 60 },
          { label: "/api/batch", audience: "", maxRequests: 3, duration: 1 },
          { label: "/api/", audience: "", maxRequests: 300, duration: 10 },
        ],
      },
      // Server-Logs (inkl. IP-Adressen) nur 7 Tage aufbewahren – so steht es auch in der Datenschutzerklärung
      logs: {
        maxDays: 7,
        logIP: true,
      },
      // Tägliches Backup um 3:00 Uhr, die letzten 7 behalten
      backups: {
        cron: "0 3 * * *",
        cronMaxKeep: 7,
      },
    },
    settings,
  );
  app.save(settings);
}, (app) => {
  // Rückgängig machen
  for (const name of ["user_data", "notes"]) {
    try {
      app.delete(app.findCollectionByNameOrId(name));
    } catch (_) {}
  }
  const users = app.findCollectionByNameOrId("users");
  for (const name of ["age_confirmed", "terms_version", "terms_accepted_at"]) {
    users.fields.removeByName(name);
  }
  users.fields.getByName("password").min = 8;
  app.save(users);
});
