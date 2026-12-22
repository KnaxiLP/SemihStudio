# Rechtliches – Checkliste für den Betreiber

> **Wichtig:** Das hier ist eine sorgfältige Vorlage, aber **keine Rechtsberatung**.
> Lass die Texte prüfen, spätestens bevor du mit der App Geld verdienst – z. B. mit einem
> Generator (eRecht24, Datenschutz-Generator von Dr. Schwenke) oder von einer Anwältin / einem Anwalt
> für IT-Recht.

Die App enthält bereits:

| Was | Wo |
|---|---|
| Privater Modus: Konten nur mit Einladungscode, **kein Impressum** | `PRIVATE_MODE` (siehe unten) |
| Impressum (nur im öffentlichen Modus) | App → Fußzeile „Impressum“ (`#/impressum`) |
| Datenschutzerklärung | App → Fußzeile „Datenschutz“ (`#/datenschutz`) |
| Nutzungsbedingungen | App → Fußzeile „Nutzungsbedingungen“ (`#/nutzungsbedingungen`) |
| Zustimmung bei Registrierung (mit Zeitpunkt + Version als Nachweis) | Registrierung, gespeichert am Konto |
| Altersgrenze 16+ | Registrierung |
| Konto selbst löschen (DSGVO Art. 17, Pflicht bei Google Play) | App → Konto → Konto löschen |
| Datenexport (DSGVO Art. 15 + 20) | App → Konto → Meine Daten herunterladen |
| Keine Cookies, kein Tracking → **kein Cookie-Banner nötig** | – |
| Erneute Zustimmung bei geänderten Bedingungen | automatisch beim nächsten Öffnen |

---

## 🔒 Privater Modus – warum es ohne Impressum geht

SemihStudio läuft im **privaten Modus** (`PRIVATE_MODE = true` in `src/legal/operator.js` **und**
`server/pb_hooks/semih_config.js`):

- Ein Konto kann nur erstellen, wer den **Einladungscode** bzw. -link hat (in der App unter
  **Konto → Admin-Bereich**, siehe `server/CLAUDE.md` Schritt 3b/3c).
- Kostenlos, keine Werbung, keine Einnahmen – **für dich**. Du betreibst die App privat für einen Freund und
  sein Team (wer wofür zuständig ist: siehe „Aufträge und Kundendaten“ unten).
- Kein Impressum, keine Anschrift. Datenschutzerklärung und Nutzungsbedingungen nennen nur eine
  **E-Mail-Adresse** – und, wenn du willst, deinen Namen (siehe unten).

**Hintergrund:** Ein Impressum mit Anschrift verlangen § 5 DDG (für geschäftsmäßige Angebote) und
§ 18 Medienstaatsvertrag (für alles, was nicht nur persönlichen oder familiären Zwecken dient). Ein
kostenloses, privat betriebenes Werkzeug für einen geschlossenen, eingeladenen Kreis bietet nichts
öffentlich an – vieles spricht dafür, dass beides nicht greift. Ganz sicher ist das nicht, weil das Team
damit seine Aufträge erledigt. Der Einladungscode sorgt dafür, dass der Kreis geschlossen bleibt.

**Name – freiwillig im privaten Modus:** Du kannst `name` in `operator.js` leer lassen (dann steht dort
„der private Betreiber von SemihStudio“) oder nur deinen Vornamen eintragen. Warum das vertretbar ist:
Die DSGVO gilt nicht für Datenverarbeitung „zur Ausübung ausschließlich persönlicher oder familiärer
Tätigkeiten“ (Art. 2 Abs. 2 lit. c DSGVO, die „Haushaltsausnahme“) – das passt für einen Dienst nur für
Familie und Freunde, die dich ohnehin kennen. Je größer und unpersönlicher der Kreis wird, desto eher gilt die
DSGVO voll – und die verlangt den Namen des Verantwortlichen (Art. 13 Abs. 1 lit. a). Faustregel: **Kennt
jemand mit Konto dich nicht persönlich, gehört dein voller Name hinein.** Im öffentlichen Modus ist er ohnehin
Pflicht.

**Für SemihStudio heißt das:** Das Team deines Kumpels kennt dich nicht unbedingt persönlich, und in den
Aufträgen stehen Kundendaten. Die Haushaltsausnahme trägt deshalb eher nicht mehr – **trag deinen vollen
Namen ein** (siehe „Aufträge und Kundendaten“).

**Damit das so bleibt:**

- Den Code nur **persönlich** an die Leute im Team geben – nicht in sozialen Netzwerken, Foren oder
  öffentlich posten. Ist er doch rausgegangen: in der App unter Konto → Admin-Bereich **„Neuen Code erzeugen“**
  und unbekannte Konten in der Kontenliste löschen.
- **Kein Geld für die App:** keine Werbung, keine Abos, keine Verkäufe, keine Spenden – und auch dein Kumpel
  zahlt dir nichts dafür. Dass er mit seinen Projekten Geld verdient, ist davon getrennt (siehe unten).
- **Nicht in App-Stores** (Google Play usw.) veröffentlichen – das ist ein öffentliches Angebot.
- Restrisiko, ehrlich gesagt: Website und App-Downloads auf GitHub sind öffentlich sichtbar (ohne Konto
  nur eine Anmeldeseite). Für ein kostenloses Projekt ist das Risiko gering, aber nicht null.

**Wechsel in den öffentlichen Modus** (sobald einer der Punkte oben nicht mehr passt):

1. `PRIVATE_MODE = false` in `src/legal/operator.js` **und** `PRIVATE_MODE: false` in
   `server/pb_hooks/semih_config.js` (der Build auf GitHub prüft, dass beide gleich sind)
2. **Vor- und Nachname** (`name`) und **ladungsfähige Anschrift** in `operator.js` eintragen
   (`street`, `city`) – kein Postfach.
   Ohne Privatadresse: ein Impressum-Service mit c/o-Anschrift (ca. 3–10 € im Monat). Er muss dort
   auch offizielle Post (Einschreiben, Gerichtspost) annehmen und dich sofort informieren.
3. Datum der Rechtstexte erhöhen (Punkt 10), App-Version erhöhen und den Server auf dem Pi
   aktualisieren (`server/CLAUDE.md` → „Server aktualisieren“). Dann erscheint das Impressum,
   alle Nutzer stimmen den neuen Bedingungen zu, und die Registrierung braucht keinen Code mehr.

---

## 📋 Aufträge und Kundendaten – wer ist wofür zuständig?

SemihStudio ist das Werkzeug, mit dem **dein Kumpel und sein Team** ihre Aufträge verwalten – mit Kundendaten
und Preisen. **Du betreibst nur die Technik** (App, Server, Konten, Backups) und bekommst dafür nichts. So sind
die Rollen auch in der Datenschutzerklärung beschrieben:

| | Du (Betreiber der App) | Dein Kumpel (Leitung des Teams) |
|---|---|---|
| Zuständig für | App, Server auf dem Pi, Konten, Backups, Datenschutzerklärung und Nutzungsbedingungen der App | seine Aufträge, seine Kunden, welche Kundendaten eingetragen werden |
| Geld | bekommst nichts für die App → kein Gewerbe, kein Impressum | verdient er mit seinen Projekten regelmäßig Geld, braucht er ein Gewerbe bzw. muss sich beim Finanzamt melden – **seine** Sache |
| Kunden informieren (Art. 13 DSGVO) | – | er, z. B. mit einem kurzen Datenschutzhinweis im Angebot oder in der Auftragsbestätigung |
| Rechnungen und Belege aufbewahren | – | er, getrennt von der App (mehrere Jahre, das Steuerrecht schreibt es vor) – die App ist keine Buchhaltung |
| Rolle in der App | **Admin**: Technik, alles, auch Konten löschen und die Teamleitung bestimmen | **Teamleitung** (gibst du ihm unter Admin → Team): schaltet neue Konten frei, nimmt Leute aus dem Team, lädt ein, sieht die Übersicht |

**Was du tun solltest:**

- **Vollen Namen eintragen** (`name` in `src/legal/operator.js`). Für Kundendaten gilt die DSGVO, die
  Haushaltsausnahme (siehe oben) trägt dafür eher nicht – und dann gehört der Name des Verantwortlichen in die
  Datenschutzerklärung.
- **Kurz mit deinem Kumpel absprechen**, dass er für seine Kundendaten zuständig ist und seine Kunden informiert
  (so steht es in der Datenschutzerklärung). Verdient er mit den Projekten **regelmäßig Geld**, speicherst du
  Daten seines Betriebs auf deinem Pi – das ist eine *Auftragsverarbeitung*. Dann schließt ihr am besten einen
  kurzen **AV-Vertrag** (Art. 28 DSGVO). Kostenlose Muster gibt es z. B. vom Branchenverband Bitkom oder der
  GDD (Suchbegriff „Mustervertrag Auftragsverarbeitung“). Das schützt vor allem **dich**: Fragt ein Kunde nach
  seinen Daten oder geht etwas schief, ist klar, wer wofür geradesteht.
- Neue Konten sehen erst etwas, wenn die **Teamleitung** (oder du) sie freischaltet – also nur Leute
  freischalten, denen dein Kumpel seine Kundendaten anvertraut. **Alle im Team sehen alles** (Kunden,
  Kontaktdaten, Preise). Wer nicht mehr dabei ist: in der Verwaltung unter „Team“ aus dem Team nehmen oder löschen.
- Nur eintragen, was für den Auftrag nötig ist, und erledigte Aufträge irgendwann löschen.

**Wann sich die Lage ändert:** Bekommst **du** Geld für die App (auch monatlich „für den Server“), oder soll
sie für andere als dieses eine Team offen sein, ist sie ein geschäftsmäßiges Angebot → öffentlicher Modus mit
Impressum (siehe oben) und die Texte am besten prüfen lassen.

Angehängte Dateien werden **nicht hochgeladen** – sie bleiben auf dem Gerät. Auf den Server kommt nur
„Datei X liegt auf dem Handy von Y“.

---

## ✅ Was du noch tun musst

### 1. Betreiberangaben eintragen (Pflicht)

In [`src/legal/operator.js`](src/legal/operator.js) alles in `[eckigen Klammern]` ersetzen:

- **E-Mail-Adresse**, unter der du schnell erreichbar bist (gern eine eigene nur für SemihStudio)
- **E-Mail-Versanddienst** (siehe Punkt 4)
- **Datenschutz-Aufsichtsbehörde** deines Bundeslandes
- Name: im privaten Modus eigentlich freiwillig – wegen der Kundendaten in den Aufträgen aber **dein voller
  Name empfohlen** (siehe „Aufträge und Kundendaten“), im öffentlichen Modus Pflicht
- Anschrift: **nur im öffentlichen Modus** (siehe oben)

Solange Platzhalter drin sind, zeigen die Rechtsseiten einen gelben Warnhinweis, und der Build auf GitHub
gibt eine Warnung aus.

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

- Eingerichtet: das E-Mail-Postfach der Domain bei **Strato** (STRATO GmbH, Berlin) – steht schon in
  `src/legal/operator.js` → `PROCESSORS.email`.
- Schließe mit Strato den **Auftragsverarbeitungsvertrag** ab (kostenlos): Strato Kunden-Login →
  Kontoinformation → Auftragsverarbeitung. PDF speichern.
- Wechselst du den Anbieter (z. B. Gmail), muss der neue Anbieter in `PROCESSORS.email` stehen.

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
dafür eine gute Grundlage (Konto, Aufträge mit Kundendaten, E-Mails, Server-Protokolle, Backups – jeweils
Zweck, Rechtsgrundlage, Speicherdauer, Dienstleister). Mit Kundendaten ist das keine reine Empfehlung mehr.

### 10. Wenn du die Rechtstexte änderst

1. Text in [`src/legal/pages.js`](src/legal/pages.js) anpassen
2. **Immer:** `LEGAL_DATE` („Stand“) in `src/legal/operator.js` anpassen.
3. **Nur wenn sich die Nutzungsbedingungen ändern** oder vorhandene Daten für einen neuen Zweck genutzt werden,
   zusätzlich das Datum in **beiden** Dateien erhöhen:
   - `src/legal/operator.js` → `LEGAL_VERSION`
   - `server/pb_hooks/semih_config.js` → `TERMS_VERSION`

   Angemeldete Nutzer werden dann automatisch gebeten, neu zuzustimmen. **Den Server auf dem Pi gleich danach
   aktualisieren** – bis dahin schlägt die Registrierung mit der neuen App fehl.

Kommen nur neue, freiwillige Funktionen dazu, die in der Datenschutzerklärung beschrieben werden (wie Profilbild
oder Offline-Modus), reicht Schritt 2: Über eine Datenschutzerklärung wird informiert, ihr wird nicht zugestimmt.

### 11. Bevor Geld ins Spiel kommt

Sobald es **Werbung, Abos, In-App-Käufe oder Verkäufe** gibt, kommen weitere Pflichten dazu, z. B.:

- **Öffentlicher Modus mit Impressum** (siehe „Privater Modus“ oben)
- Werbung mit Tracking → Einwilligungs-Banner (Consent) nötig
- Bezahlfunktionen → Widerrufsbelehrung, Preisangaben, „Kündigungsbutton“ bei Abos, AGB für Käufe
- Gewerbeanmeldung und Steuern (Finanzamt), ggf. Kleinunternehmerregelung
- Google Play / App Stores: eigene Entwickler-Richtlinien, Datenschutz-Angaben im Store

→ Dann unbedingt die Texte prüfen lassen.

### 12. Später im Google Play Store

Nur im **öffentlichen Modus** (ein Store-Eintrag ist ein öffentliches Angebot). Du brauchst: Link zur Datenschutzerklärung
(`https://knaxilp.github.io/SemihStudio/#/datenschutz`), das Formular „Datensicherheit“ und einen Link zum
Löschen des Kontos (`https://knaxilp.github.io/SemihStudio/#/konto`). Die App erfüllt das bereits.
