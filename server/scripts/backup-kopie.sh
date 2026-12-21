#!/usr/bin/env bash
# SemihStudio – Backups auf einen zweiten Datenträger kopieren (USB-Stick/-Platte), damit sie einen Ausfall der SD-Karte überleben.
#
# Das Ziel steht in /etc/semihstudio/semihstudio.env, z. B.:
#   BACKUP_COPY_DIR=/mnt/backup/semihstudio
# Ohne diese Zeile macht das Skript nichts.
#
# Läuft täglich um 6:30 Uhr (semihstudio-backup-kopie.timer, nach dem PocketBase-Backup um 3:00 UTC).
# Von Hand:  sudo /opt/semihstudio/scripts/backup-kopie.sh
#
# - kopiert neue Backups (nichts wird überschrieben), prüft jede Kopie Byte für Byte
# - behält auf dem Ziel die Backups der letzten 30 Tage (auf dem Pi selbst nur 7)
# - kopiert nur, wenn das Ziel auf einem EIGENEN Laufwerk liegt (sonst würde auf die SD-Karte/SSD kopiert)
# - meldet Erfolg über /opt/semihstudio/pb_data/.semih-backup-copy → die Überwachung (GET /api/semih/status)
#   schlägt Alarm, wenn die Kopie älter als 30 Stunden ist
set -euo pipefail

ENV_FILE=/etc/semihstudio/semihstudio.env
SOURCE=/opt/semihstudio/pb_data/backups
MARKER=/opt/semihstudio/pb_data/.semih-backup-copy
KEEP_DAYS=30

fail() { echo "FEHLER: $*" >&2; exit 1; }

DEST="$(grep -oP '^BACKUP_COPY_DIR=\K.*' "$ENV_FILE" 2> /dev/null | tail -n 1 || true)"
DEST="${DEST%/}"
if [ -z "$DEST" ]; then
  echo "Keine Backup-Kopie eingerichtet (BACKUP_COPY_DIR in $ENV_FILE) – nichts zu tun."
  exit 0
fi
case "$DEST" in
  /*) ;;
  *) fail "BACKUP_COPY_DIR muss ein absoluter Pfad sein: $DEST" ;;
esac

# Ziel muss auf einem anderen Laufwerk liegen als die Daten (Stick eingesteckt und eingehängt?)
probe="$DEST"
while [ ! -e "$probe" ]; do probe="$(dirname "$probe")"; done
dest_mount="$(findmnt -n -o TARGET --target "$probe" | head -n 1)"
source_mount="$(findmnt -n -o TARGET --target "$SOURCE" | head -n 1)"
if [ "$dest_mount" = "/" ] || [ "$dest_mount" = "$source_mount" ]; then
  fail "$DEST liegt nicht auf einem eigenen Laufwerk (eingehängt: $dest_mount). Ist der USB-Stick eingesteckt und eingehängt?"
fi

mkdir -p "$DEST"

newest=""
copied=0
for file in "$SOURCE"/*.zip; do
  [ -e "$file" ] || continue
  name="$(basename "$file")"
  if [ -z "$newest" ] || [ "$file" -nt "$newest" ]; then newest="$file"; fi
  if [ -f "$DEST/$name" ] && cmp -s "$file" "$DEST/$name"; then
    continue
  fi
  cp "$file" "$DEST/.$name.teil"
  cmp -s "$file" "$DEST/.$name.teil" || fail "Kopie von $name ist fehlerhaft (Laufwerk defekt?)"
  mv -f "$DEST/.$name.teil" "$DEST/$name"
  copied=$((copied + 1))
done
sync

[ -n "$newest" ] || fail "Keine Backups in $SOURCE gefunden – läuft das tägliche PocketBase-Backup?"

# Alte Kopien aufräumen
find "$DEST" -maxdepth 1 -name '*.zip' -mtime +"$KEEP_DAYS" -delete

# Erfolg melden (nur wenn das neueste Backup sicher auf dem Ziel liegt)
cmp -s "$newest" "$DEST/$(basename "$newest")" || fail "Neuestes Backup fehlt auf dem Ziel."
touch "$MARKER"
echo "Backup-Kopie ok: $copied neu kopiert, $(find "$DEST" -maxdepth 1 -name '*.zip' | wc -l) Backups in $DEST, freier Platz: $(df -h --output=avail "$DEST" | tail -n 1 | tr -d ' ')"
