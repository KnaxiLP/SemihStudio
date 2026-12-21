# Rechtliches – Checkliste für den Betreiber

> **Wichtig:** Das hier ist eine sorgfältige Vorlage, aber **keine Rechtsberatung**.
> Lass die Texte prüfen, spätestens bevor du mit der App Geld verdienst – z. B. mit einem
> Generator (eRecht24, Datenschutz-Generator von Dr. Schwenke) oder von einer Anwältin / einem Anwalt
> für IT-Recht.

Die App enthält bereits:

| Was | Wo |
|---|---|
| Impressum | App → Fußzeile „Impressum“ (`#/impressum`) |
| Datenschutzerklärung | App → Fußzeile „Datenschutz“ (`#/datenschutz`) |
| Nutzungsbedingungen | App → Fußzeile „Nutzungsbedingungen“ (`#/nutzungsbedingungen`) |
| Zustimmung bei Registrierung (mit Zeitpunkt + Version als Nachweis) | Registrierung, gespeichert am Konto |
| Altersgrenze 16+ | Registrierung |
| Konto selbst löschen (DSGVO Art. 17, Pflicht bei Google Play) | App → Konto → Konto löschen |
| Datenexport (DSGVO Art. 15 + 20) | App → Konto → Meine Daten herunterladen |
| Keine Cookies, kein Tracking → **kein Cookie-Banner nötig** | – |
| Erneute Zustimmung bei geänderten Bedingungen | automatisch beim nächsten Öffnen |

---

## ✅ Was du noch tun musst

### 1. Betreiberangaben eintragen (Pflicht)

In [`src/legal/operator.js`](src/legal/operator.js) alles in `[eckigen Klammern]` ersetzen:

- **Vor- und Nachname**
- **Ladungsfähige Anschrift** (Straße, PLZ, Ort) – kein Postfach.
  Wenn du deine Privatadresse nicht veröffentlichen willst: Es gibt „Impressum-Services“ bzw.
  Geschäftsadressen-Anbieter, die eine ladungsfähige Anschrift stellen. Achte darauf, dass dort
  Post tatsächlich angenommen und weitergeleitet wird.
- **E-Mail-Adresse**, unter der du schnell erreichbar bist
- **E-Mail-Versanddienst** (siehe Punkt 4)
- **Datenschutz-Aufsichtsbehörde** deines Bundeslandes

Solange Platzhalter drin sind, zeigen die Rechtsseiten einen gelben Warnhinweis, und der Build auf GitHub
gibt eine Warnung aus.

> **Warum Impressum?** Du hast gesagt: hauptsächlich privat, aber ein bisschen mit Einnahmen und Gewerbe.
> Sobald eine App „geschäftsmäßig“ ist (schon Werbung oder gelegentliche Einnahmen reichen), ist ein
> Impressum nach § 5 DDG Pflicht. Ein fehlendes Impressum ist ein beliebter Abmahngrund – deshalb lieber drin.

### 2. Volljährigkeit

Wer einen Dienst mit Nutzerkonten betreibt, schließt Verträge (mit Nutzern, Cloudflare, dem
E-Mail-Anbieter). Bist du noch nicht volljährig, brauchst du dafür die Zustimmung deiner Eltern –
dann am besten mit ihnen zusammen als Betreiber auftreten.

### 3. Cloudflare (Tunnel)

- Cloudflare verarbeitet als **Auftragsverarbeiter** die Verbindungen zu deinem Server.
  Der Auftragsverarbeitungsvertrag (DPA) ist Teil der Cloudflare-Nutzungsbedingungen – prüfe im
  Cloudflare-Dashboard bzw. unter cloudflare.com/cloudflare-customer-dpa, dass er für dein Konto gilt,
  und speichere dir eine Kopie.
- Prüfe auf [dataprivacyframework.gov](https://www.dataprivacyframework.gov/list), dass Cloudflare und
  GitHub weiterhin zertifiziert sind (darauf stützt sich die Datenschutzerklärung).
- **Nutzungsbedingungen von Cloudflare:** Für API-Anfragen wie hier ist der kostenlose Tunnel in Ordnung.
  Sollen später **große Dateien oder Videos** darüber laufen, prüfe die Cloudflare-Bedingungen – das
  kostenlose Angebot ist dafür nur eingeschränkt gedacht.

### 4. E-Mail-Versand

Für Bestätigungs- und Passwort-Mails braucht der Server einen E-Mail-Anbieter (SMTP), siehe
[`server/CLAUDE.md`](server/CLAUDE.md).

- Empfehlung: ein Anbieter mit Sitz in der EU, z. B. **Brevo** (Frankreich, kostenloser Tarif reicht am Anfang).
- Schließe dort den **Auftragsverarbeitungsvertrag** ab (meist in den Kontoeinstellungen) und trage den
  Anbieter in `src/legal/operator.js` → `PROCESSORS.email` ein.
- Nutzt du stattdessen z. B. Gmail, musst du Google als Anbieter in der Datenschutzerklärung nennen.

### 5. GitHub Pages (Website)

Laut den GitHub-Bedingungen ist GitHub Pages **nicht** für Seiten gedacht, die hauptsächlich
kommerzielle Geschäfte abwickeln oder ein kommerzielles „Software as a Service“ sind. Für ein
überwiegend privates Projekt ist das in Ordnung. Wird SemihStudio richtig kommerziell, zieh die
Website um (z. B. zu Cloudflare Pages oder auf deinen eigenen Server).

### 6. Internetanschluss

Der Raspberry Pi läuft an deinem privaten Internetanschluss. Durch den Cloudflare Tunnel sind keine
Ports offen und deine Heim-IP ist nicht öffentlich. Wird das Projekt **gewerblich**, prüfe trotzdem deinen
Vertrag: Manche Privatkunden-Tarife verbieten den gewerblichen Betrieb von Servern.

### 7. Sicherheit (gehört zum Datenschutz, Art. 32 DSGVO)

- Server-Updates regelmäßig einspielen (Anleitung in `server/CLAUDE.md`)
- Backups zusätzlich **außerhalb** des Raspberry Pi aufbewahren (z. B. USB-Stick, verschlüsselt)
- Starke Passwörter und **Zwei-Faktor-Anmeldung** für GitHub, Cloudflare und den E-Mail-Anbieter
- Der Admin-Bereich des Servers ist absichtlich **nicht** übers Internet erreichbar

### 8. Wenn etwas passiert

- **Datenpanne** (z. B. Server gehackt, Daten abgeflossen): innerhalb von **72 Stunden** an die
  Datenschutz-Aufsichtsbehörde melden (Art. 33 DSGVO), bei hohem Risiko auch die Nutzer informieren (Art. 34).
- **Auskunfts- oder Löschanfragen** per E-Mail: innerhalb **eines Monats** beantworten. Das meiste können
  Nutzer selbst in der App (Export, Löschen).
- **Meldung rechtswidriger Inhalte** (Digital Services Act): prüfen, entscheiden, Melder und Betroffene
  informieren, kurz dokumentieren.

### 9. Verzeichnis der Verarbeitungstätigkeiten (empfohlen)

Halte in einer kurzen Liste fest, welche Daten wofür verarbeitet werden. Die Datenschutzerklärung ist
dafür eine gute Grundlage (Konto, Inhalte, E-Mails, Server-Protokolle, Backups – jeweils Zweck,
Rechtsgrundlage, Speicherdauer, Dienstleister).

### 10. Wenn du die Rechtstexte änderst

1. Text in [`src/legal/pages.js`](src/legal/pages.js) anpassen
2. Datum erhöhen in **beiden** Dateien:
   - `src/legal/operator.js` → `LEGAL_VERSION` und `LEGAL_DATE`
   - `server/pb_hooks/semih_config.js` → `TERMS_VERSION`
3. Angemeldete Nutzer werden dann automatisch gebeten, neu zuzustimmen.

### 11. Bevor Geld ins Spiel kommt

Sobald es **Werbung, Abos, In-App-Käufe oder Verkäufe** gibt, kommen weitere Pflichten dazu, z. B.:

- Werbung mit Tracking → Einwilligungs-Banner (Consent) nötig
- Bezahlfunktionen → Widerrufsbelehrung, Preisangaben, „Kündigungsbutton“ bei Abos, AGB für Käufe
- Gewerbeanmeldung und Steuern (Finanzamt), ggf. Kleinunternehmerregelung
- Google Play / App Stores: eigene Entwickler-Richtlinien, Datenschutz-Angaben im Store

→ Dann unbedingt die Texte prüfen lassen.

### 12. Später im Google Play Store

Du brauchst: Link zur Datenschutzerklärung
(`https://knaxilp.github.io/SemihStudio/#/datenschutz`), das Formular „Datensicherheit“ und einen Link zum
Löschen des Kontos (`https://knaxilp.github.io/SemihStudio/#/konto`). Die App erfüllt das bereits.
