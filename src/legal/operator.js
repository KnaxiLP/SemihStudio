// ============================================================================
//  BETREIBERANGABEN – BITTE AUSFÜLLEN (siehe RECHTLICHES.md)
//  Diese Angaben erscheinen im Impressum, in der Datenschutzerklärung und in
//  den Nutzungsbedingungen. Alles in [eckigen Klammern] muss ersetzt werden.
// ============================================================================

export const OPERATOR = {
  // Vor- und Nachname (bei einem Gewerbe zusätzlich der Firmen-/Geschäftsname)
  name: '[Vor- und Nachname]',
  // Ladungsfähige Anschrift – kein Postfach
  street: '[Straße und Hausnummer]',
  city: '[PLZ und Ort]',
  country: 'Deutschland',
  // E-Mail-Adresse, unter der du schnell erreichbar bist
  email: '[E-Mail-Adresse]',
  // Telefonnummer (optional, leer lassen wenn nicht gewünscht)
  phone: '',
  // Umsatzsteuer-ID (nur falls vorhanden, sonst leer lassen)
  vatId: '',
};

// Dienstleister, die Daten im Auftrag verarbeiten (in der Datenschutzerklärung genannt)
export const PROCESSORS = {
  // Anbieter für den Versand von E-Mails (Bestätigung, Passwort vergessen, Anmelde-Warnung)
  email: '[E-Mail-Versanddienst mit Firmenname und Anschrift, z. B. Brevo (Sendinblue SAS, 106 boulevard Haussmann, 75008 Paris, Frankreich)]',
};

// Zuständige Datenschutz-Aufsichtsbehörde (die deines Bundeslandes), z. B.
// "Landesbeauftragte für Datenschutz und Informationsfreiheit Nordrhein-Westfalen"
export const SUPERVISORY_AUTHORITY = '[Datenschutz-Aufsichtsbehörde deines Bundeslandes]';

// Version der Rechtstexte. MUSS mit TERMS_VERSION in server/pb_hooks/semih_config.js übereinstimmen.
// Bei inhaltlichen Änderungen an Nutzungsbedingungen/Datenschutzerklärung hier UND dort das Datum
// erhöhen – angemeldete Nutzer werden dann gebeten, erneut zuzustimmen.
export const LEGAL_VERSION = '2026-12-21';
export const LEGAL_DATE = '21. Dezember 2026';

/** true, solange noch Platzhalter in [eckigen Klammern] stehen. */
export function hasPlaceholders() {
  const values = [...Object.values(OPERATOR), ...Object.values(PROCESSORS), SUPERVISORY_AUTHORITY];
  return values.some((v) => /\[[^\]]+\]/.test(v));
}
