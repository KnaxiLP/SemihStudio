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

## Projektstruktur

```
src/                 Die App (hier entwickelst du)
  main.js            Start, Kopf-/Fußzeile, Seiten
  views/             Seiten: Start (Notizen), Anmelden/Registrieren, Konto, Rechtsseiten
  legal/             Impressum, Datenschutz, Nutzungsbedingungen + Betreiberangaben
  api.js             Verbindung zum Server (+ saveData/loadData für neue Funktionen)
  style.css          Design
.env                 Server-Adresse (VITE_API_URL)
server/              Server für Konten + Online-Speicher (Raspberry Pi)
  CLAUDE.md          Einrichtungs-Anleitung für Claude auf dem Pi
  pb_migrations/     Datenbank-Schema
  pb_hooks/          Server-Logik (Zustimmung, Datenexport, Admin-Schutz)
  scripts/install.sh Installation/Update auf dem Pi
RECHTLICHES.md       Checkliste: was du rechtlich noch tun musst
index.html           Einstiegsseite
public/              Statische Dateien (Logo usw.)
electron/            Windows-/Desktop-Hülle (Electron)
android/             Android-Projekt (Capacitor)
assets/              Quellbilder für Android-Icon und Splash-Screen
build/icon.png       Icon für die Windows-EXE
.github/workflows/   Automatischer Build für Web, Android und Windows
```

## Server auf dem Raspberry Pi einrichten

Auf dem Pi (mit installiertem [Claude Code](https://claude.com/claude-code) und laufendem Cloudflare Tunnel):

```bash
git clone https://github.com/KnaxiLP/SemihStudio.git ~/SemihStudio
```

```bash
cd ~/SemihStudio/server && claude
```

Dann Claude schreiben:

> Richte den SemihStudio-Server nach der Anleitung in CLAUDE.md ein.

Claude installiert PocketBase als Systemdienst, legt das Admin-Konto an, verbindet den Cloudflare Tunnel
und führt dich durch E-Mail-Versand und Backups. Die Anleitung steht in [`server/CLAUDE.md`](server/CLAUDE.md),
du kannst sie auch selbst Schritt für Schritt abarbeiten.

Server später aktualisieren:

```bash
cd ~/SemihStudio && git pull && sudo ./server/scripts/install.sh
```

**Sicherheit:** Der Server lauscht nur auf `127.0.0.1`, es werden keine Ports im Router geöffnet.
Admin-Oberfläche und Admin-Login sind über das Internet gesperrt (nur lokal am Pi bzw. per SSH-Weiterleitung).
Passwort-Raten und Spam werden durch Rate-Limits gebremst.

## Rechtliches

Impressum, Datenschutzerklärung und Nutzungsbedingungen sind in der App (Fußzeile) und auf der Website.
**Bevor echte Nutzer kommen**, musst du deine Angaben eintragen und ein paar Dinge erledigen – siehe
[`RECHTLICHES.md`](RECHTLICHES.md). Die Texte sind Vorlagen, keine Rechtsberatung.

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
