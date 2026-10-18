---
description: Install (or remove) the dashboard status line in your Claude Code settings
---

# Dashboard — setup

Wire the status line script into the user's `statusLine` setting.

## Steps

1. Resolve this plugin's directory and keep it as `<plugin root>`. Confirm that
   `<plugin root>/scripts/statusline.mjs` exists before touching any settings.

2. Read `~/.claude/settings.json`, respecting `CLAUDE_CONFIG_DIR` when it is
   set. Create `{}` if the file is missing.

3. Check the current `statusLine` value:
   - If its `command` already contains `statusline.mjs` from this plugin,
     report that it is installed and stop.
   - If another status line is configured, show it to the user and ask before
     replacing it. Never overwrite one without explicit confirmation.

4. Copy `<plugin root>/scripts/launcher.mjs` to
   `~/.claude/cost-dashboard-launcher.mjs` (respecting `CLAUDE_CONFIG_DIR`),
   overwriting any earlier copy, and point `statusLine` at that fixed path:

```json
"statusLine": {
  "type": "command",
  "command": "node \"<claude dir>/cost-dashboard-launcher.mjs\""
}
```

   The launcher finds the newest installed version of this plugin and runs it.
   Two things make that worth the extra file. `${CLAUDE_PLUGIN_ROOT}` is
   expanded for hooks and not for a status line, so it cannot be used here. And
   a marketplace install lives under a versioned directory, so a literal path
   into it stops working the moment the plugin updates. The launcher never
   moves, so this setting is written once.

5. Verify the script runs before reporting success. Build the test payload with
   a tool that quotes JSON properly rather than interpolating a shell variable,
   since a path may contain a quote or a backslash:

```bash
node -e 'console.log(JSON.stringify({cwd:process.cwd(),model:{display_name:"test"}}))' \
  | node "<claude dir>/cost-dashboard-launcher.mjs"
```

   Three gauge rows and an inventory column mean it works. If it prints
   `not installed`, the launcher could not find the plugin cache: fall back to
   writing the absolute path of `<plugin root>/scripts/statusline.mjs`, and
   tell the user it will need re-running after each update.

6. Tell the user to open a new session: `statusLine` is read at startup.

## Uninstall

Delete the `statusLine` key from `~/.claude/settings.json`, or restore the
previous value if one was replaced during setup, and delete
`~/.claude/cost-dashboard-launcher.mjs`. Those two, plus the optional config
file below, are everything this plugin writes outside its own directory.

## Configuration

Optional, at `~/.claude/cost-dashboard.json` (or under `CLAUDE_CONFIG_DIR`).
Offer to create it when the user wants another language, a 24-hour clock,
different alert thresholds, or a section turned off:

```json
{
  "locale": "es",
  "clock24h": true,
  "cwdSegments": 2,
  "sideColumn": 54,
  "barWidth": { "context": 12 },
  "levels": { "warn": 60, "alert": 85 },
  "sections": {
    "clock": true,
    "context": true,
    "limits": true,
    "counters": true,
    "git": true
  }
}
```
