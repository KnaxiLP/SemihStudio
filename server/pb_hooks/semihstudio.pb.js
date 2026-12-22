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
// 6. Verwaltung in der App – zwei Rollen:
//    - Admin (der Betreiber, macht die Technik): darf alles, auch Konten löschen und die Teamleitung bestimmen.
//    - Teamleitung (users.role = "lead"): schaltet neue Konten frei, nimmt Leute aus dem Team, lädt ein.
//    Neue Konten müssen nach der E-Mail-Bestätigung freigeschaltet werden (users.approved); die Teamleitung
//    bekommt dazu eine E-Mail.
// 7. Team für die Aufträge: GET /api/semih/team liefert die Mitglieder (nur ID + Anzeigename).
//    Die Aufträge selbst liegen in orders / order_tasks / order_files (Regeln in den Migrationen).
//
// Hilfsfunktionen (Einladungscode, Rollen, E-Mails) stehen in semih_lib.js.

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

    // Freischaltung und Rolle vergibt nur die Teamleitung bzw. der Admin
    e.record.set("approved", false);
    e.record.set("role", "");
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

    // Freischaltung und Rolle kann man nicht selbst ändern (nur über die Verwaltung, siehe 6.)
    e.record.set("approved", original.getBool("approved"));
    e.record.set("role", original.getString("role"));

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
        im_team_freigeschaltet: user.getBool("approved"),
        rolle: user.getString("role") === "lead" ? "Teamleitung" : "Mitglied",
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
  //   4 = Teamleitung + Freischaltung neuer Konten
  return e.json(200, { status: "ok", apiVersion: 4, backupOk, backupCopyOk });
});

// ---------------------------------------------------------------- 5. Konto
// Die App erfährt bei jeder Anmeldung, ob das Konto Admin-Rechte hat (nur für die Anzeige –
// die Admin-Schnittstellen prüfen das bei jeder Anfrage selbst). Rolle und Freischaltung stehen
// direkt im Konto (role, approved).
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

// ---------------------------------------------------------------- 6. Verwaltung (Admin + Teamleitung)
// Admin = bestätigtes Konto mit derselben E-Mail-Adresse wie ein Admin-Konto des Servers (semih_lib.js).
// Teamleitung = freigeschaltetes Konto mit role = "lead" (vergibt der Admin).

// E-Mail bestätigt -> Teamleitung + Admin bekommen Bescheid, dass jemand auf die Freischaltung wartet.
// Admins (Betreiber) werden direkt freigeschaltet.
onRecordConfirmVerificationRequest((e) => {
  e.next();
  const lib = require(`${__hooks}/semih_lib.js`);
  try {
    const user = $app.findRecordById("users", e.record.id);
    if (!user.verified() || user.getBool("approved")) return;

    if (lib.isAppAdmin(user)) {
      user.set("approved", true);
      $app.save(user);
      return;
    }

    const who = `<strong>${lib.escHtml(lib.teamName(user))}</strong> (${lib.escHtml(user.email())})`;
    for (const manager of lib.teamManagers()) {
      lib.sendMail(
        manager.email(),
        "Neues Konto wartet auf Freischaltung",
        [
          `${who} hat sich registriert und die E-Mail-Adresse bestätigt.`,
          "Kennst du die Person? Dann schalte sie in der App frei – erst dann sieht sie die Aufträge. " +
            "Kennst du sie nicht, lehne das Konto ab und erzeuge unter „Einladen“ einen neuen Code.",
        ],
        { path: "/#/admin?tab=team", label: "Zur Freischaltung" },
      );
    }
  } catch (err) {
    $app.logger().warn("Freischaltung: Benachrichtigung fehlgeschlagen", "error", String(err));
  }
}, "users");

// Übersicht: Einladungscode + alle Konten (nur das Nötigste, keine Inhalte)
routerAdd(
  "GET",
  "/api/semih/admin/overview",
  (e) => {
    const lib = require(`${__hooks}/semih_lib.js`);
    lib.requireTeamManager(e);

    const users = $app.findRecordsByFilter("users", "id != ''", "created", 0, 0);
    return e.json(200, {
      inviteCode: lib.getInviteCode(),
      users: users.map((u) => ({
        id: u.id,
        email: u.email(),
        name: u.getString("name"),
        verified: u.verified(),
        approved: u.getBool("approved"),
        role: u.getString("role"),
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
    lib.requireTeamManager(e);
    const code = lib.setInviteCode(lib.generateCode());
    $app.logger().info("Einladungscode erneuert", "by", e.auth.id);
    return e.json(200, { inviteCode: code });
  },
  $apis.requireAuth("users"),
);

// Konto freischalten (nach der E-Mail-Bestätigung) -> gehört zum Team, sieht alle Aufträge
routerAdd(
  "POST",
  "/api/semih/admin/users/{id}/approve",
  (e) => {
    const lib = require(`${__hooks}/semih_lib.js`);
    lib.requireTeamManager(e);
    const user = lib.findUserOr404(e.request.pathValue("id"));
    if (!user.verified()) {
      throw new BadRequestError("Die Person muss zuerst ihre E-Mail-Adresse bestätigen.");
    }
    if (!user.getBool("approved")) {
      user.set("approved", true);
      $app.save(user);
      $app.logger().info("Konto freigeschaltet", "by", e.auth.id, "user", user.id);
      lib.sendMail(
        user.email(),
        "Du bist freigeschaltet",
        ["Du gehörst jetzt zum Team und siehst in der App alle Aufträge."],
        { path: "/#/", label: "App öffnen" },
      );
    }
    return e.json(200, { approved: true });
  },
  $apis.requireAuth("users"),
);

// Aus dem Team nehmen: Konto bleibt, sieht aber keine Aufträge mehr (bis zur erneuten Freischaltung)
routerAdd(
  "POST",
  "/api/semih/admin/users/{id}/remove",
  (e) => {
    const lib = require(`${__hooks}/semih_lib.js`);
    lib.requireTeamManager(e);
    const user = lib.findUserOr404(e.request.pathValue("id"));
    if (user.id === e.auth.id) {
      throw new BadRequestError("Dich selbst kannst du nicht aus dem Team nehmen.");
    }
    if (lib.isAppAdmin(user)) {
      throw new BadRequestError("Den Admin kann man nicht aus dem Team nehmen.");
    }
    if (user.getString("role") === "lead" && !lib.isAppAdmin(e.auth)) {
      throw new ForbiddenError("Die Teamleitung kann nur der Admin ändern.");
    }
    user.set("approved", false);
    user.set("role", "");
    $app.save(user);
    $app.logger().info("Aus dem Team genommen", "by", e.auth.id, "user", user.id);
    return e.json(200, { approved: false });
  },
  $apis.requireAuth("users"),
);

// Teamleitung vergeben oder wegnehmen – nur der Admin
routerAdd(
  "POST",
  "/api/semih/admin/users/{id}/role",
  (e) => {
    const lib = require(`${__hooks}/semih_lib.js`);
    lib.requireAppAdmin(e);
    const user = lib.findUserOr404(e.request.pathValue("id"));
    const lead = e.requestInfo().body["lead"] === true;
    if (lib.isAppAdmin(user)) {
      throw new BadRequestError("Der Admin darf ohnehin alles – dafür braucht es keine Teamleitung.");
    }
    if (lead && !lib.isTeamMember(user)) {
      throw new BadRequestError("Teamleitung kann nur werden, wer schon im Team freigeschaltet ist.");
    }
    user.set("role", lead ? "lead" : "");
    $app.save(user);
    $app.logger().info(lead ? "Teamleitung vergeben" : "Teamleitung entzogen", "by", e.auth.id, "user", user.id);
    return e.json(200, { role: user.getString("role") });
  },
  $apis.requireAuth("users"),
);

// Konto löschen. Admin: alle außer sich selbst und anderen Admins. Teamleitung: nur Konten, die (noch)
// nicht im Team sind – also Anmeldungen ablehnen.
routerAdd(
  "DELETE",
  "/api/semih/admin/users/{id}",
  (e) => {
    const lib = require(`${__hooks}/semih_lib.js`);
    lib.requireTeamManager(e);
    const user = lib.findUserOr404(e.request.pathValue("id"));
    if (user.id === e.auth.id) {
      throw new BadRequestError("Dein eigenes Konto löschst du unter „Konto“.");
    }
    if (lib.isAppAdmin(user)) {
      throw new BadRequestError("Admin-Konten kann man hier nicht löschen.");
    }
    if (!lib.isAppAdmin(e.auth) && user.getBool("approved")) {
      throw new ForbiddenError(
        "Konten im Team kann nur der Admin löschen. Du kannst die Person aus dem Team nehmen.",
      );
    }
    $app.delete(user); // Notizen, App-Daten und Dateieinträge werden mitgelöscht; Aufträge bleiben dem Team
    $app.logger().info("Konto gelöscht", "by", e.auth.id, "user", user.id);
    return e.noContent(204);
  },
  $apis.requireAuth("users"),
);

// ---------------------------------------------------------------- 7. Team
// Alle bestätigten und freigeschalteten Konten bilden das Team (Registrierung geht nur mit Einladung).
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
    if (!lib.isTeamMember(e.auth)) {
      throw new ForbiddenError("Du bist noch nicht im Team freigeschaltet.");
    }
    const users = $app.findRecordsByFilter("users", "verified = true && approved = true", "created", 0, 0);
    return e.json(200, {
      members: users.map((u) => ({ id: u.id, name: lib.teamName(u), lead: u.getString("role") === "lead" })),
    });
  },
  $apis.requireAuth("users"),
);
