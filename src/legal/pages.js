// Rechtstexte: Datenschutzerklärung, Nutzungsbedingungen und (nur im öffentlichen Modus) Impressum.
// Die Angaben zum Betreiber kommen aus operator.js.
// Hinweis: Vorlagen, keine Rechtsberatung – siehe RECHTLICHES.md.
import { esc } from '../util.js';
import {
  OPERATOR as O,
  PROCESSORS,
  SUPERVISORY_AUTHORITY,
  LEGAL_DATE,
  PRIVATE_MODE,
  hasPlaceholders,
} from './operator.js';

const mail = () => `<a href="mailto:${esc(O.email)}">${esc(O.email)}</a>`;
// Im privaten Modus ist der Name freiwillig (leer oder nur Vorname) – dann eine neutrale Bezeichnung.
const name = (capitalized) =>
  O.name.trim()
    ? esc(O.name.trim())
    : `${capitalized ? 'Der' : 'der'} private Betreiber von SemihStudio`;
// Im privaten Modus nur der Name, sonst Name mit Anschrift
const address = () =>
  PRIVATE_MODE
    ? name(true)
    : `${esc(O.name)}<br />${esc(O.street)}<br />${esc(O.city)}<br />${esc(O.country)}`;
const addressInline = () =>
  PRIVATE_MODE ? name(false) : `${esc(O.name)}, ${esc(O.street)}, ${esc(O.city)}`;

function placeholderWarning() {
  return hasPlaceholders()
    ? `<p class="notice warn">⚠️ Hinweis für den Betreiber: Die Angaben in [eckigen Klammern] müssen noch
       ausgefüllt werden (Datei <code>src/legal/operator.js</code>, siehe <code>RECHTLICHES.md</code>).</p>`
    : '';
}

// --------------------------------------------------------------------------- Impressum
export function impressumHtml() {
  return `
    <h2>Impressum</h2>
    ${placeholderWarning()}
    <h3>Angaben gemäß § 5 DDG</h3>
    <p>${address()}</p>

    <h3>Kontakt</h3>
    <p>
      E-Mail: ${mail()}
      ${O.phone ? `<br />Telefon: ${esc(O.phone)}` : ''}
    </p>
    ${O.vatId ? `<h3>Umsatzsteuer-ID</h3><p>Umsatzsteuer-Identifikationsnummer gemäß § 27a UStG: ${esc(O.vatId)}</p>` : ''}

    <h3>Kontaktstelle nach dem Digital Services Act</h3>
    <p>
      Zentrale Kontaktstelle für Behörden, die EU-Kommission und Nutzer (Art. 11 und 12 DSA):
      ${mail()}. Du kannst uns auf Deutsch oder Englisch schreiben.
    </p>

    <h3>Rechtswidrige Inhalte melden</h3>
    <p>
      Wenn du rechtswidrige Inhalte in SemihStudio bemerkst, schreib uns bitte an ${mail()}.
      Gib dabei an, um welchen Inhalt es geht, wo er zu finden ist und warum er deiner Meinung nach
      rechtswidrig ist. Wir prüfen jede Meldung zeitnah und informieren dich über unsere Entscheidung.
    </p>

    <h3>Verbraucherstreitbeilegung</h3>
    <p>
      Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer
      Verbraucherschlichtungsstelle teilzunehmen.
    </p>
  `;
}

// --------------------------------------------------------------------------- Datenschutz
export function datenschutzHtml() {
  return `
    <h2>Datenschutzerklärung</h2>
    ${placeholderWarning()}
    <p class="muted">Stand: ${esc(LEGAL_DATE)}</p>

    <h3>1. Wer ist verantwortlich?</h3>
    <p>Verantwortlich für die Verarbeitung deiner Daten in SemihStudio (Website, Android-App und Windows-App) ist:</p>
    <p>${address()}<br />E-Mail: ${mail()}</p>

    <h3>2. Das Wichtigste in Kürze</h3>
    <ul>
      ${PRIVATE_MODE ? '<li>SemihStudio ist ein <strong>privates, kostenloses Projekt</strong>: Der Betreiber stellt die App einem Freund und dessen Team zur Verfügung, damit sie gemeinsam ihre Aufträge verwalten können. Konten gibt es nur auf persönliche Einladung.</li>' : ''}
      <li>Mit SemihStudio verwaltet ein <strong>Team</strong> gemeinsam Aufträge. Alle Konten im Team sehen alle Aufträge – einschließlich der Angaben zu Kunden und Preisen.</li>
      <li>Neue Konten schaltet die <strong>Teamleitung</strong> frei. Dafür sehen sie und der Betreiber die Liste der Konten mit E-Mail-Adressen.</li>
      <li>Wir speichern deine E-Mail-Adresse und die Aufträge auf unserem Server, damit das Team sie auf allen Geräten hat. <strong>Angehängte Dateien und Fotos werden nicht hochgeladen</strong> – sie bleiben auf deinem Gerät.</li>
      <li>Wir verwenden <strong>keine Werbung, kein Tracking, keine Analyse-Tools und keine Cookies</strong>. Wir verkaufen keine Daten.</li>
      <li>Du kannst deine Daten jederzeit in der App <strong>herunterladen</strong> und dein Konto <strong>selbst löschen</strong>.</li>
    </ul>

    <h3>3. Aufruf der Website</h3>
    <p>
      Die Website wird über GitHub Pages bereitgestellt (GitHub, Inc., 88 Colin P. Kelly Jr. Street,
      San Francisco, CA 94107, USA). Beim Aufruf verarbeitet GitHub technisch notwendige Daten, insbesondere
      deine IP-Adresse, Datum und Uhrzeit sowie Informationen zu Browser und Betriebssystem, um die Seite
      auszuliefern und vor Angriffen zu schützen. Rechtsgrundlage ist unser berechtigtes Interesse an einer
      sicheren und zuverlässigen Bereitstellung (Art. 6 Abs. 1 lit. f DSGVO). Auch der Download der Android- und
      Windows-App erfolgt über GitHub. Die Android- und die Windows-App fragen beim Start und danach höchstens
      alle paar Stunden bei GitHub nach, ob es eine neue Version gibt, und laden Updates von dort herunter.
      Dabei erhält GitHub deine IP-Adresse und technische Angaben zu Gerät und App, aber keine Inhalte und keine
      Kontodaten (Art. 6 Abs. 1 lit. f DSGVO – sichere, aktuelle App). Weitere Informationen:
      <a href="https://docs.github.com/de/site-policy/privacy-policies/github-general-privacy-statement" target="_blank" rel="noopener">Datenschutzerklärung von GitHub</a>.
    </p>

    <h3>4. Unser Server und Cloudflare</h3>
    <p>
      Konten und Online-Daten speichern wir auf einem eigenen Server des Betreibers in Deutschland.
      Die Verbindung zwischen der App und dem Server läuft verschlüsselt (HTTPS) über das Netzwerk von
      Cloudflare (Cloudflare, Inc., 101 Townsend St., San Francisco, CA 94107, USA). Cloudflare verarbeitet dabei
      Verbindungsdaten wie deine IP-Adresse und die übertragenen Anfragen, um die Verbindung herzustellen und
      den Server vor Angriffen zu schützen. Cloudflare handelt als unser Auftragsverarbeiter (Art. 28 DSGVO).
      Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Bereitstellung deines Kontos) bzw. lit. f
      (Sicherheit des Dienstes).
    </p>

    <h3>5. Dein Konto</h3>
    <p>Wenn du ein Konto erstellst, verarbeiten wir:</p>
    <ul>
      <li>deine E-Mail-Adresse,</li>
      <li>dein Passwort – nur verschlüsselt (als sogenannter Hash), wir können es nicht im Klartext lesen,</li>
      <li>ob deine E-Mail-Adresse bestätigt ist, ob du im Team freigeschaltet bist und ob du zur Teamleitung gehörst,</li>
      <li>Zeitpunkt der Registrierung und letzten Änderung,</li>
      <li>deine Bestätigung, mindestens 16 Jahre alt zu sein, sowie Zeitpunkt und Version deiner Zustimmung zu den Nutzungsbedingungen (als Nachweis),</li>
      <li><strong>freiwillig</strong> einen Anzeigenamen und ein Profilbild, wenn du sie unter „Konto“ einträgst.
        Das Profilbild wird schon auf deinem Gerät auf 256 × 256 Pixel verkleinert (dabei gehen versteckte
        Zusatzangaben wie der Aufnahmeort verloren) und ist auf dem Server nur für dich abrufbar.</li>
    </ul>
    <p>
      <strong>Was das Team von dir sieht:</strong> deinen Anzeigenamen – oder, wenn du keinen festlegst, den Teil
      deiner E-Mail-Adresse vor dem @ – damit klar ist, wer einen Auftrag angelegt hat, wer zuständig ist und auf
      wessen Gerät eine Datei liegt, außerdem ob du zur Teamleitung gehörst. Deine E-Mail-Adresse und dein Profilbild sehen die anderen nicht.
    </p>
    ${PRIVATE_MODE ? '<p>Den Einladungscode prüfen wir nur bei der Registrierung; er wird nicht in deinem Konto gespeichert.</p>' : ''}
    <p>
      <strong>Verwaltung durch Teamleitung und Betreiber:</strong> Die Teamleitung (Personen aus dem Team, die der
      Betreiber dafür bestimmt) und der Betreiber sehen in der App eine Liste aller Konten mit E-Mail-Adresse,
      Anzeigename, Registrierungsdatum, ob die Adresse bestätigt und das Konto freigeschaltet ist und wer zur
      Teamleitung gehört. Profilbilder sind dort nicht zu sehen. Das dient dazu, neue Konten freizuschalten, nur
      Eingeladene im Team zu haben und Missbrauch zu beenden (Art. 6 Abs. 1 lit. f DSGVO). Die Teamleitung kann
      Konten freischalten, Anmeldungen ablehnen (das Konto wird dann gelöscht), Personen aus dem Team nehmen und den
      Einladungscode erneuern. Der Betreiber kann außerdem Konten löschen, die Teamleitung bestimmen und – etwa wenn
      eine E-Mail nicht angekommen ist – eine Bestätigungs-E-Mail oder einen Link zum Ändern des Passworts an deine
      Adresse schicken lassen. Beide sehen eine Übersicht über alle Aufträge (Anzahl, Fälligkeiten, Beträge, wer
      wie viele offene Aufträge hat) und können sie als Tabelle herunterladen.
    </p>
    <p>
      Zweck ist die Bereitstellung deines Kontos und der gemeinsamen Arbeit im Team. Rechtsgrundlage ist die
      Erfüllung des Nutzungsvertrags (Art. 6 Abs. 1 lit. b DSGVO). Ohne diese Angaben ist kein Konto möglich.
    </p>

    <h3>6. Aufträge im Team</h3>
    <p>
      Aufträge mit allem, was dazugehört – Titel, Beschreibung, Status, Fälligkeit, Kunde und Kontakt, Preis und
      ob bezahlt ist, zuständige Person, Checkliste und Datei-Einträge – speichern wir auf unserem Server. Sie sind
      für das <strong>ganze Team</strong> sichtbar und können von allen bearbeitet werden; Team sind alle Konten mit
      bestätigter E-Mail-Adresse, die von der Teamleitung oder dem Betreiber freigeschaltet wurden. Bei jedem Auftrag, jedem Checklisten-Punkt und jedem Datei-Eintrag wird
      gespeichert, wer ihn angelegt hat. Zweck ist die gemeinsame Verwaltung der Aufträge (Art. 6 Abs. 1 lit. b DSGVO).
    </p>
    <p>
      <strong>Dateien und Fotos</strong>, die du an einen Auftrag hängst, werden <strong>nicht hochgeladen</strong>.
      Auf den Server kommt nur ein Eintrag mit Dateiname, Größe, Dateityp, der Art deines Geräts (z. B. „Handy“)
      und einer zufälligen Gerätekennung – damit das Team sieht, dass es die Datei gibt und auf wessen Gerät sie liegt.
    </p>
    <p>
      <strong>Daten von Kunden:</strong> In Aufträgen können Angaben über Kunden stehen (z. B. Name, Telefonnummer,
      E-Mail-Adresse). Sie werden nur für die Durchführung des jeweiligen Auftrags verwendet
      (Art. 6 Abs. 1 lit. b DSGVO) und gelöscht, wenn der Auftrag gelöscht wird. Welche Kundendaten eingetragen
      werden, entscheidet die Leitung des Teams, für deren Aufträge ihr arbeitet; sie ist dafür gegenüber ihren
      Kunden verantwortlich und informiert sie darüber. Der Betreiber stellt dafür nur die Technik bereit.
    </p>
    <p>
      Löschst du dein Konto, bleiben die Aufträge für das Team erhalten; der Verweis auf dich wird entfernt, deine
      Datei-Einträge werden gelöscht. Stehen in einem Auftrag Angaben über dich, kannst du sie vorher ändern oder
      uns um Löschung bitten. Notizen aus einer früheren Testversion der App und sonstige App-Daten bleiben nur für
      dich sichtbar gespeichert, bis du dein Konto löschst; sie sind im Daten-Export enthalten.
    </p>
    <p>
      Die Übertragung ist verschlüsselt; auf dem Server liegen die Inhalte jedoch nicht Ende-zu-Ende-verschlüsselt.
      Der Betreiber hat als Administrator technisch Zugriff auf alle Daten auf dem Server und sieht – wie die
      Teamleitung – die Übersicht über alle Aufträge (siehe Abschnitt 5). Darüber hinaus sieht er sich Inhalte nur an, wenn das
      zur Behebung technischer Störungen, zur Prüfung einer Meldung über rechtswidrige Inhalte oder aufgrund einer
      gesetzlichen Pflicht erforderlich ist.
    </p>

    <h3>7. E-Mails</h3>
    <p>
      Wir senden dir E-Mails nur, wenn sie für dein Konto nötig sind: zur Bestätigung deiner E-Mail-Adresse,
      wenn du ein neues Passwort anforderst, als Sicherheitswarnung bei einer Anmeldung von einem neuen
      Gerät und wenn du deine E-Mail-Adresse änderst (Bestätigungslink an die neue Adresse, kurze Info an die
      alte, falls jemand anderes die Änderung vorgenommen hat) sowie wenn du im Team freigeschaltet wurdest. Die
      Teamleitung und der Betreiber bekommen eine E-Mail, wenn ein neues Konto auf die Freischaltung wartet – mit
      Anzeigenamen (oder dem Teil der E-Mail-Adresse vor dem @) und E-Mail-Adresse des neuen Kontos. Keine Werbung, kein Newsletter. Für den Versand nutzen wir als Auftragsverarbeiter:
      ${esc(PROCESSORS.email)}. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO bzw. für die Sicherheitswarnung
      lit. f (Schutz deines Kontos).
    </p>

    <h3>8. Server-Protokolle</h3>
    <p>
      Unser Server protokolliert Anfragen mit IP-Adresse, Zeitpunkt, aufgerufener Funktion, Ergebnis und
      Browser-/App-Kennung. Das dient der Sicherheit, etwa um Passwort-Rateversuche und Missbrauch zu
      begrenzen und Fehler zu finden (Art. 6 Abs. 1 lit. f DSGVO). Die Protokolle werden nach
      <strong>7 Tagen</strong> automatisch gelöscht.
    </p>

    <h3>9. Speicherung auf deinem Gerät</h3>
    <p>
      Die App speichert im lokalen Speicher deines Browsers bzw. der App:
    </p>
    <ul>
      <li>deine Anmeldung (ein Zugangs-Token; es bleibt bis zu 30 Tage gültig und wird bei jeder Nutzung erneuert),</li>
      <li>eine Kopie der Aufträge und der Namen im Team, noch nicht hochgeladene Änderungen und dein Profilbild –
        damit die App auch <strong>ohne Internet</strong> funktioniert. Änderungen werden hochgeladen, sobald
        wieder eine Verbindung besteht,</li>
      <li>Dateien und Fotos, die du an Aufträge hängst, sowie eine zufällige Gerätekennung (für „liegt auf diesem
        Gerät“),</li>
      <li>auf der Website zusätzlich die Programmdateien der App (über einen sogenannten Service Worker), damit sie
        auch offline startet – darin sind keine persönlichen Daten.</li>
    </ul>
    <p>
      Das ist für die Funktion der App unbedingt erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG) und erfordert keine
      Einwilligung. Es werden keine Cookies und keine Tracking-Technologien eingesetzt. Beim Abmelden werden die
      Anmeldung und die Kopie der Online-Daten vom Gerät gelöscht. Angehängte Dateien bleiben auf dem Gerät, damit
      du sie nach dem nächsten Anmelden wieder öffnen kannst; sie werden gelöscht, wenn du sie im Auftrag entfernst,
      wenn du dein Konto löschst oder wenn du den Speicher der App bzw. des Browsers löschst. Unter „Konto“ kannst
      du außerdem alle anderen Geräte abmelden.
    </p>

    <h3>10. Empfänger und Übermittlung in die USA</h3>
    <p>
      Deine Daten geben wir nur an die genannten Dienstleister weiter, und nur soweit es für ihren Zweck nötig
      ist, sowie an Behörden, wenn wir gesetzlich dazu verpflichtet sind. GitHub und Cloudflare haben ihren Sitz in
      den USA. Für die Übermittlung gelten der Angemessenheitsbeschluss der EU-Kommission zum EU-US Data
      Privacy Framework (Art. 45 DSGVO), unter dem sich diese Anbieter zertifiziert haben, sowie ergänzend die
      EU-Standardvertragsklauseln (Art. 46 DSGVO).
    </p>

    <h3>11. Wie lange speichern wir deine Daten?</h3>
    <ul>
      <li>Konto: bis du dein Konto löschst. Die Löschung erfolgt sofort in unserer Datenbank.</li>
      <li>Aufträge (mit Kundendaten und Checkliste): bis sie gelöscht werden – von der Person, die sie angelegt hat, der Teamleitung oder dem Betreiber.</li>
      <li>Freischaltung und Teamleitung: solange dein Konto besteht bzw. bis sie geändert werden.</li>
      <li>Datei-Einträge: bis die Datei aus dem Auftrag entfernt, der Auftrag gelöscht oder dein Konto gelöscht wird.</li>
      <li>Anzeigename und Profilbild: bis du sie entfernst oder dein Konto löschst.</li>
      <li>Sicherungskopien (Backups): werden täglich erstellt und nach spätestens 7 Tagen überschrieben.</li>
      <li>Server-Protokolle: 7 Tage.</li>
      <li>Einzelne Inhalte, die du löschst, sind sofort entfernt (in Backups ebenfalls nach spätestens 7 Tagen).</li>
    </ul>

    <h3>12. Deine Rechte</h3>
    <p>Du hast das Recht auf:</p>
    <ul>
      <li>Auskunft über deine Daten (Art. 15 DSGVO),</li>
      <li>Berichtigung unrichtiger Daten (Art. 16 DSGVO),</li>
      <li>Löschung (Art. 17 DSGVO) – direkt in der App unter „Konto“ → „Konto löschen“,</li>
      <li>Einschränkung der Verarbeitung (Art. 18 DSGVO),</li>
      <li>Datenübertragbarkeit (Art. 20 DSGVO) – direkt in der App unter „Konto“ → „Meine Daten herunterladen“,</li>
      <li><strong>Widerspruch</strong> gegen Verarbeitungen, die auf unserem berechtigten Interesse beruhen (Art. 21 DSGVO),</li>
      <li>Beschwerde bei einer Datenschutz-Aufsichtsbehörde (Art. 77 DSGVO), z. B. bei der für uns zuständigen:
        ${esc(SUPERVISORY_AUTHORITY)}.</li>
    </ul>
    <p>Schreib uns dafür einfach an ${mail()}.</p>

    <h3>13. Mindestalter</h3>
    <p>Ein Konto darfst du erst ab 16 Jahren erstellen.</p>

    <h3>14. Keine automatisierten Entscheidungen</h3>
    <p>Wir treffen keine automatisierten Entscheidungen und erstellen keine Profile über dich (Art. 22 DSGVO).</p>

    <h3>15. Datensicherheit</h3>
    <p>
      Wir schützen deine Daten mit verschlüsselter Übertragung (HTTPS), verschlüsselt gespeicherten Passwörtern,
      einer Begrenzung von Anmeldeversuchen, Hinweisen bei neuen Anmeldungen und Änderungen der E-Mail-Adresse,
      der Möglichkeit, alle Geräte abzumelden, nicht öffentlich erreichbarer Server-Verwaltung und regelmäßigen
      Sicherungskopien.
    </p>

    <h3>16. Änderungen</h3>
    <p>
      Wenn sich die App oder die Rechtslage ändert, passen wir diese Datenschutzerklärung an. Die jeweils aktuelle
      Fassung findest du immer in der App und auf der Website.
    </p>
  `;
}

// --------------------------------------------------------------------------- Nutzungsbedingungen
export function nutzungsbedingungenHtml() {
  return `
    <h2>Nutzungsbedingungen</h2>
    ${placeholderWarning()}
    <p class="muted">Stand: ${esc(LEGAL_DATE)}</p>

    <h3>§ 1 Geltungsbereich und Anbieter</h3>
    <p>
      Diese Bedingungen gelten für die Nutzung von SemihStudio als Website, Android-App und Windows-App
      (zusammen „App“) mit einem Nutzerkonto. Anbieter ist ${addressInline()}
      (Kontakt: ${mail()}) – im Folgenden „wir“.
    </p>
    ${PRIVATE_MODE ? `<p>
      SemihStudio ist ein privates, nicht-kommerzielles Projekt: Wir stellen die App kostenlos einem Freund und
      dessen Team zur Verfügung, damit sie gemeinsam ihre Aufträge verwalten können. Konten gibt es nur für
      persönlich eingeladene Personen. Es gibt keine Werbung und keine kostenpflichtigen Leistungen.
    </p>` : ''}

    <h3>§ 2 Leistungen</h3>
    <p>
      (1) Die App ist kostenlos. Mit einem freigeschalteten Konto gehörst du zum Team: Ihr verwaltet gemeinsam Aufträge, die wir auf
      unserem Server speichern und zwischen allen Geräten synchronisieren. Angehängte Dateien bleiben auf dem Gerät,
      auf dem sie angehängt wurden.
    </p>
    <p>
      (2) Wir betreiben den Dienst auf eigener Hardware und bemühen uns um eine möglichst gute Erreichbarkeit,
      können aber keine ununterbrochene Verfügbarkeit garantieren, z. B. bei Wartung, Strom- oder
      Internetausfällen.
    </p>
    <p>
      (3) Wir dürfen Funktionen weiterentwickeln, ändern oder einstellen, soweit das für dich zumutbar ist.
      Wenn wir den Online-Dienst ganz einstellen, kündigen wir das mindestens 4 Wochen vorher in der App an,
      damit du deine Daten herunterladen kannst.
    </p>

    <h3>§ 3 Registrierung und Konto</h3>
    <p>
      (1) Für ein Konto musst du mindestens 16 Jahre alt sein und eine E-Mail-Adresse angeben, auf die du
      Zugriff hast. Ein Konto ist nur für dich persönlich und nicht übertragbar.
    </p>
    <p>
      (2) Halte dein Passwort geheim. Wenn du vermutest, dass jemand anderes Zugriff auf dein Konto hat,
      ändere sofort dein Passwort und informiere uns.
    </p>
    ${PRIVATE_MODE ? `<p>
      (3) Ein Konto kann nur mit einem Einladungscode erstellt werden, den wir persönlich weitergeben.
      Gib den Code nicht an Dritte weiter und veröffentliche ihn nicht.
    </p>` : ''}
    <p>
      (${PRIVATE_MODE ? 4 : 3}) Nach der Bestätigung deiner E-Mail-Adresse schaltet dich die Teamleitung (vom Betreiber
      dafür bestimmte Personen aus dem Team) oder der Betreiber für das Team frei. Erst dann siehst du die Aufträge.
      Die Teamleitung oder der Betreiber kann dich auch wieder aus dem Team nehmen; dein Konto bleibt dann bestehen.
    </p>
    <p>(${PRIVATE_MODE ? 5 : 4}) Ein Anspruch auf Registrierung oder Freischaltung besteht nicht.</p>

    <h3>§ 4 Was nicht erlaubt ist</h3>
    <p>Bei der Nutzung der App darfst du insbesondere nicht:</p>
    <ul>
      <li>rechtswidrige Inhalte speichern oder verbreiten (z. B. strafbare Inhalte oder Inhalte, die Rechte Dritter wie Urheber- oder Persönlichkeitsrechte verletzen),</li>
      <li>Schadsoftware hochladen oder den Dienst angreifen, überlasten oder Sicherheitsmaßnahmen umgehen,</li>
      <li>den Dienst automatisiert in einem Umfang abfragen, der über die normale Nutzung der App hinausgeht,</li>
      <li>auf Konten oder Daten anderer zugreifen oder dies versuchen.</li>
    </ul>

    <h3>§ 5 Deine Inhalte und das Team</h3>
    <p>
      (1) Du räumst uns nur die Rechte ein, die technisch nötig sind, um deine Inhalte zu speichern, zu übertragen
      und zu sichern (Backups), und dem Team die Rechte, die für die gemeinsame Arbeit an den Aufträgen nötig sind.
    </p>
    <p>
      (2) Aufträge sind für alle im Team sichtbar und können von allen bearbeitet werden. Löschen kann einen
      Auftrag, wer ihn angelegt hat, die Teamleitung und der Betreiber. Aufträge gehören dem Team: Löschst du dein Konto, bleiben
      sie erhalten.
    </p>
    <p>
      (3) Trag Angaben über andere Personen (z. B. Kunden) nur ein, soweit sie für den Auftrag nötig sind und du
      sie dafür verwenden darfst – und keine besonders sensiblen Daten wie Gesundheitsangaben. Was du im Team
      siehst, nutzt du nur für die gemeinsamen Aufträge und gibst es nicht unbefugt weiter.
    </p>
    <p>
      (4) Für deine Inhalte bist du selbst verantwortlich. Wir prüfen sie nicht vorab. Erhalten wir einen
      begründeten Hinweis auf rechtswidrige Inhalte, prüfen wir ihn und dürfen solche Inhalte sperren oder
      entfernen. Über eine solche Maßnahme informieren wir dich mit Begründung, sofern das gesetzlich zulässig ist;
      du kannst uns dazu jederzeit schreiben.
    </p>
    <p>
      (5) Wir erstellen regelmäßig Sicherungskopien, übernehmen aber keine Garantie gegen Datenverlust.
      Sichere wichtige Daten zusätzlich selbst – zum Beispiel über „Meine Daten herunterladen“.
    </p>

    <h3>§ 6 Haftung</h3>
    <p>
      (1) Da die App unentgeltlich ist, haften wir nur für Vorsatz und grobe Fahrlässigkeit.
    </p>
    <p>
      (2) Diese Beschränkung gilt nicht bei Verletzung von Leben, Körper oder Gesundheit, bei arglistig
      verschwiegenen Mängeln, bei einer übernommenen Garantie und für Ansprüche nach dem Produkthaftungsgesetz.
    </p>

    <h3>§ 7 Laufzeit und Kündigung</h3>
    <p>
      (1) Du kannst dein Konto jederzeit und ohne Angabe von Gründen in der App löschen. Damit endet der
      Nutzungsvertrag, und deine Daten werden gelöscht (siehe Datenschutzerklärung).
    </p>
    <p>
      (2) Wir können den Nutzungsvertrag mit einer Frist von 4 Wochen kündigen. Das Recht zur außerordentlichen
      Kündigung aus wichtigem Grund bleibt unberührt – insbesondere bei schweren oder wiederholten Verstößen
      gegen § 4. In diesem Fall dürfen wir das Konto auch vorübergehend sperren. Soweit zumutbar, geben wir dir
      vor einer Löschung die Möglichkeit, deine Daten herunterzuladen.
    </p>

    <h3>§ 8 Änderungen dieser Bedingungen</h3>
    <p>
      Ändern sich diese Bedingungen, informieren wir dich in der App und bitten dich um deine Zustimmung.
      Stimmst du nicht zu, gelten die bisherigen Bedingungen weiter; wir können den Vertrag dann nach § 7 Abs. 2
      kündigen. Du kannst dein Konto jederzeit löschen.
    </p>

    <h3>§ 9 Kontakt und Meldungen</h3>
    <p>
      Fragen, Beschwerden und Hinweise auf rechtswidrige Inhalte schickst du bitte an ${mail()}
      (auf Deutsch oder Englisch).
    </p>

    <h3>§ 10 Schlussbestimmungen</h3>
    <p>
      (1) Es gilt das Recht der Bundesrepublik Deutschland. Bist du Verbraucher, bleiben die zwingenden
      Verbraucherschutzvorschriften des Staates, in dem du deinen gewöhnlichen Aufenthalt hast, unberührt.
    </p>
    <p>
      (2) Sollte eine Bestimmung unwirksam sein, bleiben die übrigen Bestimmungen wirksam.
    </p>
  `;
}

export const LEGAL_PAGES = {
  // Impressum nur im öffentlichen Modus (siehe PRIVATE_MODE in operator.js)
  ...(PRIVATE_MODE ? {} : { impressum: { title: 'Impressum', html: impressumHtml } }),
  datenschutz: { title: 'Datenschutzerklärung', html: datenschutzHtml },
  nutzungsbedingungen: { title: 'Nutzungsbedingungen', html: nutzungsbedingungenHtml },
};
