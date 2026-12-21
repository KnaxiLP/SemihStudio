/// <reference path="../pb_data/types.d.ts" />

// SemihStudio – Server-Logik
//
// 0. Admin-Bereich über das Internet (Cloudflare Tunnel) unsichtbar machen.
// 1. Registrierung nur mit Zustimmung zu Nutzungsbedingungen + Datenschutz und Alter 16+,
//    im privaten Modus zusätzlich nur mit Einladungscode.
//    Der Zeitpunkt der Zustimmung wird vom Server gesetzt (nachweisbar, nicht fälschbar).
// 2. Diese Nachweis-Felder kann man später nicht selbst verändern.
// 3. Datenexport (DSGVO Art. 15 + 20): GET /api/semih/export liefert alle eigenen Daten als JSON.
// 4. Status für die Überwachung: GET /api/semih/status (läuft der Server, gibt es frische Backups?).

// ---------------------------------------------------------------- 0. Admin nur lokal
// Anfragen über den Cloudflare Tunnel tragen immer den Header CF-Connecting-IP (von Cloudflare gesetzt,
// nicht fälschbar). Für solche Anfragen gibt es weder die Admin-Oberfläche (/_/) noch den Admin-Login.
// Der Admin-Bereich ist nur direkt auf dem Raspberry Pi bzw. per SSH-Weiterleitung erreichbar.
// (Zusätzlich lässt die Einstellung "superuserIPs" Admin-Rechte nur von 127.0.0.1 zu.)
routerUse((e) => {
  if (e.request.header.get("CF-Connecting-IP") !== "") {
    const path = e.request.url.path;
    const isAdminUi = path === "/_" || path.startsWith("/_/");
    // "_superusers" bzw. die feste ID dieser Collection
    const isAdminApi = /^\/api\/collections\/(_superusers|pbc_3142635823)(\/|$)/.test(path);
    if (isAdminUi || isAdminApi) {
      throw new NotFoundError();
    }
  }
  return e.next();
});

// ---------------------------------------------------------------- 1. Registrierung
onRecordCreateRequest((e) => {
  if (!e.hasSuperuserAuth()) {
    const cfg = require(`${__hooks}/semih_config.js`);

    // Privater Modus: Konten nur für Eingeladene. Der Code kommt aus der Umgebungsvariable
    // SEMIH_INVITE_CODE (Datei /etc/semihstudio/semihstudio.env) und wird nirgends gespeichert.
    if (cfg.PRIVATE_MODE) {
      // Groß-/Kleinschreibung, Leerzeichen und Bindestriche spielen keine Rolle
      const normalize = (value) => String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      const expected = normalize($os.getenv("SEMIH_INVITE_CODE"));
      const given = normalize(e.requestInfo().body["invite_code"]);

      if (expected === "") {
        throw new BadRequestError(
          "Neue Konten sind gerade nicht möglich. Bitte wende dich an den Betreiber.",
        );
      }
      if (!$security.equal(given, expected)) {
        throw new BadRequestError(
          "Der Einladungscode stimmt nicht. Bitte prüfe ihn oder frag nach dem aktuellen Code.",
        );
      }
    }

    if (e.record.getString("terms_version") !== cfg.TERMS_VERSION) {
      throw new BadRequestError(
        "Bitte stimme den aktuellen Nutzungsbedingungen und der Datenschutzerklärung zu.",
      );
    }
    if (!e.record.getBool("age_confirmed")) {
      throw new BadRequestError("Für die Registrierung musst du mindestens 16 Jahre alt sein.");
    }

    e.record.set("terms_accepted_at", new DateTime());
  }

  e.next();
}, "users");

// ---------------------------------------------------------------- 2. Nachweise schützen
onRecordUpdateRequest((e) => {
  if (!e.hasSuperuserAuth()) {
    const cfg = require(`${__hooks}/semih_config.js`);
    const original = e.record.original();

    // Alter und Zustimmungszeitpunkt bleiben so, wie sie bei der Registrierung gespeichert wurden
    e.record.set("age_confirmed", original.getBool("age_confirmed"));
    e.record.set("terms_accepted_at", original.get("terms_accepted_at"));

    // Neue Version der Bedingungen akzeptieren (z. B. nach einer Änderung) -> neuer Zeitpunkt
    const newVersion = e.record.getString("terms_version");
    if (newVersion !== original.getString("terms_version")) {
      if (newVersion === cfg.TERMS_VERSION) {
        e.record.set("terms_accepted_at", new DateTime());
      } else {
        e.record.set("terms_version", original.getString("terms_version"));
      }
    }
  }

  e.next();
}, "users");

// ---------------------------------------------------------------- 3. Datenexport
routerAdd(
  "GET",
  "/api/semih/export",
  (e) => {
    const user = e.auth;

    const notes = $app.findRecordsByFilter("notes", "user = {:uid}", "created", 0, 0, {
      uid: user.id,
    });
    const userData = $app.findRecordsByFilter("user_data", "user = {:uid}", "key", 0, 0, {
      uid: user.id,
    });

    return e.json(200, {
      app: "SemihStudio",
      exportiert_am: new DateTime().string(),
      konto: {
        id: user.id,
        email: user.email(),
        name: user.getString("name"),
        email_bestaetigt: user.verified(),
        erstellt: user.getString("created"),
        geaendert: user.getString("updated"),
        alter_16_bestaetigt: user.getBool("age_confirmed"),
        bedingungen_version: user.getString("terms_version"),
        bedingungen_akzeptiert_am: user.getString("terms_accepted_at"),
      },
      notizen: notes.map((r) => ({
        id: r.id,
        text: r.getString("text"),
        erstellt: r.getString("created"),
        geaendert: r.getString("updated"),
      })),
      daten: userData.map((r) => ({
        schluessel: r.getString("key"),
        wert: r.get("value"),
        erstellt: r.getString("created"),
        geaendert: r.getString("updated"),
      })),
    });
  },
  $apis.requireAuth("users"),
);

// ---------------------------------------------------------------- 4. Status für die Überwachung
// Öffentlich, verrät aber nur ja/nein – keine Nutzerdaten. Wird von .github/workflows/server-check.yml
// alle 30 Minuten abgefragt.
//   backupOk:     tägliches PocketBase-Backup jünger als 30 Stunden (null = Server ist neu, noch keins fällig)
//   backupCopyOk: Kopie auf dem USB-Stick jünger als 30 Stunden (null = nicht eingerichtet), siehe scripts/backup-kopie.sh
routerAdd("GET", "/api/semih/status", (e) => {
  const MAX_AGE_HOURS = 30;
  const now = Date.now() / 1000;
  const fresh = (unixSeconds) => unixSeconds > 0 && (now - unixSeconds) / 3600 < MAX_AGE_HOURS;

  // Neuestes Backup (lokal oder S3 – je nach Einstellung im Admin-Bereich)
  let newestBackup = 0;
  try {
    const fsys = $app.newBackupsFilesystem();
    try {
      for (const file of fsys.list("")) {
        newestBackup = Math.max(newestBackup, file.modTime.unix());
      }
    } finally {
      fsys.close();
    }
  } catch (err) {
    $app.logger().warn("Status: Backups nicht lesbar", "error", String(err));
  }

  // Ohne Backup: Ist der Server erst seit Kurzem installiert? Dann ist noch keins fällig.
  let backupOk = fresh(newestBackup);
  if (newestBackup === 0) {
    try {
      const row = new DynamicModel({ applied: 0 });
      $app
        .db()
        .newQuery("SELECT applied FROM _migrations WHERE file = {:file}")
        .bind({ file: "1797811200_semihstudio_init.js" })
        .one(row);
      if (fresh(row.applied / 1000000)) backupOk = null;
    } catch (_) {}
  }

  // Kopie auf dem USB-Stick: scripts/backup-kopie.sh legt nach jedem erfolgreichen Lauf diese Datei neu an
  let backupCopyOk = null;
  try {
    backupCopyOk = fresh($os.stat($app.dataDir() + "/.semih-backup-copy").modTime().unix());
  } catch (_) {
    /* nicht eingerichtet */
  }

  return e.json(200, { status: "ok", backupOk, backupCopyOk });
});
