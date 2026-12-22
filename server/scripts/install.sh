#!/usr/bin/env bash
# SemihStudio-Server (PocketBase) auf dem Raspberry Pi installieren ODER aktualisieren.
# Kann beliebig oft ausgeführt werden.
#
#   cd ~/SemihStudio && git pull && sudo ./server/scripts/install.sh
#
# Optional anderer Port (Standard 8090):  sudo PORT=8095 ./server/scripts/install.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$(dirname "$SCRIPT_DIR")"
INSTALL_DIR=/opt/semihstudio
CONFIG_DIR=/etc/semihstudio
ENV_FILE="$CONFIG_DIR/semihstudio.env"
SERVICE=semihstudio
SERVICE_USER=semihstudio
PORT="${PORT:-8090}"
PB_VERSION="$(tr -d '[:space:]' < "$SERVER_DIR/POCKETBASE_VERSION")"

say() { printf '\n\033[1;35m==> %s\033[0m\n' "$*"; }
fail() { printf '\n\033[1;31mFEHLER: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || fail "Bitte mit sudo ausführen: sudo $0"

# --------------------------------------------------------------------------- Architektur
case "$(uname -m)" in
  aarch64 | arm64) ARCH=arm64 ;;
  armv7l) ARCH=armv7 ;;
  x86_64 | amd64) ARCH=amd64 ;;
  *) fail "Nicht unterstützte Architektur: $(uname -m). Benötigt wird ein Raspberry Pi 3, 4 oder 5 (am besten mit 64-Bit-System)." ;;
esac
say "System: $(uname -m) -> PocketBase linux_${ARCH}, Version ${PB_VERSION}, Port ${PORT}"

# --------------------------------------------------------------------------- Werkzeuge
missing=()
for tool in curl unzip sha256sum; do command -v "$tool" > /dev/null || missing+=("$tool"); done
if [ ${#missing[@]} -gt 0 ]; then
  say "Installiere: ${missing[*]}"
  apt-get update -qq
  apt-get install -y -qq curl unzip coreutils
fi

# --------------------------------------------------------------------------- Benutzer + Ordner
if ! id "$SERVICE_USER" > /dev/null 2>&1; then
  say "Lege Systembenutzer '$SERVICE_USER' an"
  useradd --system --home-dir "$INSTALL_DIR" --no-create-home --shell /usr/sbin/nologin "$SERVICE_USER"
fi
install -d -m 0755 -o root -g root "$INSTALL_DIR"
install -d -m 0700 -o "$SERVICE_USER" -g "$SERVICE_USER" "$INSTALL_DIR/pb_data"

# --------------------------------------------------------------------------- Port frei?
if command -v ss > /dev/null && ! systemctl is-active --quiet "$SERVICE" \
  && grep -q LISTEN <<< "$(ss -ltn "( sport = :$PORT )")"; then
  fail "Port $PORT ist schon belegt (ss -ltnp | grep $PORT). Anderen Port wählen: sudo PORT=8095 $0"
fi

# --------------------------------------------------------------------------- PocketBase herunterladen
CURRENT=""
if [ -x "$INSTALL_DIR/pocketbase" ]; then
  CURRENT="$("$INSTALL_DIR/pocketbase" --version 2> /dev/null | awk '{print $3}')"
fi
if [ "$CURRENT" != "$PB_VERSION" ]; then
  say "Lade PocketBase ${PB_VERSION} (installiert: ${CURRENT:-nichts})"
  TMP="$(mktemp -d)"
  trap 'rm -rf "$TMP"' EXIT
  BASE_URL="https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}"
  ZIP="pocketbase_${PB_VERSION}_linux_${ARCH}.zip"
  curl -fsSL --retry 3 -o "$TMP/$ZIP" "$BASE_URL/$ZIP"
  curl -fsSL --retry 3 -o "$TMP/checksums.txt" "$BASE_URL/checksums.txt"
  (cd "$TMP" && grep " ${ZIP}\$" checksums.txt | sha256sum -c --status) || fail "Prüfsumme von $ZIP stimmt nicht – Abbruch."
  unzip -o -q "$TMP/$ZIP" pocketbase -d "$TMP/bin"
  install -m 0755 -o root -g root "$TMP/bin/pocketbase" "$INSTALL_DIR/pocketbase.new"
else
  say "PocketBase ${PB_VERSION} ist bereits installiert"
fi

# --------------------------------------------------------------------------- Dienst stoppen + Sicherung
if systemctl is-active --quiet "$SERVICE"; then
  say "Stoppe Dienst für das Update"
  systemctl stop "$SERVICE"
fi
if [ -f "$INSTALL_DIR/pb_data/data.db" ]; then
  STAMP="$(date +%Y%m%d-%H%M%S)"
  say "Sicherung der Datenbank vor dem Update: $INSTALL_DIR/update-backups/$STAMP"
  install -d -m 0700 "$INSTALL_DIR/update-backups/$STAMP"
  cp -a "$INSTALL_DIR"/pb_data/*.db* "$INSTALL_DIR/update-backups/$STAMP/"
  # nur die letzten 3 Update-Sicherungen behalten
  find "$INSTALL_DIR/update-backups" -mindepth 1 -maxdepth 1 -type d | sort -r | tail -n +4 | xargs -r rm -rf
fi
[ -f "$INSTALL_DIR/pocketbase.new" ] && mv -f "$INSTALL_DIR/pocketbase.new" "$INSTALL_DIR/pocketbase"

# --------------------------------------------------------------------------- Hooks + Migrationen
say "Kopiere Server-Logik (pb_hooks) und Datenbank-Schema (pb_migrations)"
for dir in pb_hooks pb_migrations; do
  rm -rf "${INSTALL_DIR:?}/$dir"
  cp -R "$SERVER_DIR/$dir" "$INSTALL_DIR/$dir"
  chown -R root:root "$INSTALL_DIR/$dir"
  chmod -R u=rwX,go=rX "$INSTALL_DIR/$dir"
done

# Wartungs-Skripte (Backup-Kopie, Wiederherstellungstest) – nur root darf sie ändern
install -d -m 0755 -o root -g root "$INSTALL_DIR/scripts"
install -m 0755 -o root -g root "$SERVER_DIR/scripts/backup-kopie.sh" "$SERVER_DIR/scripts/backup-test.sh" "$INSTALL_DIR/scripts/"

# --------------------------------------------------------------------------- Einladungscode
# Nur root kann die Datei lesen; systemd gibt den Code beim Start an den Dienst weiter.
install -d -m 0700 -o root -g root "$CONFIG_DIR"
if [ ! -f "$ENV_FILE" ]; then
  say "Erzeuge Einladungscode für neue Konten ($ENV_FILE)"
  CODE="$(tr -dc 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' < /dev/urandom | head -c 12 || true)"
  [ ${#CODE} -eq 12 ] || fail "Konnte keinen Einladungscode erzeugen."
  (
    umask 077
    cat > "$ENV_FILE" << EOF
# SemihStudio – Einstellungen für den Server (nur für root lesbar)
# Start-Einladungscode für neue Konten (privater Modus). Der Server übernimmt ihn beim ersten Gebrauch in die
# Datenbank – danach den Code in der App unter Konto -> Admin-Bereich ansehen und erneuern (server/CLAUDE.md, 3b).
SEMIH_INVITE_CODE=${CODE:0:4}-${CODE:4:4}-${CODE:8:4}
EOF
  )
  unset CODE
fi
# Platzhalter für die Backup-Kopie auf USB-Stick (wird in server/CLAUDE.md → Wartung eingerichtet)
if ! grep -q 'BACKUP_COPY_DIR' "$ENV_FILE"; then
  cat >> "$ENV_FILE" << 'EOF'

# Backup-Kopie auf USB-Stick/-Platte (siehe server/CLAUDE.md → Wartung), z. B.:
# BACKUP_COPY_DIR=/mnt/backup/semihstudio
EOF
fi
chown root:root "$ENV_FILE"
chmod 0600 "$ENV_FILE"

# --------------------------------------------------------------------------- systemd
say "Richte Systemdienst '$SERVICE' ein"
sed "s/__PORT__/${PORT}/g" "$SERVER_DIR/semihstudio.service" > "/etc/systemd/system/${SERVICE}.service"
# Tägliche Backup-Kopie (macht nichts, solange BACKUP_COPY_DIR nicht gesetzt ist)
install -m 0644 "$SERVER_DIR/semihstudio-backup-kopie.service" "$SERVER_DIR/semihstudio-backup-kopie.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --quiet "$SERVICE"
systemctl enable --quiet --now semihstudio-backup-kopie.timer
systemctl start "$SERVICE"

# --------------------------------------------------------------------------- Läuft er?
say "Warte auf den Server"
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${PORT}/api/health" > /dev/null 2>&1; then
    say "✅ SemihStudio-Server läuft auf http://127.0.0.1:${PORT} (Version $("$INSTALL_DIR/pocketbase" --version | awk '{print $3}'))"
    cat << EOF

Einladungscode: in der App unter Konto -> Admin-Bereich (Start-Code: sudo cat ${ENV_FILE})

Nächste Schritte (siehe server/CLAUDE.md):
  - Admin-Konto anlegen (nur beim ersten Mal)
  - Cloudflare Tunnel: öffentlichen Hostnamen auf http://127.0.0.1:${PORT} zeigen lassen
  - E-Mail-Versand (SMTP) im Admin-Bereich einrichten
Logs ansehen:  journalctl -u ${SERVICE} -n 100 --no-pager
EOF
    exit 0
  fi
  sleep 1
done

journalctl -u "$SERVICE" -n 50 --no-pager || true
fail "Der Server antwortet nicht. Siehe Log oben."
