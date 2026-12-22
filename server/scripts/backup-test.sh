#!/usr/bin/env bash
# SemihStudio – Wiederherstellung eines Backups testen, OHNE den laufenden Server anzufassen.
#
#   sudo /opt/semihstudio/scripts/backup-test.sh                 # neuestes Backup auf dem Pi
#   sudo /opt/semihstudio/scripts/backup-test.sh /pfad/zu.zip    # z. B. eine Kopie vom USB-Stick
#
# Entpackt das Backup in einen Testordner, startet PocketBase damit auf Port 8099 (nur lokal) und zählt
# Konten, Aufträge und App-Daten. Danach wird alles wieder gelöscht. Es werden keine E-Mails verschickt.
set -euo pipefail

INSTALL_DIR=/opt/semihstudio
PB="$INSTALL_DIR/pocketbase"
PORT=8099

fail() { echo "FEHLER: $*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || fail "Bitte mit sudo ausführen: sudo $0"
command -v unzip > /dev/null || fail "unzip fehlt (sudo apt-get install -y unzip)"

BACKUP="${1:-$(find "$INSTALL_DIR/pb_data/backups" -maxdepth 1 -name '*.zip' -printf '%T@ %p\n' 2> /dev/null | sort -nr | head -n 1 | cut -d' ' -f2-)}"
[ -n "$BACKUP" ] && [ -f "$BACKUP" ] || fail "Kein Backup gefunden. Das erste entsteht nachts um 3:00 UTC (oder im Admin-Bereich → Settings → Backups)."
if curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$PORT/"; then
  fail "Port $PORT ist schon belegt."
fi

TMP="$(mktemp -d /tmp/semihstudio-wiederherstellung.XXXXXX)"
PID=""
cleanup() {
  [ -n "$PID" ] && kill "$PID" 2> /dev/null && wait "$PID" 2> /dev/null
  rm -rf "$TMP"
}
trap cleanup EXIT

echo "Teste Backup: $BACKUP ($(du -h "$BACKUP" | cut -f1), vom $(date -r "$BACKUP" '+%d.%m.%Y %H:%M'))"
unzip -q "$BACKUP" -d "$TMP/pb_data" || fail "Backup lässt sich nicht entpacken – Datei beschädigt?"
[ -f "$TMP/pb_data/data.db" ] || fail "Im Backup fehlt die Datenbank (data.db)."

# Nur ein Zähl-Hook – die normale Server-Logik (E-Mails, Hooks) läuft im Test nicht
mkdir -p "$TMP/hooks"
cat > "$TMP/hooks/zaehlen.pb.js" << 'HOOK'
routerAdd("GET", "/wiederherstellung-test", (e) => {
  const count = (name) => {
    try { return $app.countRecords(name); } catch (_) { return -1; }
  };
  return e.json(200, {
    konten: count("users"),
    auftraege: count("orders"), // -1 = Backup von vor Version 0.5.0 (noch keine Aufträge)
    notizen: count("notes"),
    app_daten: count("user_data"),
  });
});
HOOK

"$PB" serve --http="127.0.0.1:$PORT" --dir="$TMP/pb_data" --hooksDir="$TMP/hooks" \
  --migrationsDir="$INSTALL_DIR/pb_migrations" --automigrate=false --hooksWatch=false > "$TMP/log" 2>&1 &
PID=$!

for _ in $(seq 1 30); do
  curl -fs -o /dev/null "http://127.0.0.1:$PORT/api/health" && break
  kill -0 "$PID" 2> /dev/null || { cat "$TMP/log" >&2; fail "PocketBase startet mit diesem Backup nicht."; }
  sleep 1
done

RESULT="$(curl -fs "http://127.0.0.1:$PORT/wiederherstellung-test")" || { cat "$TMP/log" >&2; fail "Testabfrage fehlgeschlagen."; }
num() { grep -oP "\"$1\":\K-?[0-9]+" <<< "$RESULT"; }
[ "$(num konten)" -ge 0 ] && [ "$(num notizen)" -ge 0 ] || fail "Tabellen fehlen im Backup: $RESULT"

AUFTRAEGE="$(num auftraege)"; [ "$AUFTRAEGE" -ge 0 ] || AUFTRAEGE="(noch keine)"
echo "✅ Wiederherstellung funktioniert: $(num konten) Konten, $AUFTRAEGE Aufträge, $(num app_daten) App-Daten."
echo "   Echte Wiederherstellung: Admin-Bereich → Settings → Backups → Backup hochladen/auswählen → Restore."
