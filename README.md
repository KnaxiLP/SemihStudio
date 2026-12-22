# SemihStudio

Eine App – drei Plattformen, **eine** Codebasis:

| Plattform | Ergebnis | Technik |
|---|---|---|
| 🌐 Web | Website auf GitHub Pages | [Vite](https://vite.dev) |
| 🤖 Android | `.apk` | [Capacitor](https://capacitorjs.com) |
| 🪟 Windows | `.exe` (Installer + Portable) | [Electron](https://www.electronjs.org) + electron-builder |

Die eigentliche App ist eine normale Web-App (HTML/CSS/JavaScript in `src/`).
Capacitor verpackt sie als Android-App, Electron als Windows-Programm.
Gebaut wird alles automatisch von **GitHub Actions** – du brauchst dafür weder Android Studio noch einen Windows-PC.

Mit **Konten und Online-Speicher**: Der Server ([PocketBase](https://pocketbase.io)) läuft auf einem
eigenen Raspberry Pi und ist über einen Cloudflare Tunnel erreichbar. Ohne Server bzw. ohne Konto
funktioniert die App weiterhin rein lokal.

Was die App kann:

| Bereich | Funktionen |
|---|---|
| Aufträge | Team-Aufträge mit Status (Neu, In Arbeit, Wartet, Fertig, Abgesagt), Fälligkeit, Zuständigkeit, Kunde & Kontakt, Preis & bezahlt, Checkliste; Filter (Offen, Meine, Fertig) und Suche |
| Dateien | Fotos/Dateien an Aufträge hängen – bleiben **auf dem Gerät**, das Team sieht „liegt auf dem Handy von …“ |
| Konto | Registrieren mit Einladungscode/-link, Anmelden, E-Mail bestätigen, Passwort vergessen/ändern, E-Mail-Adresse ändern, auf allen Geräten abmelden, Daten herunterladen, Konto löschen |
| Profil | Anzeigename, Profilbild (wird auf dem Gerät verkleinert, nur für dich sichtbar) |
| Verwaltung | **Admin** (Konto mit der E-Mail eines Server-Admins, macht die Technik, darf alles) und **Teamleitung** (bestimmt der Admin): Übersicht (offen, überfällig, unbezahlt, Einnahmen, wer hat was), CSV-Export, neue Konten freischalten/ablehnen, Leute aus dem Team nehmen, Einladungslink. Nur Admin: Konten löschen, Teamleitung bestimmen, Technik (Server-Status, Gerät, Hilfe bei Problemen) |
| Offline | Online-Daten auch ohne Internet ansehen und ändern, wird automatisch synchronisiert (`src/sync.js`); die Website startet offline |
| Updates | Android und Windows aktualisieren sich selbst |

## Projektstruktur

```
src/                 Die App (hier entwickelst du)
  main.js            Start, Kopf-/Fußzeile, Seiten
  orders.js          Aufträge: Daten, Team-Namen, Status, Geld, Geräte
  localfiles.js      Angehängte Dateien auf dem Gerät (IndexedDB), Öffnen/Teilen
  views/             Seiten: Aufträge (Liste, neu, Detail), Anmelden/Registrieren, Konto, Admin-Panel, Rechtsseiten
  legal/             Datenschutz, Nutzungsbedingungen, Impressum + Betreiberangaben, privater Modus
  api.js             Verbindung zum Server (+ saveData/loadData für neue Funktionen)
  sync.js            Offline-fähiger Online-Speicher (syncedCollection) – Basis für neue Funktionen
  session.js         Konto-Funktionen (Profil, Passwort, E-Mail, Abmelden, Admin)
  style.css          Design
.env                 Server-Adresse (VITE_API_URL)
server/              Server für Konten + Online-Speicher (Raspberry Pi)
  AUFTRAG.md         Deine Anleitung + fertiger Auftrag für Claude auf dem Pi
  CLAUDE.md          Einrichtungs-Anleitung für Claude auf dem Pi
  pb_migrations/     Datenbank-Schema
  pb_hooks/          Server-Logik (Zustimmung, Datenexport, Admin-Schutz, Status, Admin-Bereich)
  scripts/           install.sh (Installation/Update), backup-kopie.sh, backup-test.sh
RECHTLICHES.md       Checkliste: was du rechtlich noch tun musst
index.html           Einstiegsseite
public/              Statische Dateien (Logo, sw.js = Offline-Start der Website)
electron/            Windows-/Desktop-Hülle (Electron)
android/             Android-Projekt (Capacitor)
assets/              Quellbilder für Android-Icon und Splash-Screen
build/icon.png       Icon für die Windows-EXE
.github/workflows/   Automatischer Build (Web, Android, Windows) + Server-Überwachung
.github/dependabot.yml  Automatische Update-Vorschläge für Bibliotheken
```

## Server auf dem Raspberry Pi einrichten

Schritt-für-Schritt-Anleitung mit fertigem Auftrag zum Kopieren: **[`server/AUFTRAG.md`](server/AUFTRAG.md)**.

Kurz: Auf dem Pi (64-Bit, mind. 4 GB RAM, Cloudflare Tunnel läuft) Claude Code installieren, das Repo klonen,
`cd ~/SemihStudio/server && claude` starten und den Auftrag aus `AUFTRAG.md` einfügen. Claude installiert
PocketBase als Systemdienst, legt das Admin-Konto an, verbindet den Cloudflare Tunnel und führt dich durch
E-Mail-Versand und Backups – nach der Anleitung in [`server/CLAUDE.md`](server/CLAUDE.md).

Danach einmal **„Auftrag 2“** aus `AUFTRAG.md` ausführen: Server-Update (für Profil, E-Mail ändern und den
Admin-Bereich), automatische Sicherheitsupdates, ein Test, ob sich Backups zurückspielen lassen, und – falls
ein USB-Stick da ist – eine tägliche Backup-Kopie darauf.

Server später aktualisieren:

```bash
cd ~/SemihStudio && git pull && sudo ./server/scripts/install.sh
```

### Überwachung und Updates für Bibliotheken

- **Server-Überwachung** (`.github/workflows/server-check.yml`): GitHub fragt alle 30 Minuten
  `/api/semih/status` auf dem Server ab. Ist der Server nicht erreichbar oder sind die Backups älter als
  30 Stunden, öffnet sich ein Issue **„🚨 Server-Alarm“** und du bekommst eine E-Mail. Läuft alles wieder,
  schließt es sich von selbst. Ausprobieren: Actions → „Server-Überwachung“ → „Run workflow“ → „Test-Alarm“.
  GitHub pausiert geplante Workflows nach 60 Tagen ohne Änderungen im Repo – dann kommt eine E-Mail, und du
  schaltest ihn unter Actions mit „Enable workflow“ wieder ein.
- **Dependabot** (`.github/dependabot.yml`): schlägt Updates für Bibliotheken (Electron, Capacitor, Vite …)
  als Pull Request vor – Sicherheits-Updates sofort, alles andere gesammelt montags. Jeder PR baut Website,
  APK und EXE; sind alle Builds grün, kannst du ihn mergen (oder einer Claude-Session sagen, dass sie es tun
  soll). Damit Sicherheits-Updates kommen, unter **Settings → Code security** „Dependabot alerts“ und
  „Dependabot security updates“ einschalten.

**Sicherheit:** Der Server lauscht nur auf `127.0.0.1`, es werden keine Ports im Router geöffnet.
Admin-Oberfläche und Admin-Login sind über das Internet gesperrt (nur lokal am Pi bzw. per SSH-Weiterleitung).
Passwort-Raten und Spam werden durch Rate-Limits gebremst.

## Rechtliches

SemihStudio läuft im **privaten Modus**: Konten gibt es nur mit Einladungscode (für einen Freund und sein Team),
kostenlos und ohne Werbung – deshalb ist **kein Impressum** nötig. Datenschutzerklärung und
Nutzungsbedingungen sind in der App (Fußzeile) und auf der Website.
**Bevor echte Nutzer kommen**, musst du deine E-Mail-Adresse eintragen (Name ist freiwillig) und ein paar
Dinge erledigen – siehe
[`RECHTLICHES.md`](RECHTLICHES.md), dort steht auch, wann doch ein Impressum Pflicht wird.
Die Texte sind Vorlagen, keine Rechtsberatung.

## Wo bekomme ich APK, EXE und Website?

GitHub Actions baut alle drei Versionen bei jedem Push auf `main`, bei jedem Pull Request und auf Knopfdruck.
Für einen Build per Knopfdruck: **Actions → „Build – Web, Android & Windows“ → „Run workflow“**.

1. Auf GitHub im Repo auf **Actions** gehen und den neuesten Lauf von „Build – Web, Android & Windows“ öffnen.
2. Unten unter **Artifacts** liegen:
   - `android-apk` → enthält die `.apk`
   - `windows-exe` → enthält `SemihStudio-Setup-x.y.z.exe` (Installer) und `SemihStudio-x.y.z-portable.exe` (ohne Installation)

### Website (GitHub Pages) – einmalig einrichten

1. Im Repo: **Settings → Pages → Build and deployment → Source: „GitHub Actions“** auswählen.
2. Danach wird bei jedem Push auf `main` die Website automatisch veröffentlicht unter:
   **https://knaxilp.github.io/SemihStudio/**

### Offizielle Version veröffentlichen (Release)

Releases entstehen automatisch: Sobald auf `main` eine Versionsnummer steht, für die es noch kein
Release gibt, erstellt GitHub eins mit APK und EXE (ohne Login herunterladbar, kein Ablaufdatum).

1. In `package.json` die `version` erhöhen (z. B. `0.1.0` → `0.2.0`). Die Android-Version wird automatisch daraus übernommen.
2. Auf `main` bringen (Pull Request mergen) → unter **Releases** erscheint `v0.2.0`.

Feste Download-Links, die immer auf die neueste Version zeigen:

- Alle Downloads: https://github.com/KnaxiLP/SemihStudio/releases/latest
- Android-APK direkt: https://github.com/KnaxiLP/SemihStudio/releases/latest/download/SemihStudio.apk

Alternativ geht auch ein Tag (`git tag v0.2.0` und `git push origin v0.2.0`).

### Updates kommen von selbst (ab Version 0.3.0)

Nach jedem neuen Release aktualisieren sich die Apps ohne Link und ohne Neuinstallation:

| Wo | Was passiert |
|---|---|
| **Android** | Die App zeigt „Neue Version … ist da“ → **Jetzt aktualisieren** → lädt die APK selbst (mit Prüfsumme) → Android fragt „Aktualisieren?“. Beim allerersten Update einmal erlauben, dass SemihStudio Updates installieren darf. |
| **Windows (Installer)** | Lädt neue Versionen still im Hintergrund und installiert sie beim Schließen – oder sofort über **Jetzt neu starten**. |
| **Windows (portable EXE)** | Kann sich nicht selbst ersetzen → Hinweis mit Download-Knopf. Besser den Installer nutzen. |
| **Website** | Ist immer automatisch aktuell. |

Die Apps fragen beim Start (und danach höchstens alle 6 Stunden) bei GitHub nach. Ein Release wird erst
veröffentlicht, wenn alle Dateien hochgeladen sind. Wer noch eine Version **vor 0.3.0** hat, installiert
0.3.0 einmal über den Link oben – danach geht alles automatisch.

## Lokal entwickeln

Voraussetzung: [Node.js](https://nodejs.org) **24 oder neuer**.

```bash
npm install
npm run dev          # Startet die App im Browser mit Live-Reload
```

Zum Testen mit einem lokalen Server: [PocketBase](https://pocketbase.io/docs/) herunterladen und im Ordner `server/`
`./pocketbase serve` starten, dann eine Datei `.env.local` mit `VITE_API_URL=http://127.0.0.1:8090` anlegen.

Weitere Befehle:

| Befehl | Was passiert |
|---|---|
| `npm run build` | Baut die Website nach `dist/` |
| `npm run desktop` | Startet die App als Desktop-Fenster (Electron) |
| `npm run dist:win` | Baut die Windows-EXE nach `release/` (am besten auf Windows ausführen) |
| `npm run android:sync` | Baut die Web-App und kopiert sie ins Android-Projekt |
| `npm run android:open` | Öffnet das Android-Projekt in Android Studio |

## Wichtige Hinweise

**Windows – „Der Computer wurde durch Windows geschützt“:**
Die EXE ist nicht digital signiert (ein Zertifikat kostet Geld). Beim ersten Start auf
**„Weitere Informationen“ → „Trotzdem ausführen“** klicken.

**Android – Installation:**
Die APK auf das Handy laden, öffnen und „Installation aus unbekannten Quellen“ für den Browser/Dateimanager erlauben.

**Android – Updates ohne Neuinstallation:**
Jede APK wird mit demselben Schlüssel signiert (`android/release-key.p12`). Deshalb lässt sich
eine neue Version einfach über die alte installieren, und alle Daten bleiben erhalten.
Der Schlüssel liegt **verschlüsselt** im Repo (AES-256, 40-stelliges Zufallspasswort).
Das Passwort selbst steht nur als GitHub-Secret bereit:

- Im Repo unter **Settings → Secrets and variables → Actions → New repository secret**
  - Name: `ANDROID_KEYSTORE_PASSWORD`
  - Wert: das Passwort
- **Das Passwort gut aufheben** (z. B. im Passwort-Manager). Ohne Passwort ist der Schlüssel
  unbrauchbar, und alle müssten die App einmal neu installieren.
- Fehlt das Secret, baut GitHub nur eine *Debug-APK*. Die ist bei jedem Build anders signiert,
  dann ist vor jedem Update eine Neuinstallation nötig. Ein Release wird in dem Fall nicht erstellt.
- Wer vorher schon eine Debug-APK installiert hatte, muss **einmalig** deinstallieren und neu
  installieren. Danach klappen alle Updates direkt.
- Die Versionsnummer in `package.json` darf nie kleiner werden, Android blockiert sonst das Update.

## Lizenz

MIT – siehe [LICENSE](LICENSE).
