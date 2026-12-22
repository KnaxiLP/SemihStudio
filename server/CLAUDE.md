# SemihStudio-Server – Anleitung für Claude (Raspberry Pi + Cloudflare Tunnel)

Du (Claude) läufst auf dem Raspberry Pi des Betreibers. Deine Aufgabe: den SemihStudio-Server
einrichten, aktualisieren oder reparieren. Der Betreiber ist kein Profi – erkläre kurz und auf Deutsch,
was du tust, und frag nach, bevor du etwas an bestehenden Diensten änderst.

## Was ist das?

```
App (Website / Android / Windows)
        │  HTTPS
        ▼
Cloudflare  ──►  cloudflared (Tunnel, läuft schon auf dem Pi)
                        │  http://127.0.0.1:8090
                        ▼
                 PocketBase  (Dienst "semihstudio", /opt/semihstudio)
                 ├─ pb_data/        Datenbank, Uploads, Backups  (NIE löschen!)
                 ├─ pb_hooks/       Server-Logik      (Kopie aus diesem Ordner)
                 └─ pb_migrations/  Datenbank-Schema  (Kopie aus diesem Ordner)

/etc/semihstudio/semihstudio.env    Start-Einladungscode + Ziel der Backup-Kopie (nur root, erzeugt von install.sh)
/opt/semihstudio/scripts/           backup-kopie.sh (täglich per Timer), backup-test.sh (Wiederherstellung testen)
```

- **PocketBase** stellt Konten, Datenbank und API bereit. Version steht in `POCKETBASE_VERSION`.
- Der Server hört **nur auf 127.0.0.1** – von außen ist er ausschließlich über den Cloudflare Tunnel erreichbar.
- **Admin-Zugang nur lokal:** Über den Tunnel sind Admin-Oberfläche (`/_/`) und Admin-Login gesperrt
  (Hook in `pb_hooks/semihstudio.pb.js` + Einstellung `superuserIPs`). Das ist Absicht – nicht „reparieren“.
- **Privater Modus:** Neue Konten nur mit Einladungscode (`PRIVATE_MODE` in `pb_hooks/semih_config.js`).
  So braucht der Betreiber kein Impressum – siehe `RECHTLICHES.md`. Nicht abschalten, ohne das mit dem
  Betreiber zu klären. Der aktuelle Code steht in der Datenbank (Collection `semih_settings`) und wird in der
  App unter „Konto → Admin“ angezeigt und erneuert (Schritt 3b).
- **Admin in der App:** Wer in der App mit derselben (bestätigten) E-Mail-Adresse angemeldet ist wie ein
  Admin-Konto des Servers (Superuser), bekommt in der App den Admin-Bereich (Schritt 3c).
- **Teamleitung + Freischaltung:** Neue Konten sehen die Aufträge erst, wenn die Teamleitung oder der Admin sie
  in der App freischaltet (Feld `approved` im Konto). Die Teamleitung (`role = "lead"`) bestimmt der Admin in der
  App unter Admin → Team. Beide bekommen eine E-Mail, wenn jemand wartet. Nichts davon am Server einstellen.
- **Überwachung von außen:** GitHub prüft alle 30 Minuten `https://<adresse>/api/semih/status` und öffnet bei
  Problemen ein Issue „🚨 Server-Alarm“ (Workflow `.github/workflows/server-check.yml`, siehe „Wartung“).
- Dateien in diesem Ordner: `scripts/install.sh` (installieren/aktualisieren), `semihstudio.service`
  (systemd), `semihstudio-backup-kopie.service`/`.timer` (tägliche Backup-Kopie), `scripts/backup-kopie.sh`,
  `scripts/backup-test.sh`, `pb_hooks/` (Logik in `semihstudio.pb.js`, Hilfsfunktionen in `semih_lib.js`),
  `pb_migrations/`. `AUFTRAG.md` ist die Anleitung für den Betreiber.

## Regeln für dich

1. **Bestehende Dienste nicht kaputt machen.** Der Cloudflare Tunnel wird evtl. schon für andere Seiten genutzt.
   Vor jeder Änderung an der cloudflared-Konfiguration eine Sicherungskopie anlegen und die Änderung zeigen.
2. **Keine Ports im Router öffnen**, PocketBase nie an `0.0.0.0` binden, keine Firewall-Regeln lockern.
3. **Keine Geheimnisse in den Chat schreiben** (Passwörter, SMTP-Schlüssel, Tunnel-Token).
   Erzeugte Passwörter in eine Datei mit `chmod 600` schreiben und dem Betreiber nur den Pfad nennen.
   SMTP-Zugangsdaten trägt der Betreiber selbst im Admin-Bereich ein.
4. **`/opt/semihstudio/pb_data` niemals löschen oder überschreiben** – dort liegen alle Nutzerdaten.
5. Bei Fehlern zuerst die Logs lesen: `journalctl -u semihstudio -n 100 --no-pager`.
6. **sudo:** Prüfe zu Beginn mit `sudo -n true`, ob sudo ohne Passwort geht. Wenn nicht: Gib dem Betreiber
   jeden `sudo`-Befehl einzeln zum Ausführen in einem zweiten SSH-Fenster und lass dir die Ausgabe geben.
   Frag nie nach seinem Passwort.

---

## Ersteinrichtung

### Schritt 0 – Voraussetzungen prüfen

```bash
uname -m                                   # aarch64 (64-Bit) ideal, armv7l geht auch
cat /etc/os-release | head -3
systemctl status cloudflared --no-pager    # Tunnel muss laufen
git --version
sudo -n true && echo "sudo ok"             # sonst: sudo-Befehle macht der Betreiber selbst (Regel 6)
```

Frag den Betreiber:
- **Unter welcher Adresse soll der Server erreichbar sein?** Vorschlag: `api.<seine-domain>`
  (die Domain muss bei Cloudflare liegen, über die auch der Tunnel läuft).
- Läuft auf dem Pi schon etwas auf Port 8090? (`ss -ltnp | grep 8090`) – falls ja, anderen Port nehmen.

### Schritt 1 – Code holen bzw. aktualisieren

Falls das Repo noch nicht auf dem Pi ist:
```bash
git clone https://github.com/KnaxiLP/SemihStudio.git ~/SemihStudio
```
Sonst: `cd ~/SemihStudio && git pull`

### Schritt 2 – Server installieren

```bash
cd ~/SemihStudio
sudo ./server/scripts/install.sh
# anderer Port:  sudo PORT=8095 ./server/scripts/install.sh
```

Das Skript lädt PocketBase (mit Prüfsummen-Kontrolle), legt den Systembenutzer `semihstudio` an,
kopiert Hooks/Migrationen nach `/opt/semihstudio`, richtet den Dienst ein, startet ihn und prüft
`http://127.0.0.1:8090/api/health`. Es ist idempotent (darf mehrfach laufen).

### Schritt 3 – Admin-Konto anlegen (nur beim ersten Mal)

E-Mail-Adresse beim Betreiber erfragen. Passwort zufällig erzeugen und **nicht** im Chat anzeigen:

```bash
ADMIN_EMAIL="admin@beispiel.de"   # vom Betreiber
ADMIN_PW="$(openssl rand -base64 24)"
umask 077; printf 'SemihStudio Admin\nE-Mail: %s\nPasswort: %s\n' "$ADMIN_EMAIL" "$ADMIN_PW" > ~/semihstudio-admin.txt
sudo -u semihstudio /opt/semihstudio/pocketbase superuser upsert "$ADMIN_EMAIL" "$ADMIN_PW" --dir=/opt/semihstudio/pb_data
unset ADMIN_PW
```

Sag dem Betreiber: Zugangsdaten stehen in `~/semihstudio-admin.txt` → in den Passwort-Manager übernehmen,
dann die Datei löschen (`shred -u ~/semihstudio-admin.txt`).

### Schritt 3b – Einladungscode (privater Modus)

`install.sh` hat beim ersten Lauf einen zufälligen Einladungscode erzeugt und in
`/etc/semihstudio/semihstudio.env` gespeichert (nur für root lesbar). Beim ersten Gebrauch übernimmt der Server
ihn in die Datenbank (Collection `semih_settings`). Ab dann gilt der Code aus der Datenbank – der Betreiber
sieht und erneuert ihn **in der App** unter „Konto → Admin-Bereich öffnen“ (dort gibt es auch einen fertigen
Einladungslink zum Verschicken). Nur wer den Code kennt, kann ein Konto erstellen.

Zeig den Code nicht im Chat. Hat der Betreiber den Admin-Bereich in der App noch nicht (Schritt 3c), sieht er den
Start-Code so:

```bash
sudo cat /etc/semihstudio/semihstudio.env
```

Erklär ihm: Den Code/Link nur persönlich an die Leute im Team geben, nicht öffentlich posten.

**Neuen Code setzen** (z. B. wenn er öffentlich geworden ist – bestehende Konten funktionieren weiter):
in der App → Admin-Bereich → „Neuen Code erzeugen“. Notfalls im Admin-Bereich des Servers (Schritt 5) unter
**Collections → semih_settings** den Eintrag `invite_code` ändern. **Nicht** mehr in der `.env`-Datei – die wird
nur noch gelesen, solange es in der Datenbank keinen Code gibt.

Wünscht sich der Betreiber einen eigenen Code: mindestens 12 Zeichen, nur Buchstaben und Zahlen
(Bindestriche erlaubt). Groß-/Kleinschreibung spielt keine Rolle.

### Schritt 3c – Admin in der App

Der Admin-Bereich der App (Einladungslink, Code erneuern, Konten ansehen/löschen) erscheint für jedes Konto,
das mit **derselben bestätigten E-Mail-Adresse** angemeldet ist wie ein Admin-Konto (Superuser) des Servers.
Es muss nichts extra eingestellt werden. Frag den Betreiber, mit welcher E-Mail-Adresse er die App nutzt:

- **Dieselbe wie das Admin-Konto aus Schritt 3:** nichts zu tun. In der App einmal ab- und wieder anmelden →
  unter „Konto“ erscheint „Admin“.
- **Eine andere:** für diese Adresse ein zusätzliches Admin-Konto anlegen (Passwort zufällig, nicht im Chat):
  ```bash
  APP_EMAIL="ich@beispiel.de"   # vom Betreiber
  sudo -u semihstudio /opt/semihstudio/pocketbase superuser upsert "$APP_EMAIL" "$(openssl rand -base64 24)" --dir=/opt/semihstudio/pb_data
  ```
  Das Passwort dieses Admin-Kontos braucht er nicht – er nutzt weiter sein App-Passwort. (Das Admin-Konto
  selbst gilt nur lokal am Pi, siehe Schritt 5.)

Admin-Rechte in der App entfernen: das passende Admin-Konto im Admin-Bereich des Servers unter
**System → Superusers** löschen (mindestens eins muss bleiben).

### Schritt 4 – Cloudflare Tunnel: öffentliche Adresse einrichten

Finde heraus, wie der Tunnel verwaltet wird:

```bash
systemctl cat cloudflared | grep -i ExecStart
ls -l /etc/cloudflared/ ~/.cloudflared/ 2>/dev/null
```

**A) `ExecStart` enthält `--token` → Tunnel wird im Cloudflare-Dashboard verwaltet.**
Das kann nur der Betreiber im Browser machen. Erkläre ihm:
1. dash.cloudflare.com → **Zero Trust** → **Networks** → **Tunnels** → seinen Tunnel → **Bearbeiten**
2. Reiter **Public Hostname** (bzw. „Published application routes“) → **Hinzufügen**
3. Subdomain `api`, Domain wählen, Pfad leer lassen
4. Service: Typ **HTTP**, URL `127.0.0.1:8090`
5. Speichern

**B) Es gibt eine `config.yml` mit `ingress:` → lokal verwaltet.** Dann machst du es:
1. Sicherung: `sudo cp /etc/cloudflared/config.yml /etc/cloudflared/config.yml.bak-$(date +%F)` (Pfad anpassen)
2. Neue Regel **vor** der letzten Regel (`- service: http_status:404`) einfügen:
   ```yaml
     - hostname: api.<domain>
       service: http://127.0.0.1:8090
   ```
3. DNS-Eintrag anlegen: `cloudflared tunnel route dns <tunnel-name-oder-id> api.<domain>`
4. Prüfen: `cloudflared tunnel ingress validate` (ggf. `--config <pfad>`)
5. `sudo systemctl restart cloudflared`

**Danach testen** (kann 1–2 Minuten dauern):
```bash
curl -s https://api.<domain>/api/health                            # {"message":"API is healthy."...}
curl -s -o /dev/null -w "%{http_code}\n" https://api.<domain>/_/    # muss 404 sein (Admin gesperrt)
```

Bekommt die App später Fehler, obwohl `/api/health` im Terminal geht: In Cloudflare für diese Domain
**„Bot Fight Mode“** bzw. „Under Attack Mode“ prüfen – die blockieren App-Anfragen. Dann für
`api.<domain>` eine Ausnahme einrichten (Security → WAF → Custom rules → Skip).

### Schritt 5 – Admin-Bereich öffnen (für den Betreiber)

Der Admin-Bereich ist nur lokal erreichbar. Zwei Wege:
- Am Pi selbst (mit Desktop): Browser → `http://127.0.0.1:8090/_/`
- Vom PC aus per SSH-Weiterleitung:
  ```bash
  ssh -L 8090:127.0.0.1:8090 <benutzer>@<pi-adresse>
  ```
  und dann am PC `http://localhost:8090/_/` öffnen. Anmelden mit den Daten aus Schritt 3.

### Schritt 6 – E-Mail-Versand (SMTP) – Pflicht

Ohne E-Mail können Nutzer ihre Adresse nicht bestätigen und Passwörter nicht zurücksetzen
(die Aufträge sieht man erst nach der Bestätigung).

Empfehlung: **Brevo** (EU, kostenloser Tarif). Der Betreiber:
1. Konto bei brevo.com anlegen, Absender-E-Mail bzw. Domain bestätigen, **Auftragsverarbeitungsvertrag** abschließen
2. Unter „SMTP & API“ einen **SMTP-Schlüssel** erzeugen
3. Im Admin-Bereich → **Settings** → **Application**:
   - Application name: `SemihStudio` (ist schon gesetzt)
   - Application URL: `https://knaxilp.github.io/SemihStudio` (ist schon gesetzt – Links in E-Mails zeigen dorthin)
4. **Settings** → **Mail settings**:
   - Sender name `SemihStudio`, Sender address = bei Brevo bestätigte Adresse
   - „Use SMTP mail server“ an: Host `smtp-relay.brevo.com`, Port `587`, Username + Passwort = Brevo-SMTP-Login/-Schlüssel, TLS: Auto/StartTLS
   - Speichern → **„Send test email“** an die eigene Adresse
5. Den Anbieter in `src/legal/operator.js` → `PROCESSORS.email` eintragen (Datenschutzerklärung!)

### Schritt 7 – Backups

PocketBase macht jeden Tag um 3:00 Uhr **UTC** (4:00/5:00 Uhr deutscher Zeit) ein Backup nach
`/opt/semihstudio/pb_data/backups/` und behält 7. Die liegen aber auf derselben SD-Karte wie alles andere.
Hat der Betreiber einen USB-Stick: **Backup-Kopie auf USB-Stick** einrichten („Wartung & Absicherung“ → W2).
Sonst überspringen und ihm ehrlich sagen: Geht die SD-Karte kaputt, sind die Daten weg.

### Schritt 8 – System aktuell halten

Automatische Sicherheitsupdates einrichten: „Wartung & Absicherung“ → W4.

### Schritt 9 – App mit dem Server verbinden

Die App muss die Server-Adresse kennen. Dafür im Repo:
1. In `.env`: `VITE_API_URL=https://api.<domain>`
2. In `package.json` die `version` erhöhen (z. B. `0.1.0` → `0.2.0`), damit ein neues Release entsteht
3. Committen, als Pull Request auf `main` bringen → GitHub baut Website, APK und EXE neu und erstellt das Release

Wenn auf diesem Pi kein Push-Zugang zu GitHub eingerichtet ist: Gib dem Betreiber einfach die Adresse
`https://api.<domain>` – er gibt sie an die Claude-Session weiter, die die App pflegt.

### Schritt 10 – Abschluss-Check

- [ ] `curl https://api.<domain>/api/health` → healthy
- [ ] `https://api.<domain>/_/` → 404
- [ ] Test-E-Mail aus dem Admin-Bereich ist angekommen
- [ ] Auf der Website mit dem Einladungscode registrieren → Bestätigungs-E-Mail kommt → Link klicken → Auftrag anlegen → auf dem Handy sichtbar
  (erst möglich, wenn die App die Server-Adresse kennt – Schritt 9)
- [ ] Nächster Tag: Backup in `/opt/semihstudio/pb_data/backups/` vorhanden und kopiert
  (`curl -s https://api.<domain>/api/semih/status` → `"backupOk":true,"backupCopyOk":true`)
- [ ] Checkliste in `RECHTLICHES.md` (E-Mail eintragen, Name ist im privaten Modus freiwillig, privater Modus usw.)
  mit dem Betreiber durchgehen
- [ ] Danach „Wartung & Absicherung“ (W1–W6) – Sicherheitsupdates, Wiederherstellungstest, Admin in der App
  (USB-Kopie nur, falls ein Stick da ist)

---

## Wartung & Absicherung

Das hier ist der Teil für den laufenden Betrieb. Der Betreiber startet ihn mit „Auftrag 2“ aus `AUFTRAG.md`.
Geh W1 bis W6 der Reihe nach durch und frag vor jedem Schritt, der etwas außerhalb von SemihStudio ändert
(Datenträger, `/etc/fstab`, Systempakete), ausdrücklich nach. **W2 nur, wenn der Betreiber einen USB-Stick hat**
– sonst überspringen.

### W1 – Server aktualisieren

```bash
cd ~/SemihStudio && git status --short && git pull && sudo ./server/scripts/install.sh
```

- Zeigt `git status` lokale Änderungen: dem Betreiber zeigen und fragen – **nicht** einfach verwerfen.
- Das Skript sichert vorher die Datenbank (`/opt/semihstudio/update-backups/`, die letzten 3), kopiert neue
  Hooks/Migrationen und Skripte, aktualisiert PocketBase falls `POCKETBASE_VERSION` geändert wurde, richtet
  den Timer für die Backup-Kopie ein und startet neu. Neue Datenbank-Migrationen laufen beim Start automatisch.
- Danach prüfen:
  ```bash
  curl -s http://127.0.0.1:8090/api/semih/status   # {"status":"ok","backupOk":...,"backupCopyOk":...}
  systemctl list-timers semihstudio-backup-kopie.timer --no-pager
  ```
  `backupOk`: `true` = jüngstes Backup jünger als 30 Stunden, `false` = zu alt/keins,
  `null` = Server ist frisch installiert, erstes Backup steht noch aus.
  `backupCopyOk`: wie oben für die Kopie auf dem USB-Stick, `null` = keine Kopie eingerichtet (W2).
  `apiVersion`: `4` = Server ist aktuell (`3` = ohne Teamleitung/Freischaltung, `2` = ohne Aufträge,
  `1` bzw. 404 = noch älter → W1 erneut). Beim Update auf 4 werden alle schon bestätigten Konten automatisch
  freigeschaltet.
  Danach in der App einmal ab- und wieder anmelden und den neuen Nutzungsbedingungen zustimmen.

### W2 – Backup-Kopie auf USB-Stick (optional)

Ziel: Jeden Morgen um 6:30 Uhr kopiert `semihstudio-backup-kopie.timer` die PocketBase-Backups auf einen
USB-Stick (oder eine USB-Festplatte), der dauerhaft am Pi steckt. Geht die SD-Karte kaputt, sind die Daten
noch da. Das Skript kopiert nur, wenn wirklich ein **eigener** Datenträger eingehängt ist – sonst bricht es ab,
damit die Kopie nicht unbemerkt auf der SD-Karte landet.

1. Betreiber steckt den Stick ein (8 GB reichen). Dann:
   ```bash
   lsblk -o NAME,SIZE,FSTYPE,LABEL,MOUNTPOINTS
   ```
   Den Stick mit dem Betreiber eindeutig identifizieren (Größe/Name; meist `sda` mit Partition `sda1`).
   **Niemals** `mmcblk0` (SD-Karte) oder die Systemplatte anfassen. Ist der Pi von einer USB-SSD gebootet,
   ist das `sda` – dann ist der Stick `sdb`.
2. **Formatieren nur nach ausdrücklichem OK** – dabei wird alles auf dem Stick gelöscht. Empfohlen: ext4.
   ```bash
   sudo umount /dev/sdX1 2>/dev/null   # falls der Desktop den Stick automatisch eingehängt hat (/media/...)
   # Nur wenn der Stick noch keine Partition hat (parted fehlt? sudo apt-get install -y parted):
   sudo parted /dev/sdX --script mklabel gpt mkpart backup ext4 0% 100%
   sudo mkfs.ext4 -L semih-backup /dev/sdX1
   ```
   Ist schon ext4 drauf und der Betreiber will die Daten behalten: nicht formatieren, einfach weiter.
3. Fest einhängen unter `/mnt/backup` (per UUID, `nofail` = Pi startet auch ohne Stick):
   ```bash
   sudo mkdir -p /mnt/backup
   UUID="$(sudo blkid -s UUID -o value /dev/sdX1)"; echo "$UUID"
   sudo cp /etc/fstab "/etc/fstab.bak-$(date +%F)"
   echo "UUID=$UUID /mnt/backup ext4 defaults,nofail,x-systemd.device-timeout=10 0 2" | sudo tee -a /etc/fstab
   sudo systemctl daemon-reload && sudo mount /mnt/backup && findmnt /mnt/backup
   ```
   (Anderes Dateisystem als ext4: `ext4` in der fstab-Zeile durch den Typ aus `lsblk` ersetzen.)
4. Ziel eintragen:
   ```bash
   sudo mkdir -p /mnt/backup/semihstudio
   sudo sed -i '/^#\? *BACKUP_COPY_DIR=/d' /etc/semihstudio/semihstudio.env
   echo 'BACKUP_COPY_DIR=/mnt/backup/semihstudio' | sudo tee -a /etc/semihstudio/semihstudio.env > /dev/null
   ```
5. Einmal von Hand ausführen und prüfen:
   ```bash
   sudo /opt/semihstudio/scripts/backup-kopie.sh
   ls -l /mnt/backup/semihstudio/
   curl -s http://127.0.0.1:8090/api/semih/status        # "backupCopyOk":true
   ```
   Gibt es noch gar kein Backup (frische Installation), meldet das Skript das. Dann im Admin-Bereich
   (Schritt 5) unter **Settings → Backups** auf **„New backup“** klicken und das Skript noch einmal starten.

Kopien bleiben 30 Tage auf dem Stick, ältere löscht das Skript. Logs:
`journalctl -u semihstudio-backup-kopie -n 50 --no-pager`.

### W3 – Wiederherstellung testen

Ein Backup ist nur etwas wert, wenn es sich zurückspielen lässt. Das Test-Skript startet eine **getrennte**
PocketBase-Instanz auf Port 8099 mit einer Kopie des Backups, zählt Konten und Aufträge und räumt danach alles
weg. Der laufende Server und seine Daten werden **nicht** angefasst.

```bash
sudo /opt/semihstudio/scripts/backup-test.sh                                  # jüngstes Backup
sudo /opt/semihstudio/scripts/backup-test.sh /mnt/backup/semihstudio/<datei>.zip   # Kopie vom Stick
```

Erwartet: `✅ Wiederherstellung funktioniert: N Konten, M Aufträge, K App-Daten.` Empfehlung: alle paar
Monate einmal, und immer nach größeren Server-Updates. Gibt es noch kein Backup (frisch installiert): im
Admin-Bereich unter **Settings → Backups** auf **„New backup“** klicken und dann testen.

**Echte Wiederherstellung** (nur im Notfall und nur nach ausdrücklichem OK des Betreibers – ersetzt **alle**
aktuellen Daten): Admin-Bereich → Settings → Backups → beim gewünschten Backup „Restore“. Liegt das Backup
nur auf dem Stick: vorher nach `/opt/semihstudio/pb_data/backups/` kopieren
(`sudo install -o semihstudio -g "$(id -gn semihstudio)" -m 0640 <datei>.zip /opt/semihstudio/pb_data/backups/`).

### W4 – Automatische Sicherheitsupdates

Betrifft das ganze System (auch andere Dienste auf dem Pi) → vorher fragen.

```bash
sudo apt-get update && sudo apt-get install -y unattended-upgrades
sudo dpkg-reconfigure -f noninteractive unattended-upgrades
cat /etc/apt/apt.conf.d/20auto-upgrades        # beide Werte "1"
sudo unattended-upgrade --dry-run 2>&1 | tail -5
```

- **Kein automatischer Neustart**: `Unattended-Upgrade::Automatic-Reboot` bleibt `false` (Standard), weil
  auf dem Pi evtl. noch andere Dienste laufen. Gibt es `/var/run/reboot-required`, sag dem Betreiber, dass er
  zu einer passenden Zeit `sudo reboot` machen soll. SemihStudio und cloudflared starten danach von selbst.
- Tipp für den Betreiber: SD-Karten gehen bei Dauerbetrieb irgendwann kaputt – eine SSD am USB-Port ist
  deutlich zuverlässiger.

### W5 – Überwachung (läuft auf GitHub, nichts zu installieren)

Der GitHub-Workflow `server-check.yml` ruft alle 30 Minuten `https://<adresse>/api/semih/status` auf (die
Adresse kommt aus `VITE_API_URL` in `.env`). Ist der Server 3 Versuche lang nicht erreichbar, das jüngste
Backup älter als 30 Stunden oder die USB-Kopie veraltet, öffnet er ein Issue **„🚨 Server-Alarm: …“** – GitHub
schickt dem Betreiber dazu eine E-Mail. Sobald alles wieder läuft, schließt sich das Issue von selbst.

- Selbst prüfen: `curl -s https://<adresse>/api/semih/status`
- Test-Alarm: GitHub → Actions → „Server-Überwachung“ → „Run workflow“ → Haken bei „Test-Alarm“.
- GitHub pausiert geplante Workflows, wenn 60 Tage lang nichts im Repo passiert ist. Dann kommt eine
  E-Mail von GitHub – unter Actions → „Server-Überwachung“ → „Enable workflow“ wieder einschalten.

### W6 – Admin-Bereich in der App prüfen

Nach W1 kennt der Server die Konto-Funktionen. Prüf mit dem Betreiber Schritt 3c: Er meldet sich in der App ab und
wieder an → unter „Konto“ steht „Admin“ → „Admin-Bereich öffnen“ zeigt Einladungslink und Kontenliste.

## Fehlersuche

| Problem | Prüfen |
|---|---|
| Dienst startet nicht | `journalctl -u semihstudio -n 100 --no-pager`, `systemctl status semihstudio` |
| Port belegt | `ss -ltnp \| grep 8090` → `sudo PORT=8095 ./server/scripts/install.sh` und Tunnel-Ziel anpassen |
| Von außen nicht erreichbar | `systemctl status cloudflared`, Hostname/Ziel im Tunnel, `curl http://127.0.0.1:8090/api/health` lokal |
| „Neue Konten sind gerade nicht möglich“ | Kein Code eingerichtet → in der App: Admin-Bereich → „Neuen Code erzeugen“. Ohne App-Admin: `sudo ./server/scripts/install.sh` erneut ausführen (erzeugt einen Start-Code) |
| „Der Einladungscode stimmt nicht“ | Aktuellen Code in der App unter Admin-Bereich prüfen (der Code in der `.env` ist nur der Start-Code und evtl. veraltet) |
| Kein „Admin“ in der App | E-Mail des App-Kontos bestätigt und gleich einem Superuser? (Schritt 3c). `curl -s http://127.0.0.1:8090/api/semih/status` muss `"apiVersion":4` zeigen, sonst W1. In der App ab- und wieder anmelden |
| App: „Kommt mit dem nächsten Server-Update“ | Server noch alt → W1 |
| Neues Konto sieht keine Aufträge („Warte auf die Freischaltung“) | Absicht: Teamleitung oder Admin schaltet es in der App unter Admin → Team frei. Notfalls im Admin-Bereich des Servers (Schritt 5) unter Collections → users beim Konto `approved` anhaken |
| Teamleitung/Admin bekommt keine Mail „wartet auf Freischaltung“ | Mail-Einstellungen prüfen (Admin → Settings → Mail settings → Test-E-Mail), Logs: `journalctl -u semihstudio -n 100 --no-pager` (Eintrag „E-Mail nicht gesendet“) |
| Registrierung schlägt fehl („Bitte stimme … zu“) | `TERMS_VERSION` in `pb_hooks/semih_config.js` muss zu `LEGAL_VERSION` in `src/legal/operator.js` passen |
| Keine E-Mails | Admin → Settings → Mail settings → Test-E-Mail; Logs: Admin → Logs |
| „Zu viele Versuche“ | Absichtlicher Schutz (Rate-Limits, Admin → Settings → Rate limiting). Kurz warten. |
| Admin-Bereich über Internet geht nicht | Absicht. Nur lokal bzw. per SSH-Weiterleitung (Schritt 5). |
| Alarm „Server nicht erreichbar“ | Pi an, Strom, Internet? `systemctl status semihstudio cloudflared --no-pager`, `curl http://127.0.0.1:8090/api/health`, Logs (Regel 5). Läuft lokal alles und der Prüflauf zeigt `HTTP 403`: Cloudflare-Bot-Schutz blockiert GitHub → Ausnahme wie in Schritt 4 (WAF → Skip) |
| Alarm „Kein Backup in den letzten 30 Stunden“ | `ls -l /opt/semihstudio/pb_data/backups/`, `df -h /opt` (voll?), Admin → Settings → Backups → automatische Backups an (`0 3 * * *`)? |
| Alarm „Backup-Kopie … älter als 30 Stunden“ | Stick eingehängt? `findmnt /mnt/backup`. Logs: `journalctl -u semihstudio-backup-kopie -n 50 --no-pager`. Dann `sudo /opt/semihstudio/scripts/backup-kopie.sh` von Hand |
| `backup-kopie.sh`: „liegt nicht auf einem eigenen Datenträger“ | Stick nicht eingehängt → `sudo mount /mnt/backup` (fstab-Eintrag aus W2). Stick kaputt → neuen nach W2 einrichten |

## Neue Daten-Arten hinzufügen

Für neue Funktionen der App, die etwas online speichern sollen, gibt es zwei Wege:
- **Einfach:** Die Collection `user_data` (Schlüssel → beliebiges JSON pro Konto). In der App:
  `saveData('schluessel', wert)` / `loadData('schluessel')` aus `src/api.js`. Kein Server-Update nötig
  (nur online).
- **Eigene Collection:** neue Migrationsdatei in `pb_migrations/`. Vorlagen: nur für einen selbst → `user_data`
  in `1797811200_semihstudio_init.js` (Feld `user`, Regeln `user = @request.auth.id`); fürs ganze Team →
  `orders` in `1797984000_semihstudio_auftraege.js` (Feld `created_by`, Team-Regeln),
  den Export in `pb_hooks/semihstudio.pb.js` ergänzen und die Datenschutzerklärung anpassen.
  Danach Server aktualisieren (siehe oben). In der App mit `syncedCollection('name')` aus `src/sync.js`
  nutzen (Team-Daten mit `{ owner: 'created_by' }`) – dann funktioniert sie automatisch auch offline
  (Beispiel: `src/orders.js`).
