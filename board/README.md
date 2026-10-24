# Board

Infinite-canvas workspace for Claude Code: see and drive every live session and
terminal on a local board at `localhost:7777`.

Terminals (claude, bash, …) live on the canvas as draggable tiles. They are real
PTYs, so they survive a browser reload; when tmux is installed they survive a
server restart too, and the next start attaches to them again. Next to them, every Claude Code session
running on the machine shows up as a session tile with its status, its last message
and its live transcript, and you can type a prompt straight into it.

Local-first: the server binds to `127.0.0.1` only and nothing leaves your machine.
The one network call is the first `npm install` of the server's dependencies.

## Install

```
claude plugin marketplace add Koder-SpA/claude-mods
/plugin install board@koderspa
/reload-plugins
```

Then start the board:

```
/board
```

The first run installs the server's dependencies into the plugin directory and
can take a minute: `node-pty` is a native module and may compile, which on macOS
needs the Xcode Command Line Tools (`xcode-select --install`). Later runs start
in about a second. Open http://localhost:7777.

```
/board status
/board stop
```

`stop` ends the process listening on the board port, and with it every terminal
tile that is not kept in tmux. tmux terminals keep running, detached, until the
board starts again.

## What the plugin contains

| Part | Where | Does |
|---|---|---|
| Server | `server/` | Node server and the canvas UI, on port 7777 |
| Beacon | `hooks/` | Makes each Claude Code session announce itself to the board |
| Command | `commands/board.md` | `/board [start\|stop\|status]` |

### The beacon

Installing the plugin activates the beacon in every new session. At session start
it reads `~/.claude-board/token`; when the file is missing (the board has never
run on this machine) it does nothing at all. Otherwise it announces the session,
sends a heartbeat every 5 seconds with its status and last message, and picks up
prompts typed on the board every 2 seconds. When the board is down it backs off
instead of polling a closed port.

Sessions without the beacon still appear, found by listing the running `claude`
processes. Those are read-only: `Resume aquí` opens a console tile running
`claude --resume <id>` in their directory.

## Using the canvas

- double-click empty canvas: pick a project folder and an agent, start a console
- wheel: pan · cmd/ctrl+wheel: zoom at the pointer · space-drag or middle-drag: pan
- `0`: fit all tiles · drag a header: move · bottom-right grip: resize
- `×` on a tile: kill the agent, click again to remove the dead tile
- `+ Web`: a sandboxed browser tile; sites that refuse framing offer to open in a tab

## Security

Everything under `/api/` needs the header `x-board-token`, whose value lives in
`~/.claude-board/token` (mode 0600, created on first start) and is injected into
the page. Requests carrying a foreign `Origin` are refused, and the IP URL
redirects to `localhost`.

## Configuration

| Variable | Default | Effect |
|---|---|---|
| `BOARD_PORT` | `7777` | Port for `/board` and for the beacon |
| `CLAUDE_BOARD_TMUX_SOCKET` | `claude-board` | tmux socket the terminal tiles use |

Set `BOARD_PORT` in the environment Claude Code starts with, so the command and
the beacon agree.

## Files outside the plugin

Everything the board writes lives in `~/.claude-board/`: `token`, `state.json`
(tile positions and workspaces; transcripts are never written there),
`tmux.conf`, `uploads/`, `server.log` and `install.log`.

## Uninstall

```
/board stop
/plugin uninstall board@koderspa
```

Then delete `~/.claude-board/` if you want the state gone too.

## Requirements

Node 18 or newer, which Claude Code already requires. macOS or Linux with `lsof`.
tmux is optional: without it terminals run as plain PTYs and end with the server.
