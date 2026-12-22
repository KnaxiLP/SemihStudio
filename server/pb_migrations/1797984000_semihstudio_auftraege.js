/// <reference path="../pb_data/types.d.ts" />

// SemihStudio – Aufträge im Team
//
// Alle Konten mit bestätigter E-Mail-Adresse bilden zusammen das Team. Jedes Team-Mitglied sieht und
// bearbeitet alle Aufträge. Löschen darf ein Auftrag nur, wer ihn angelegt hat, oder ein Admin
// (bestätigtes Konto mit derselben E-Mail-Adresse wie ein Superuser, siehe semih_lib.js).
//
// - orders:       Aufträge (Status, Fälligkeit, Kunde, Preis, zugewiesene Person)
// - order_tasks:  Checkliste je Auftrag
// - order_files:  Angehängte Dateien – nur der Eintrag! Die Datei selbst bleibt auf dem Gerät, auf dem sie
//                 angehängt wurde (die App zeigt „liegt auf dem Handy von …“). Hochladen kann später dazukommen.
//
// Wird ein Konto gelöscht, bleiben die Aufträge erhalten (sie gehören dem Team), nur der Verweis auf die
// Person wird geleert. Dateieinträge des Kontos verschwinden mit (die Dateien liegen auf seinen Geräten).

migrate((app) => {
  const users = app.findCollectionByNameOrId("users");

  const TEAM = "@request.auth.id != '' && @request.auth.verified = true";
  const IS_ADMIN = "@collection._superusers.email ?= @request.auth.email";
  const SETS_SELF = "@request.body.created_by = @request.auth.id";
  const KEEPS_CREATOR = "(@request.body.created_by:isset = false || @request.body.created_by = created_by)";

  const person = (name, cascadeDelete = false) => ({
    name,
    type: "relation",
    required: false,
    maxSelect: 1,
    collectionId: users.id,
    cascadeDelete,
  });
  const timestamps = [
    { name: "created", type: "autodate", onCreate: true, onUpdate: false },
    { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
  ];

  // ---------------------------------------------------------------- orders
  const orders = new Collection({
    type: "base",
    name: "orders",
    listRule: TEAM,
    viewRule: TEAM,
    createRule: `${TEAM} && ${SETS_SELF}`,
    updateRule: `${TEAM} && ${KEEPS_CREATOR}`,
    deleteRule: `${TEAM} && (created_by = @request.auth.id || ${IS_ADMIN})`,
    fields: [
      { name: "title", type: "text", required: true, max: 200 },
      { name: "description", type: "text", max: 10000 },
      {
        name: "status",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["neu", "in_arbeit", "wartet", "fertig", "abgesagt"],
      },
      { name: "due", type: "date" },
      { name: "customer_name", type: "text", max: 200 },
      { name: "customer_contact", type: "text", max: 500 },
      // Preis in Cent (ganze Zahl, damit beim Rechnen keine Rundungsfehler entstehen)
      { name: "price_cents", type: "number", onlyInt: true, min: 0, max: 100000000 },
      { name: "paid", type: "bool" },
      { name: "paid_at", type: "date" },
      person("assignee"),
      person("created_by"),
      ...timestamps,
    ],
    indexes: [
      "CREATE INDEX idx_orders_created ON orders (created)",
      "CREATE INDEX idx_orders_status ON orders (status)",
    ],
  });
  app.save(orders);

  // ---------------------------------------------------------------- order_tasks
  const tasks = new Collection({
    type: "base",
    name: "order_tasks",
    listRule: TEAM,
    viewRule: TEAM,
    createRule: `${TEAM} && ${SETS_SELF}`,
    updateRule: `${TEAM} && ${KEEPS_CREATOR} && (@request.body.order:isset = false || @request.body.order = order)`,
    deleteRule: TEAM,
    fields: [
      { name: "order", type: "relation", required: true, maxSelect: 1, collectionId: orders.id, cascadeDelete: true },
      { name: "text", type: "text", required: true, max: 500 },
      { name: "done", type: "bool" },
      { name: "position", type: "number" },
      person("created_by"),
      ...timestamps,
    ],
    indexes: ["CREATE INDEX idx_order_tasks_order ON order_tasks (`order`)"],
  });
  app.save(tasks);

  // ---------------------------------------------------------------- order_files
  const files = new Collection({
    type: "base",
    name: "order_files",
    listRule: TEAM,
    viewRule: TEAM,
    createRule: `${TEAM} && ${SETS_SELF}`,
    updateRule: null, // Einträge werden nicht geändert, nur angelegt und gelöscht
    deleteRule: `${TEAM} && (created_by = @request.auth.id || ${IS_ADMIN})`,
    fields: [
      { name: "order", type: "relation", required: true, maxSelect: 1, collectionId: orders.id, cascadeDelete: true },
      { name: "name", type: "text", required: true, max: 255 },
      { name: "size", type: "number", onlyInt: true, min: 0 },
      { name: "mime", type: "text", max: 150 },
      // Zufällige Kennung des Geräts, auf dem die Datei liegt, und welche Art Gerät das ist
      { name: "device", type: "text", required: true, max: 40, pattern: "^[a-z0-9]+$" },
      {
        name: "device_kind",
        type: "select",
        maxSelect: 1,
        values: ["handy", "pc", "browser_handy", "browser_pc"],
      },
      person("created_by", true),
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
    ],
    indexes: ["CREATE INDEX idx_order_files_order ON order_files (`order`)"],
  });
  app.save(files);
}, (app) => {
  for (const name of ["order_files", "order_tasks", "orders"]) {
    try {
      app.delete(app.findCollectionByNameOrId(name));
    } catch (_) {}
  }
});
