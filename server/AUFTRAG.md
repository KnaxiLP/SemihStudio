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
- **Einladungscode** für die Leute im Team – anzeigen mit:

  ```bash
  sudo cat /etc/semihstudio/semihstudio.env
  ```

  Gib ihn nur persönlich weiter (siehe [`RECHTLICHES.md`](../RECHTLICHES.md) → „Privater Modus“).

## Auftrag 2 – Update, Wartung & Absicherung (einmal, nach der Einrichtung)

Bringt den Server auf den neuesten Stand (damit gehen in der App: **Aufträge**, Admin-Panel mit Einladungslink,
Profil, E-Mail ändern, überall abmelden) und sichert ihn ab. Dauer: etwa 15–20 Minuten.
Danach in der App einmal ab- und wieder anmelden und den neuen Nutzungsbedingungen zustimmen.

1. Per SSH verbinden (Schritt 1 oben)
2. Neuen Stand holen und Claude starten (sonst liest Claude die alte Anleitung):
   `cd ~/SemihStudio && git pull && cd server && claude`
3. Diesen Text komplett einfügen:

```text
Bitte führe auf diesem Pi „Wartung & Absicherung“ aus CLAUDE.md durch. Die Datei wurde gerade per git pull
aktualisiert – lies sie bitte zuerst komplett. Dann der Reihe nach:

1. W1: Server auf den neuesten Stand bringen. Lokale Änderungen im Repo nicht verwerfen, sondern mir zeigen.
2. W2 überspringen – ich habe keinen USB-Stick.
3. W3: Wiederherstellung mit dem jüngsten Backup testen.
4. W4: Automatische Sicherheitsupdates einrichten, ohne automatischen Neustart.
5. W6: Admin-Bereich in der App – frag mich, mit welcher E-Mail-Adresse ich die App nutze, und richte es
   nach Schritt 3c ein.
6. Zum Schluss den Status von außen abfragen (https://semih.knaxi.eu/api/semih/status) und mir in einfachen
   Worten sagen, was die Werte bedeuten und ob noch etwas offen ist.

Wie immer: andere Dienste auf dem Pi nicht anfassen, keine Passwörter in den Chat, und wenn sudo ein
Passwort will, nenn mir den genauen Befehl.
```

Danach hast du:

- in der App unter **Konto → Admin-Bereich** einen fertigen **Einladungslink** zum Verschicken (statt Code
  abtippen), kannst den Code erneuern und siehst, wer ein Konto hat
- **automatische Sicherheitsupdates** für den Pi (neu starten musst du ihn selbst, wenn Claude es sagt)
- die Gewissheit, dass sich ein Backup **wirklich zurückspielen** lässt
- eine **Überwachung**: GitHub prüft alle 30 Minuten, ob der Server läuft und die Backups aktuell sind.
  Wenn nicht, bekommst du eine E-Mail „🚨 Server-Alarm“ (siehe unten).

**Ohne USB-Stick** liegen die Backups nur auf der SD-Karte des Pi. Geht die kaputt, sind alle Konten weg.
Ein USB-Stick (ab ca. 5 €) lässt sich jederzeit nachrüsten: Stick einstecken und Claude sagen
*„Richte W2 aus CLAUDE.md ein.“*

## Auftrag 3 – Update „Teamleitung & Freischaltung“ (App 0.6.0)

Mit 0.6.0 gibt es zwei Rollen: **du als Admin** (Technik, alles) und eine **Teamleitung**, die neue Konten
freischaltet. Dafür braucht der Server ein Update. Dauer: etwa 5 Minuten.

1. Per SSH verbinden (Schritt 1 oben)
2. Neuen Stand holen und Claude starten: `cd ~/SemihStudio && git pull && cd server && claude`
3. Diesen Text einfügen:

```text
Die CLAUDE.md wurde gerade per git pull aktualisiert. Bitte führe W1 aus CLAUDE.md aus (Server aktualisieren).
Danach muss http://127.0.0.1:8090/api/semih/status "apiVersion":4 zeigen. Sag mir kurz, ob alles geklappt hat.
Wie immer: andere Dienste nicht anfassen, keine Passwörter in den Chat.
```

Danach in der App: einmal den **neuen Nutzungsbedingungen zustimmen**. Dann unter **Admin → Team** bei deinem
Kumpel auf **„Zur Teamleitung machen“** tippen (er muss dafür schon ein Konto haben und freigeschaltet sein).
Alle, die schon ein bestätigtes Konto hatten, bleiben automatisch im Team.

## Wenn eine Alarm-E-Mail kommt

Auf GitHub ist dann ein Issue „🚨 Server-Alarm: …“ offen. Darin steht, was los ist und was du prüfen kannst.
Am einfachsten: Claude auf dem Pi starten und schreiben:

*„Die Server-Überwachung meldet: <Text aus dem Issue>. Prüfe das nach CLAUDE.md (Fehlersuche).“*

Sobald alles wieder läuft, schließt sich das Issue innerhalb einer halben Stunde von selbst.

## Später

Server aktualisieren, wenn es Änderungen gibt:

```bash
cd ~/SemihStudio && git pull && sudo ./server/scripts/install.sh
```

Oder Claude im Ordner `~/SemihStudio/server` starten und schreiben: *„Aktualisiere den SemihStudio-Server
nach CLAUDE.md.“*

Alle paar Monate einmal testen, ob sich die Backups zurückspielen lassen:

```bash
sudo /opt/semihstudio/scripts/backup-test.sh
```
