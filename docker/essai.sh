#!/usr/bin/env bash
# The game's trial (/jeu-essai), on the host. GitHub's « Essai » workflow picks and builds the version.
#   on       starts it, or takes the last version built
#   off      stops it and frees its memory and its disk
#   status   what runs, and the memory left
#   update   for a timer: takes a new version while the trial is on, says nothing otherwise
# It only ever touches the compose project archive-9-essai, under its own lock: production's job never waits for it.
set -euo pipefail

export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export DOCKER_HOST="${DOCKER_HOST:-unix://$XDG_RUNTIME_DIR/docker.sock}"
cd "$(dirname "${BASH_SOURCE[0]}")/.."

ON="$HOME/.archive-9-essai.on"
FAILED="$HOME/.archive-9-essai.failed" # the image that didn't start: not tried again every minute
LAST="$HOME/.archive-9-essai.last"     # last line logged, for what repeats every minute
LOG="$HOME/archive-9-essai.log"
# The trial's own 128 MB, and the 256 MB of the second `web` an update of the site starts beside the first.
NEEDED_MB=384

trial() { docker compose --env-file .env -p archive-9-essai -f docker/essai.compose.yml "$@"; }
image() { trial config --images; }
image_id() { docker image inspect --format '{{.Id}}' "$(image)" 2>/dev/null || true; }
running() { docker inspect --format '{{if .State.Running}}{{.Image}}{{end}}' "$(trial ps -aq game-essai)" 2>/dev/null || true; }
version() { docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.version"}}' "$1" 2>/dev/null || true; }
free_mb() { awk '/^MemAvailable:/ {print int($2 / 1024)}' /proc/meminfo; }

# Said once while it repeats.
say() {
  [ "$COMMAND" = update ] || echo "$*"
  [ "$(cat "$LAST" 2>/dev/null)" = "$*" ] && return 0
  echo "$(date '+%F %T') $*" >> "$LOG"
  echo "$*" > "$LAST"
}

start() {
  local old new
  grep -qE '^GAME_TRIAL_SECRET=.{32,}' .env || { say "GAME_TRIAL_SECRET is missing from .env, or too short"; return 1; }
  docker network inspect archive-9-essai >/dev/null 2>&1 || { say "the site running here doesn't know trials yet: deploy main first"; return 1; }
  old=$(running)
  if [ -z "$old" ] && [ "$(free_mb)" -lt "$NEEDED_MB" ]; then
    say "not started: under $NEEDED_MB MB of memory free"
    return 1
  fi
  trial pull -q 2>/dev/null || { say "pull failed: has the « Essai » workflow built a version?"; return 1; }
  new=$(image_id)
  if [ "$COMMAND" = update ] && { [ "$new" = "$old" ] || [ "$new" = "$(cat "$FAILED" 2>/dev/null)" ]; }; then return 0; fi
  if ! trial up -d --wait --wait-timeout 60 >/dev/null 2>&1; then
    trial logs --no-log-prefix --tail 20 >> "$LOG" 2>&1 || true
    trial down >/dev/null 2>&1 || true
    echo "$new" > "$FAILED"
    say "$(version "$new") doesn't start: stopped, its last lines are in $LOG"
    return 1
  fi
  rm -f "$FAILED"
  say "running: $(version "$new")"
  if [ -n "$old" ] && [ "$old" != "$new" ]; then docker image rm "$old" >/dev/null 2>&1 || true; fi
}

COMMAND="${1:-}"
case "$COMMAND" in
  on | off) wait=(-w 180) ;;
  update) [ -e "$ON" ] || exit 0; wait=(-n) ;;
  status)
    if [ -e "$ON" ]; then echo "on"; else echo "off"; fi
    id=$(running)
    [ -z "$id" ] || { echo "running: $(version "$id")"; docker stats --no-stream --format '{{.Name}}: {{.MemUsage}}' "$(trial ps -q game-essai)"; }
    echo "free: $(free_mb) MB ($NEEDED_MB needed to start)"
    tail -n 5 "$LOG" 2>/dev/null || true
    exit 0
    ;;
  *) echo "usage: $0 on | off | status | update" >&2; exit 2 ;;
esac

exec 9>"$XDG_RUNTIME_DIR/archive-9-essai.lock"
flock "${wait[@]}" 9 || { [ "$COMMAND" = update ] || echo "another run is still going: try again" >&2; [ "$COMMAND" = update ]; exit; }

if [ "$COMMAND" = off ]; then
  rm -f "$ON" "$FAILED"
  trial down
  docker image rm "$(image)" >/dev/null 2>&1 || true
  say "off"
  exit 0
fi
# Turned off while this one waited.
[ "$COMMAND" = on ] || [ -e "$ON" ] || exit 0
start || { [ "$COMMAND" = update ]; exit; }
touch "$ON"
