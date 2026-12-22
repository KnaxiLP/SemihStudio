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
// 5. Konto: „Admin?“-Kennzeichen, auf allen Geräten abmelden, Hinweis an die alte Adresse bei E-Mail-Änderung.
// 6. Admin-Bereich in der App: Einladungscode anzeigen/erneuern, Konten ansehen/löschen.
// 7. Team für die Aufträge: GET /api/semih/team liefert die Mitglieder (nur ID + Anzeigename).
//    Die Aufträge selbst liegen in orders / order_tasks / order_files (Regeln in der Migration).
//
// Hilfsfunktionen (Einladungscode, Admin-Prüfung) stehen in semih_lib.js.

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

    // Privater Modus: Konten nur für Eingeladene. Der Code steht in der Datenbank (semih_settings) und
    // kann von Admins in der App erneuert werden; der Startwert kommt aus SEMIH_INVITE_CODE
    // (Datei /etc/semihstudio/semihstudio.env).
    if (cfg.PRIVATE_MODE) {
      const lib = require(`${__hooks}/semih_lib.js`);
      const expected = lib.normalizeCode(lib.getInviteCode());
      const given = lib.normalizeCode(e.requestInfo().body["invite_code"]);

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
    // Aufträge gehören dem Team – im Export steht, was dieses Konto angelegt hat
    const byUser = (col, sort) => {
      try {
        return $app.findRecordsByFilter(col, "created_by = {:uid}", sort, 0, 0, { uid: user.id });
      } catch (_) {
        return []; // Collection gibt es (noch) nicht
      }
    };
    const orders = byUser("orders", "created");
    const tasks = byUser("order_tasks", "created");
    const files = byUser("order_files", "created");

    return e.json(200, {
      app: "SemihStudio",
      exportiert_am: new DateTime().string(),
      konto: {
        id: user.id,
        email: user.email(),
        name: user.getString("name"),
        profilbild: user.getString("avatar"),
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
      auftraege_von_dir_angelegt: orders.map((r) => ({
        id: r.id,
        titel: r.getString("title"),
        beschreibung: r.getString("description"),
        status: r.getString("status"),
        faellig: r.getString("due"),
        kunde: r.getString("customer_name"),
        kunde_kontakt: r.getString("customer_contact"),
        preis_cent: r.getInt("price_cents"),
        bezahlt: r.getBool("paid"),
        bezahlt_am: r.getString("paid_at"),
        erstellt: r.getString("created"),
        geaendert: r.getString("updated"),
      })),
      checkliste_von_dir_angelegt: tasks.map((r) => ({
        auftrag: r.getString("order"),
        text: r.getString("text"),
        erledigt: r.getBool("done"),
        erstellt: r.getString("created"),
      })),
      dateien_von_dir_angehaengt: files.map((r) => ({
        auftrag: r.getString("order"),
        name: r.getString("name"),
        groesse_bytes: r.getInt("size"),
        typ: r.getString("mime"),
        geraet: r.getString("device_kind"),
        erstellt: r.getString("created"),
        hinweis: "Die Datei selbst liegt nur auf deinem Gerät, nicht auf dem Server.",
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

  // apiVersion: Welche Funktionen dieser Server kann (die App blendet Neues aus, solange der Server älter ist).
  //   2 = Konto-Funktionen (E-Mail ändern, überall abmelden, Admin-Bereich)
  //   3 = Aufträge im Team
  return e.json(200, { status: "ok", apiVersion: 3, backupOk, backupCopyOk });
});

// ---------------------------------------------------------------- 5. Konto
// Die App erfährt bei jeder Anmeldung, ob das Konto Admin-Rechte hat (nur für die Anzeige –
// die Admin-Schnittstellen prüfen das bei jeder Anfrage selbst).
onRecordEnrich((e) => {
  const auth = e.requestInfo?.auth;
  if (auth && auth.collection().name === "users" && auth.id === e.record.id) {
    const lib = require(`${__hooks}/semih_lib.js`);
    e.record.withCustomData(true);
    e.record.set("is_admin", lib.isAppAdmin(auth));
  }
  e.next();
}, "users");

// Bei der Anmeldung selbst gibt es noch kein requestInfo.auth -> dort direkt am Datensatz prüfen
onRecordAuthRequest((e) => {
  const lib = require(`${__hooks}/semih_lib.js`);
  e.record.withCustomData(true);
  e.record.set("is_admin", lib.isAppAdmin(e.record));
  e.next();
}, "users");

// Auf allen Geräten abmelden: macht alle bisherigen Anmeldungen ungültig.
// Das aktuelle Gerät bekommt direkt eine neue Anmeldung zurück und bleibt angemeldet.
routerAdd(
  "POST",
  "/api/semih/logout-all",
  (e) => {
    const user = $app.findRecordById("users", e.auth.id);
    user.refreshTokenKey();
    $app.save(user);
    return e.json(200, { token: user.newAuthToken() });
  },
  $apis.requireAuth("users"),
);

// E-Mail-Adresse geändert -> kurze Info an die ALTE Adresse (falls jemand Fremdes das war)
onRecordConfirmEmailChangeRequest((e) => {
  const oldEmail = e.record.email();
  e.next();
  try {
    const meta = $app.settings().meta;
    $app.newMailClient().send(
      new MailerMessage({
        from: { address: meta.senderAddress, name: meta.senderName },
        to: [{ address: oldEmail }],
        subject: `Deine E-Mail-Adresse bei ${meta.appName} wurde geändert`,
        html:
          "<p>Hallo,</p>" +
          `<p>die E-Mail-Adresse deines ${meta.appName}-Kontos wurde gerade geändert. ` +
          "Diese Adresse ist nicht mehr mit dem Konto verbunden.</p>" +
          "<p><strong>Warst du das nicht?</strong> Dann antworte bitte sofort auf diese E-Mail bzw. " +
          "melde dich beim Betreiber.</p>" +
          `<p>Viele Grüße<br/>${meta.appName}</p>`,
      }),
    );
  } catch (err) {
    $app.logger().warn("Hinweis an alte E-Mail-Adresse nicht gesendet", "error", String(err));
  }
}, "users");

// ---------------------------------------------------------------- 6. Admin-Bereich in der App
// Admin = bestätigtes Konto mit derselben E-Mail-Adresse wie ein Admin-Konto des Servers (semih_lib.js).

// Übersicht: Einladungscode + alle Konten (nur das Nötigste, keine Inhalte)
routerAdd(
  "GET",
  "/api/semih/admin/overview",
  (e) => {
    const lib = require(`${__hooks}/semih_lib.js`);
    lib.requireAppAdmin(e);

    const users = $app.findRecordsByFilter("users", "id != ''", "created", 0, 0);
    return e.json(200, {
      inviteCode: lib.getInviteCode(),
      users: users.map((u) => ({
        id: u.id,
        email: u.email(),
        name: u.getString("name"),
        verified: u.verified(),
        created: u.getString("created"),
        admin: lib.isAppAdmin(u),
      })),
    });
  },
  $apis.requireAuth("users"),
);

// Neuen Einladungscode erzeugen (der alte gilt dann nicht mehr; bestehende Konten bleiben)
routerAdd(
  "POST",
  "/api/semih/admin/invite-code",
  (e) => {
    const lib = require(`${__hooks}/semih_lib.js`);
    lib.requireAppAdmin(e);
    const code = lib.setInviteCode(lib.generateCode());
    $app.logger().info("Einladungscode erneuert", "admin", e.auth.id);
    return e.json(200, { inviteCode: code });
  },
  $apis.requireAuth("users"),
);

// Fremdes Konto löschen (z. B. wenn der Code in falsche Hände geraten ist). Eigene und Admin-Konten nicht.
routerAdd(
  "DELETE",
  "/api/semih/admin/users/{id}",
  (e) => {
    const lib = require(`${__hooks}/semih_lib.js`);
    lib.requireAppAdmin(e);

    const id = e.request.pathValue("id");
    let user;
    try {
      user = $app.findRecordById("users", id);
    } catch (_) {
      throw new NotFoundError("Dieses Konto gibt es nicht (mehr).");
    }
    if (user.id === e.auth.id) {
      throw new BadRequestError("Dein eigenes Konto löschst du unter „Konto“.");
    }
    if (lib.isAppAdmin(user)) {
      throw new BadRequestError("Admin-Konten kann man hier nicht löschen.");
    }
    $app.delete(user); // Notizen, App-Daten und Dateieinträge werden mitgelöscht; Aufträge bleiben dem Team
    $app.logger().info("Konto von Admin gelöscht", "admin", e.auth.id, "user", id);
    return e.noContent(204);
  },
  $apis.requireAuth("users"),
);

// ---------------------------------------------------------------- 7. Team
// Alle Konten mit bestätigter E-Mail-Adresse bilden das Team (Registrierung geht nur mit Einladung).
// Für Zuweisungen und „liegt auf dem Handy von …“ braucht die App nur ID und Anzeigenamen –
// keine E-Mail-Adressen und keine Profilbilder anderer.
routerAdd(
  "GET",
  "/api/semih/team",
  (e) => {
    const lib = require(`${__hooks}/semih_lib.js`);
    if (!e.auth.verified()) {
      throw new ForbiddenError("Bitte bestätige zuerst deine E-Mail-Adresse.");
    }
    const users = $app.findRecordsByFilter("users", "verified = true", "created", 0, 0);
    return e.json(200, { members: users.map((u) => ({ id: u.id, name: lib.teamName(u) })) });
  },
  $apis.requireAuth("users"),
);
