#!/usr/bin/env bash
# The game's trial (/jeu-essai), on the host. It follows the branch `essai`: pushed, its version runs once
# GitHub has built it; deleted, the trial stops.
#   install    once: looks at the branch every minute (systemd user timer), after a reboot too
#   uninstall  stops the trial and removes the timer
#   status     what runs, and the memory left
#   off        stops it whatever the branch says, until `on`
#   on         follows the branch again, and tries a version that failed once more
#   update     what the timer runs
# It only ever touches the compose project archive-9-essai, under its own lock: production's job never waits for it.
set -euo pipefail

export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export DOCKER_HOST="${DOCKER_HOST:-unix://$XDG_RUNTIME_DIR/docker.sock}"
SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/essai.sh"
cd "$(dirname "$SELF")/.."

BRANCH=essai
OFF="$HOME/.archive-9-essai.off"
FAILED="$HOME/.archive-9-essai.failed" # the commit that didn't start: not tried again every minute
LAST="$HOME/.archive-9-essai.last"     # last line logged, for what repeats every minute
LOG="$HOME/archive-9-essai.log"
UNITS="$HOME/.config/systemd/user"
# The trial's own 128 MB, and the 256 MB of the second `web` an update of the site starts beside the first.
NEEDED_MB=384

trial() { docker compose --env-file .env -p archive-9-essai -f docker/essai.compose.yml "$@"; }
image() { trial config --images; }
label() { docker image inspect --format "{{index .Config.Labels \"org.opencontainers.image.$2\"}}" "$1" 2>/dev/null || true; }
container() { trial ps -aq game-essai; }
state() { docker inspect --format "$2" "$1" 2>/dev/null || true; }
free_mb() { awk '/^MemAvailable:/ {print int($2 / 1024)}' /proc/meminfo; }

# What .env gives a variable, without the quotes and spaces compose would drop too. Only ever compared.
value() { sed -n "s/^$1=//p" .env | tail -n 1 | tr -d "\"'[:space:]"; }

# Said once while it repeats.
say() {
  [ "$COMMAND" = update ] || echo "$*"
  [ "$(cat "$LAST" 2>/dev/null)" = "$*" ] && return 0
  echo "$(date '+%F %T') $*" >> "$LOG"
  echo "$*" > "$LAST"
}

stop() {
  [ -n "$(container)" ] || return 0
  trial down >/dev/null 2>&1
  docker image rm "$(image)" >/dev/null 2>&1 || true
  say "stopped: $1"
}

# A version that doesn't hold: kept off until another one is pushed. $3: the image it replaced, if it isn't its own.
give_up() {
  local own one
  own=$(state "$(container)" '{{.Image}}')
  trial logs --no-log-prefix --tail 20 >> "$LOG" 2>&1 || true
  trial down >/dev/null 2>&1 || true
  # By its name last: after a build it may be the image of yet another version.
  for one in "$own" "$3" "$(image)"; do
    [ -z "$one" ] || docker image rm "$one" >/dev/null 2>&1 || true
  done
  echo "$1" > "$FAILED"
  say "${1:0:7} $2: stopped, its last lines are in $LOG"
}

follow() {
  local head code=0 id old="" running="" img
  [ ! -e "$OFF" ] || { stop "turned off here"; return 0; }
  head=$(timeout 30 git ls-remote --exit-code --heads origin "refs/heads/$BRANCH" 2>/dev/null) || code=$?
  if [ "$code" = 2 ]; then
    rm -f "$FAILED"
    stop "no branch $BRANCH any more"
    [ "$COMMAND" = update ] || echo "no branch $BRANCH on GitHub: nothing to try"
    return 0
  fi
  # GitHub can't be reached: what runs goes on.
  [ "$code" = 0 ] || { say "GitHub doesn't answer"; return 0; }
  head=${head%%[[:space:]]*}

  id=$(container)
  if [ -n "$id" ]; then
    old=$(state "$id" '{{.Image}}')
    if [ "$(state "$id" '{{.State.Running}}')" = true ]; then
      running=$(label "$old" revision)
    elif [ "$(state "$id" '{{.RestartCount}}')" -ge 3 ]; then
      give_up "$(label "$old" revision)" "keeps crashing" ""
    fi
  fi
  if [ "$running" = "$head" ]; then
    [ "$COMMAND" = update ] || echo "running: $(label "$old" version)"
    return 0
  fi
  [ "$head" != "$(cat "$FAILED" 2>/dev/null)" ] || return 0

  grep -qE '^GAME_TRIAL_SECRET=.{32,}' .env || { say "GAME_TRIAL_SECRET is missing from .env, or too short"; return 0; }
  # The version's code reads its secret: with the real game's, it could let people in there.
  [ "$(value GAME_TRIAL_SECRET)" != "$(value GAME_SECRET)" ] || { say "GAME_TRIAL_SECRET and GAME_SECRET are the same secret: the trial needs its own"; return 0; }
  [ "$(docker info --format '{{.MemoryLimit}} {{.PidsLimit}} {{.CPUCfsQuota}}' 2>/dev/null)" = "true true true" ] || { say "Docker can't limit memory, processes and processor here: a version that runs wild would slow the site down"; return 0; }
  docker network inspect archive-9-essai >/dev/null 2>&1 || { say "the site running here doesn't know trials yet: deploy main first"; return 0; }
  if [ -z "$running" ] && [ "$(free_mb)" -lt "$NEEDED_MB" ]; then
    say "${head:0:7} waits: under $NEEDED_MB MB of memory free"
    return 0
  fi
  img=$(image)
  # Until GitHub has built this very commit, the image is another version's: what runs goes on.
  if [ "$(label "$img" revision)" != "$head" ]; then
    trial pull -q >/dev/null 2>&1 || true
    [ "$(label "$img" revision)" = "$head" ] || { say "${head:0:7} waits: GitHub hasn't built it yet"; return 0; }
  fi
  trial up -d --wait --wait-timeout 60 >/dev/null 2>&1 || { give_up "$head" "doesn't start" "$old"; return 0; }
  rm -f "$FAILED"
  say "running: $(label "$img" version)"
  if [ -n "$old" ] && [ "$old" != "$(state "$(container)" '{{.Image}}')" ]; then docker image rm "$old" >/dev/null 2>&1 || true; fi
}

COMMAND="${1:-}"
case "$COMMAND" in
  install)
    mkdir -p "$UNITS"
    printf '[Unit]\nDescription=ARCHIVE-9: the trial of the game follows its branch\n\n[Service]\nType=oneshot\nExecStart=%s update\nTimeoutStartSec=15min\n' "$SELF" > "$UNITS/archive-9-essai.service"
    printf '[Timer]\nOnCalendar=minutely\nAccuracySec=5s\n\n[Install]\nWantedBy=timers.target\n' > "$UNITS/archive-9-essai.timer"
    systemctl --user daemon-reload
    systemctl --user enable --now archive-9-essai.timer
    echo "installed: the branch $BRANCH is looked at every minute"
    exit 0
    ;;
  status)
    if [ -e "$OFF" ]; then echo "off, until « on »"; else echo "follows the branch $BRANCH"; fi
    id=$(container)
    if [ -n "$id" ]; then
      echo "$(state "$id" '{{.State.Status}}'): $(label "$(state "$id" '{{.Image}}')" version)"
      docker stats --no-stream --format '{{.Name}}: {{.MemUsage}}' "$id"
    else
      echo "nothing runs"
    fi
    echo "free: $(free_mb) MB ($NEEDED_MB needed to start)"
    tail -n 5 "$LOG" 2>/dev/null || true
    exit 0
    ;;
  on | off | uninstall) wait=(-w 900) ;;
  update) wait=(-n) ;;
  *) echo "usage: $0 install | uninstall | status | on | off | update" >&2; exit 2 ;;
esac

if [ "$COMMAND" = uninstall ]; then
  systemctl --user disable --now archive-9-essai.timer 2>/dev/null || true
  rm -f "$UNITS/archive-9-essai.service" "$UNITS/archive-9-essai.timer"
  systemctl --user daemon-reload
fi
exec 9>"$XDG_RUNTIME_DIR/archive-9-essai.lock"
if ! flock "${wait[@]}" 9; then
  [ "$COMMAND" != update ] || exit 0
  echo "another run is still going: try again" >&2
  exit 1
fi
case "$COMMAND" in
  uninstall) stop "uninstalled"; rm -f "$OFF" "$FAILED" "$LAST"; echo "uninstalled" ;;
  off) touch "$OFF"; follow; echo "off" ;;
  on) rm -f "$OFF" "$FAILED"; follow ;;
  update) follow ;;
esac
