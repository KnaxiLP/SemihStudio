// ============================================================================
//  BETREIBERANGABEN – BITTE AUSFÜLLEN (siehe RECHTLICHES.md)
//  Diese Angaben erscheinen in der Datenschutzerklärung, den Nutzungsbedingungen
//  und (nur im öffentlichen Modus) im Impressum.
//  Alles in [eckigen Klammern] muss ersetzt werden.
// ============================================================================

// Privater Modus (true): SemihStudio ist ein privates, kostenloses Projekt – betrieben für einen Freund und
// sein Team. Konten gibt es nur mit Einladungscode. Dann ist KEIN Impressum nötig und keine Anschrift.
//
// Öffentlicher Modus (false): Jeder kann sich registrieren. Dann ist ein Impressum mit Anschrift
// PFLICHT. Spätestens auf false stellen (und Anschrift eintragen), sobald Geld, Werbung,
// ein Gewerbe oder offene Registrierung ins Spiel kommen – siehe RECHTLICHES.md.
//
// MUSS mit PRIVATE_MODE in server/pb_hooks/semih_config.js übereinstimmen.
export const PRIVATE_MODE = true;

export const OPERATOR = {
  // Name des Betreibers.
  // - Privater Modus: freiwillig. Leer lassen ('') oder nur den Vornamen eintragen. Ohne Namen steht in
  //   den Rechtstexten „der private Betreiber von SemihStudio“ (siehe RECHTLICHES.md).
  // - Öffentlicher Modus: PFLICHT, Vor- und Nachname (bei einem Gewerbe zusätzlich der Firmenname).
  name: '',
  // Anschrift: nur im öffentlichen Modus nötig (dann ladungsfähig, kein Postfach)
  street: '',
  city: '',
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
  // Anbieter für den Versand von E-Mails (Bestätigung, Passwort vergessen, Anmelde-Warnung).
  // Eingerichtet ist das Postfach der Domain bei Strato – Auftragsverarbeitungsvertrag im Strato Kunden-Login
  // abschließen (Kontoinformation -> Auftragsverarbeitung), siehe RECHTLICHES.md Punkt 4.
  email: 'STRATO GmbH, Otto-Ostrowski-Straße 7, 10249 Berlin, Deutschland',
};

// Zuständige Datenschutz-Aufsichtsbehörde (die deines Bundeslandes), z. B.
// "Landesbeauftragte für Datenschutz und Informationsfreiheit Nordrhein-Westfalen"
export const SUPERVISORY_AUTHORITY = '[Datenschutz-Aufsichtsbehörde deines Bundeslandes]';

// LEGAL_DATE: „Stand“ der Texte – bei JEDER Änderung an Datenschutzerklärung/Nutzungsbedingungen anpassen.
// LEGAL_VERSION: Version, der Nutzer zustimmen. Nur erhöhen, wenn sich die Nutzungsbedingungen ändern oder
// vorhandene Daten für neue Zwecke genutzt werden – dann werden alle gebeten, erneut zuzustimmen.
// MUSS mit TERMS_VERSION in server/pb_hooks/semih_config.js übereinstimmen, und der Server muss
// gleichzeitig aktualisiert werden (sonst schlägt die Registrierung fehl) – siehe RECHTLICHES.md, Punkt 10.
export const LEGAL_VERSION = '2026-12-22-2';
export const LEGAL_DATE = '22. Dezember 2026';

/** true, solange noch Platzhalter in [eckigen Klammern] stehen (oder im öffentlichen Modus Name/Anschrift fehlen). */
export function hasPlaceholders() {
  const values = [...Object.values(OPERATOR), ...Object.values(PROCESSORS), SUPERVISORY_AUTHORITY];
  const missingPublicInfo =
    !PRIVATE_MODE && (!OPERATOR.name.trim() || !OPERATOR.street.trim() || !OPERATOR.city.trim());
  return missingPublicInfo || values.some((v) => /\[[^\]]+\]/.test(v));
}
