/// <reference path="../pb_data/types.d.ts" />

// SemihStudio – Rollen und Freischaltung
//
// - users.approved: Erst freigeschaltete Konten gehören zum Team und sehen die Aufträge. Neue Konten schaltet
//                   die Teamleitung (oder der Admin) frei, nachdem die E-Mail-Adresse bestätigt ist.
// - users.role:     "lead" = Teamleitung (schaltet frei, nimmt Leute aus dem Team, lädt ein, darf alle
//                   Aufträge löschen). Leer = normales Mitglied. Der Admin (Betreiber) wird wie bisher über
//                   sein Admin-Konto auf dem Server erkannt (semih_lib.js) und darf alles.
// - Beide Felder kann man nicht selbst ändern (Hooks in semihstudio.pb.js).
// - Alle Konten, die schon bestätigt sind, werden beim Update freigeschaltet – es ändert sich für sie nichts.
// - Regeln der Aufträge: Team = bestätigt UND freigeschaltet; löschen darf außerdem die Teamleitung.

const OLD_TEAM = "@request.auth.id != '' && @request.auth.verified = true";
const NEW_TEAM = "@request.auth.id != '' && @request.auth.verified = true && @request.auth.approved = true";
const IS_ADMIN = "@collection._superusers.email ?= @request.auth.email";
const OLD_MANAGER = IS_ADMIN;
const NEW_MANAGER = `@request.auth.role = 'lead' || ${IS_ADMIN}`;

/** Regeln der drei Auftrags-Collections umstellen (hin oder zurück). */
function switchRules(app, fromTeam, toTeam, fromManager, toManager) {
  for (const name of ["orders", "order_tasks", "order_files"]) {
    const collection = app.findCollectionByNameOrId(name);
    for (const key of ["listRule", "viewRule", "createRule", "updateRule", "deleteRule"]) {
      const rule = collection[key];
      if (rule === null || rule === undefined) continue;
      collection[key] = rule
        .split(fromTeam)
        .join(toTeam)
        .split(`created_by = @request.auth.id || ${fromManager})`)
        .join(`created_by = @request.auth.id || ${toManager})`);
    }
    app.save(collection);
  }
}

migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  users.fields.add(new BoolField({ name: "approved" }));
  users.fields.add(new SelectField({ name: "role", maxSelect: 1, values: ["lead"] }));
  app.save(users);

  // Wer schon bestätigt ist, bleibt im Team
  for (const user of app.findRecordsByFilter("users", "verified = true", "", 0, 0)) {
    user.set("approved", true);
    app.save(user);
  }

  switchRules(app, OLD_TEAM, NEW_TEAM, OLD_MANAGER, NEW_MANAGER);
}, (app) => {
  switchRules(app, NEW_TEAM, OLD_TEAM, NEW_MANAGER, OLD_MANAGER);

  const users = app.findCollectionByNameOrId("users");
  users.fields.removeByName("approved");
  users.fields.removeByName("role");
  app.save(users);
});
