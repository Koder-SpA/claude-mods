---
description: Start (or stop) the local board at localhost:7777
argument-hint: "[start|stop|status]"
allowed-tools: Bash(bash:*)
---

# Board

Run the plugin's control script with the user's argument, which defaults to
`start` when empty:

```bash
bash "${CLAUDE_PLUGIN_ROOT}/scripts/board.sh" $ARGUMENTS
```

If `${CLAUDE_PLUGIN_ROOT}` reaches the shell unexpanded, resolve this plugin's
directory (the folder holding `commands/board.md`) and run
`<plugin root>/scripts/board.sh` instead.

- `start`: installs the server's npm dependencies on first run, starts the
  server in the background unless something already listens on the port, and
  prints the URL. The first run can take a minute while `node-pty` compiles.
- `stop`: stops the process listening on the board port.
- `status`: says whether the board is running.

Report the script's output to the user. On success, end with the URL on its own
line so it is clickable. On failure, show the log lines the script printed and
stop: do not retry with different flags, edit the plugin, or install system
packages without asking.
