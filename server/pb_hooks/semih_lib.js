// Gemeinsame Hilfsfunktionen für die Server-Hooks (per require() geladen, kein eigener Hook).

const INVITE_KEY = "invite_code";
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // ohne 0/O und 1/I – leichter abzutippen

/** Groß-/Kleinschreibung, Leerzeichen und Bindestriche spielen bei Codes keine Rolle. */
function normalizeCode(value) {
  return String(value ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** Neuer zufälliger Code im Format XXXX-XXXX-XXXX. */
function generateCode() {
  const raw = $security.randomStringWithAlphabet(12, CODE_ALPHABET);
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

function findSetting(key) {
  try {
    return $app.findFirstRecordByData("semih_settings", "key", key);
  } catch (_) {
    return null;
  }
}

/**
 * Aktueller Einladungscode ("" = keine Registrierung möglich).
 * Er steht in der Datenbank (Collection semih_settings), damit Admins ihn in der App erneuern können.
 * Beim ersten Aufruf wird er aus SEMIH_INVITE_CODE (/etc/semihstudio/semihstudio.env) übernommen.
 */
function getInviteCode() {
  const record = findSetting(INVITE_KEY);
  if (record) return record.getString("value");

  const fromEnv = String($os.getenv("SEMIH_INVITE_CODE") ?? "").trim();
  if (fromEnv === "") return "";
  try {
    setInviteCode(fromEnv);
  } catch (err) {
    // z. B. Collection fehlt (Migration noch nicht gelaufen) – dann direkt den Wert aus der Umgebung nehmen
    $app.logger().warn("Einladungscode konnte nicht gespeichert werden", "error", String(err));
  }
  return fromEnv;
}

function setInviteCode(code) {
  let record = findSetting(INVITE_KEY);
  if (!record) {
    record = new Record($app.findCollectionByNameOrId("semih_settings"));
    record.set("key", INVITE_KEY);
  }
  record.set("value", code);
  $app.save(record);
  return code;
}

/**
 * Admin in der App ist, wer mit bestätigter E-Mail-Adresse angemeldet ist und unter derselben Adresse
 * ein Admin-Konto (Superuser) des Servers hat. So muss nichts extra eingestellt werden, und niemand kann
 * sich über die App selbst zum Admin machen.
 */
function isAppAdmin(user) {
  if (!user || user.collection().name !== "users" || !user.verified()) return false;
  try {
    // Genau gleich geschrieben – so prüfen es auch die Regeln der Aufträge (Migration „auftraege“)
    return $app.findAuthRecordByEmail("_superusers", user.email()).email() === user.email();
  } catch (_) {
    return false;
  }
}

/** Name, unter dem das Team jemanden sieht: Anzeigename, sonst der Teil der E-Mail-Adresse vor dem @. */
function teamName(user) {
  const name = user.getString("name").trim();
  return name !== "" ? name : user.email().split("@")[0];
}

/** Bricht mit 403 ab, wenn der angemeldete Nutzer kein Admin ist. */
function requireAppAdmin(e) {
  if (!isAppAdmin(e.auth)) {
    throw new ForbiddenError("Das dürfen nur Admins.");
  }
}

module.exports = {
  normalizeCode,
  generateCode,
  getInviteCode,
  setInviteCode,
  isAppAdmin,
  requireAppAdmin,
  teamName,
};
