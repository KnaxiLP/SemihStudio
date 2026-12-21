# Server einrichten – so gibst du Claude den Auftrag

Diese Anleitung ist für **dich**. Am Ende kopierst du einen fertigen Auftrag in Claude auf dem Pi.
Claude richtet dann alles nach [`CLAUDE.md`](CLAUDE.md) ein. Dauer: etwa 30–60 Minuten.

## Was du brauchst

- **Raspberry Pi 4 oder 5 mit mindestens 4 GB RAM** und **64-Bit** Raspberry Pi OS
  (Claude Code braucht 4 GB RAM und ein 64-Bit-System)
- Deinen **Cloudflare Tunnel**, der schon läuft, und die **Domain** dazu bei Cloudflare
- Ein **Claude-Konto**, mit dem du Claude Code nutzen kannst
- Am PC: Zugang zum **Cloudflare-Dashboard** im Browser
- Am besten vorher: ein kostenloses Konto bei **Brevo** (brevo.com) für den E-Mail-Versand. Claude erklärt
  dir in Schritt 6 der Anleitung, was du dort einstellen musst.

Überleg dir außerdem:
- **Unter welcher Adresse** der Server erreichbar sein soll, z. B. `api.deine-domain.de`
- Welche **E-Mail-Adresse** du für das Admin-Konto nehmen willst

## 1. Mit dem Pi verbinden

Vom PC aus (Windows: PowerShell oder Terminal):

```bash
ssh <benutzer>@<pi-adresse>
```

## 2. Prüfen, ob der Pi passt

```bash
uname -m && free -h
```

- Erste Zeile muss `aarch64` sein (64-Bit). Steht dort `armv7l`, läuft ein 32-Bit-System – dann
  Raspberry Pi OS (64-Bit) neu aufspielen oder die Anleitung [`CLAUDE.md`](CLAUDE.md) selbst abarbeiten.
- Bei `Mem:` sollte unter `total` etwa `3.7Gi` oder mehr stehen (4-GB-Modell).

## 3. Git und Claude Code installieren

```bash
sudo apt-get update && sudo apt-get install -y git
```

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

Danach die SSH-Verbindung einmal schließen und neu verbinden (Schritt 1), dann testen:

```bash
claude --version
```

## 4. Code holen

```bash
git clone https://github.com/KnaxiLP/SemihStudio.git ~/SemihStudio
```

(Ist der Ordner schon da: `cd ~/SemihStudio && git pull`)

## 5. Darf Claude Admin-Befehle ausführen?

```bash
sudo -n true && echo "sudo ok"
```

- Steht da `sudo ok`, kann Claude die nötigen `sudo`-Befehle selbst ausführen (Claude fragt dich trotzdem
  vorher um Erlaubnis).
- Kommt stattdessen eine Passwort-Meldung, ist das auch in Ordnung: Claude nennt dir dann die Befehle, und
  du führst sie in einem **zweiten SSH-Fenster** selbst aus.

## 6. Claude starten

```bash
cd ~/SemihStudio/server && claude
```

Beim ersten Start meldest du dich an und folgst den Anweisungen auf dem Bildschirm (Link im Browser öffnen).

## 7. Auftrag einfügen

Kopiere diesen Text komplett in Claude:

```text
Richte bitte den SemihStudio-Server auf diesem Raspberry Pi ein. Halte dich genau an CLAUDE.md in diesem
Ordner (Ersteinrichtung, Schritt 0 bis 10) und an die Regeln dort.

- Erkläre mir jeden Schritt kurz auf Deutsch, ich bin kein Profi.
- Am bestehenden Cloudflare Tunnel nur das Nötigste ändern und vorher eine Sicherung anlegen.
- Keine Passwörter oder Schlüssel in den Chat schreiben.
- Wenn ein sudo-Befehl ein Passwort braucht, nenn mir den genauen Befehl, dann führe ich ihn selbst aus.
- Frag mich nach der gewünschten Adresse (Subdomain) und meiner Admin-E-Mail-Adresse.

Zum Schluss sag mir: die öffentliche Server-Adresse, wie ich den Einladungscode anzeige, und was noch offen ist.
```

## Was du am Ende hast

- **Server-Adresse**, z. B. `https://api.deine-domain.de` → schick sie an die Claude-Session, die die App
  pflegt. Dort wird sie eingetragen, und es entsteht eine neue Version von Website, APK und EXE.
- **Admin-Zugang**: steht in `~/semihstudio-admin.txt` → in deinen Passwort-Manager übernehmen, dann die
  Datei löschen (Claude sagt dir, wie).
- **Einladungscode** für Familie und Freunde – anzeigen mit:

  ```bash
  sudo cat /etc/semihstudio/semihstudio.env
  ```

  Gib ihn nur persönlich weiter (siehe [`RECHTLICHES.md`](../RECHTLICHES.md) → „Privater Modus“).

## Später

Server aktualisieren, wenn es Änderungen gibt:

```bash
cd ~/SemihStudio && git pull && sudo ./server/scripts/install.sh
```

Oder Claude im Ordner `~/SemihStudio/server` starten und schreiben: *„Aktualisiere den SemihStudio-Server
nach CLAUDE.md.“*
