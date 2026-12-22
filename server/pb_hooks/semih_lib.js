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

/**
 * Im Team ist, wer die E-Mail-Adresse bestätigt hat UND freigeschaltet wurde (von der Teamleitung oder
 * einem Admin). So prüfen es auch die Regeln der Aufträge (Migration „rollen“).
 */
function isTeamMember(user) {
  return !!user && user.collection().name === "users" && user.verified() && user.getBool("approved");
}

/** Teamleitung: darf neue Konten freischalten, Leute aus dem Team nehmen, einladen, alle Aufträge löschen. */
function isTeamLead(user) {
  return isTeamMember(user) && user.getString("role") === "lead";
}

/** Darf das Team verwalten: Admin (Technik, alles) oder Teamleitung. */
function canManageTeam(user) {
  return isAppAdmin(user) || isTeamLead(user);
}

/** Name, unter dem das Team jemanden sieht: Anzeigename, sonst der Teil der E-Mail-Adresse vor dem @. */
function teamName(user) {
  const name = user.getString("name").trim();
  return name !== "" ? name : user.email().split("@")[0];
}

/** Bricht mit 403 ab, wenn der angemeldete Nutzer kein Admin ist. */
function requireAppAdmin(e) {
  if (!isAppAdmin(e.auth)) {
    throw new ForbiddenError("Das darf nur der Admin.");
  }
}

/** Bricht mit 403 ab, wenn der angemeldete Nutzer weder Admin noch Teamleitung ist. */
function requireTeamManager(e) {
  if (!canManageTeam(e.auth)) {
    throw new ForbiddenError("Das dürfen nur die Teamleitung und der Admin.");
  }
}

/** Konto per ID laden – oder 404. */
function findUserOr404(id) {
  try {
    return $app.findRecordById("users", id);
  } catch (_) {
    throw new NotFoundError("Dieses Konto gibt es nicht (mehr).");
  }
}

/** Text sicher in eine HTML-E-Mail einsetzen. */
function escHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/**
 * Kurze E-Mail verschicken (über den eingestellten SMTP-Server). Fehler werden nur protokolliert –
 * eine nicht zugestellte Benachrichtigung soll keine Aktion in der App scheitern lassen.
 */
function sendMail(address, subject, paragraphs, button) {
  try {
    const meta = $app.settings().meta;
    const link = button
      ? `<p><a class="btn" href="${escHtml(meta.appURL + button.path)}" target="_blank" rel="noopener">${escHtml(button.label)}</a></p>`
      : "";
    $app.newMailClient().send(
      new MailerMessage({
        from: { address: meta.senderAddress, name: meta.senderName },
        to: [{ address }],
        subject: `${subject} – ${meta.appName}`,
        html:
          "<p>Hallo,</p>" +
          paragraphs.map((text) => `<p>${text}</p>`).join("") +
          link +
          `<p>Viele Grüße<br/>${escHtml(meta.appName)}</p>`,
      }),
    );
    return true;
  } catch (err) {
    $app.logger().warn("E-Mail nicht gesendet", "subject", subject, "error", String(err));
    return false;
  }
}

/** Alle, die das Team verwalten (Teamleitung + Admins mit App-Konto) – für Benachrichtigungen. */
function teamManagers() {
  const found = new Map();
  for (const lead of $app.findRecordsByFilter("users", "verified = true && approved = true && role = 'lead'", "", 0, 0)) {
    found.set(lead.id, lead);
  }
  for (const su of $app.findRecordsByFilter("_superusers", "id != ''", "", 0, 0)) {
    try {
      const user = $app.findAuthRecordByEmail("users", su.email());
      if (isAppAdmin(user)) found.set(user.id, user);
    } catch (_) {
      /* Admin ohne App-Konto */
    }
  }
  return [...found.values()];
}

module.exports = {
  normalizeCode,
  generateCode,
  getInviteCode,
  setInviteCode,
  isAppAdmin,
  isTeamMember,
  isTeamLead,
  canManageTeam,
  requireAppAdmin,
  requireTeamManager,
  findUserOr404,
  teamName,
  escHtml,
  sendMail,
  teamManagers,
};
