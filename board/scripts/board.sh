#!/usr/bin/env bash
# Starts, stops or reports the local board server bundled with this plugin.
#
#   board.sh [start]   install dependencies once, start the server, print the URL
#   board.sh stop      stop whatever is listening on the board port
#   board.sh status    say whether the board is running
#
# The port is BOARD_PORT (default 7777), the same variable the beacon reads.

set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVER="$ROOT/server"
PORT="${BOARD_PORT:-7777}"
STATE_DIR="$HOME/.claude-board"
LOG="$STATE_DIR/server.log"
URL="http://localhost:$PORT"
# Written only after npm finishes, so an interrupted install is retried rather
# than mistaken for a complete one.
STAMP="$SERVER/node_modules/.board-installed"

# Listening sockets only: a browser tab holding a connection to the board is a
# client of the port too, and must never be matched, let alone killed.
listeners() {
  lsof -nP -t -iTCP:"$PORT" -sTCP:LISTEN 2>/dev/null
}

install_deps() {
  [ -f "$STAMP" ] && return 0
  if ! command -v npm >/dev/null 2>&1; then
    echo "board: npm not found on PATH; install Node 18 or newer." >&2
    return 1
  fi
  mkdir -p "$STATE_DIR"
  echo "board: installing server dependencies (first run only)..."
  # node-pty is a native module: without a prebuilt binary npm compiles it,
  # which needs the platform build tools (Xcode Command Line Tools on macOS).
  if ! (cd "$SERVER" && { npm ci --omit=dev --no-audit --no-fund \
      || npm install --omit=dev --no-audit --no-fund; }) >"$STATE_DIR/install.log" 2>&1; then
    echo "board: npm install failed. Last lines of $STATE_DIR/install.log:" >&2
    tail -n 20 "$STATE_DIR/install.log" >&2
    return 1
  fi
  touch "$STAMP"
}

start() {
  if [ -n "$(listeners)" ]; then
    echo "board: already running"
    echo "$URL"
    return 0
  fi
  if ! command -v node >/dev/null 2>&1; then
    echo "board: node not found on PATH; install Node 18 or newer." >&2
    return 1
  fi
  install_deps || return 1

  mkdir -p "$STATE_DIR"
  (cd "$SERVER" && PORT="$PORT" nohup node server.mjs >>"$LOG" 2>&1 &)

  # Wait for the socket rather than trusting the fork: a port taken by another
  # program or a module that fails to load both show up here.
  i=0
  while [ "$i" -lt 50 ]; do
    if [ -n "$(listeners)" ]; then
      echo "board: running (log: $LOG)"
      echo "$URL"
      return 0
    fi
    sleep 0.2
    i=$((i + 1))
  done
  echo "board: the server did not start listening on port $PORT. Last lines of $LOG:" >&2
  tail -n 20 "$LOG" >&2
  return 1
}

stop() {
  pids="$(listeners)"
  if [ -z "$pids" ]; then
    echo "board: not running"
    return 0
  fi
  # shellcheck disable=SC2086 # one pid per word
  kill $pids
  i=0
  while [ "$i" -lt 25 ] && [ -n "$(listeners)" ]; do
    sleep 0.2
    i=$((i + 1))
  done
  if [ -n "$(listeners)" ]; then
    echo "board: still listening on port $PORT after SIGTERM (pid $pids)" >&2
    return 1
  fi
  echo "board: stopped"
}

status() {
  pids="$(listeners)"
  if [ -n "$pids" ]; then
    echo "board: running (pid $pids)"
    echo "$URL"
  else
    echo "board: not running"
  fi
}

case "${1:-start}" in
  start | "") start ;;
  stop) stop ;;
  status) status ;;
  *)
    echo "usage: board.sh [start|stop|status]" >&2
    exit 2
    ;;
esac
