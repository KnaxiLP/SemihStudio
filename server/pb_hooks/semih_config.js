// Gemeinsame Einstellungen für die Server-Hooks.
// (Wird in den Hooks per require() geladen – PocketBase führt jeden Hook isoliert aus.)

module.exports = {
  // Version der Nutzungsbedingungen/Datenschutzerklärung, der bei der Registrierung zugestimmt wird.
  // MUSS mit LEGAL_VERSION in src/legal/operator.js übereinstimmen.
  // Nur erhöhen, wenn Nutzer neu zustimmen müssen (siehe RECHTLICHES.md, Punkt 10) – dann hier UND dort.
  TERMS_VERSION: "2026-12-22-2",

  // Privater Modus: Konten nur mit Einladungscode (für das eingeladene Team).
  // Der Code steht in der Datenbank (semih_settings, in der App unter Konto -> Admin-Bereich erneuerbar);
  // Startwert aus /etc/semihstudio/semihstudio.env (SEMIH_INVITE_CODE=...), siehe semih_lib.js.
  // MUSS mit PRIVATE_MODE in src/legal/operator.js übereinstimmen – siehe RECHTLICHES.md.
  PRIVATE_MODE: true,
};
