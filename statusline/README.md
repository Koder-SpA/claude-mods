# Status Dashboard

Context, rate limits and session inventory in the Claude Code status line.

```
🕐 18:30  📁 …/Projects/koderspa  🤖 Opus 5/high  ⚡  🧠  cache 99%  ⎇ main*
ctx ███████████░   92%   920.0k/1.0M                  Skills  225
5h  █████░░░░░░░   40%   ↻ 0m                         MCP       5
7d  ██████████░░   80%   ↻ 15h                        Plugins  11
```

Three gauges in one column, same width and same alignment, so you compare them
without reading the numbers. They colour by level: green, amber past 60%, red
past 85%. The inventory sits in the space the gauges leave on the right.

## What each part is

| Row | Shows |
|---|---|
| `ctx` | How full the context window is, and the tokens it stands for |
| `5h` | The 5-hour usage limit, and when it resets |
| `7d` | The weekly usage limit, and when it resets |

The header line carries the clock, the working directory, the model and its
effort, and the git branch. `⚡` means fast mode is on, `🧠` means thinking is
on, and `cache 99%` is the prompt cache hit ratio.

The right column counts what this session actually loaded: skills (yours, the
project's and the enabled plugins'), MCP servers, and enabled plugins.

## Before the first model call

Claude Code reports context and limits only once a session has called the model.
Until then the rows hold their place with an empty bar and a dash, so the
status line never changes shape under you:

```
🕐 18:30  📁 …/koderspa/mods  ⎇ main*
ctx ░░░░░░░░░░░░     –                                Skills  193
5h  ░░░░░░░░░░░░     –                                MCP       4
7d  ░░░░░░░░░░░░     –                                Plugins  10
```

A dash rather than `0%`, because zero is a measurement and "not yet known" is
not.

## Install

```
/plugin marketplace add Koder-SpA/claude-mods
/plugin install statusline@koderspa
/setup
```

`/setup` writes the `statusLine` key in your settings, asking first if
you already have one. Open a new session afterwards: that setting is read at
startup.

It also installs a small launcher at `~/.claude/statusline-launcher.mjs`,
and points the setting there rather than into the plugin directory. A
marketplace install lives under a versioned path, so writing that path straight
into your settings would break the status line on the next update. The launcher
resolves the newest installed version on each render, which means you run
`/setup` once and never again.

Needs Node 18 or newer, which Claude Code already requires.

## Configuration

Optional, at `~/.claude/statusline.json`. A `cost-dashboard.json` left over
from before 3.0.0 is still read, so a rename costs you no configuration:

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

| Key | Default | What it does |
|---|---|---|
| `locale` | `en` | `en` or `es`, for the two words that are words |
| `clock24h` | `false` | 24-hour clock instead of AM/PM |
| `cwdSegments` | `2` | Trailing path segments to show; `0` keeps the whole path |
| `sideColumn` | `54` | Column the inventory starts at |
| `barWidth.context` | `12` | Characters per gauge |
| `levels.warn` / `levels.alert` | `60` / `85` | Where a gauge turns amber, then red |
| `sections.*` | all `true` | Turn a part off |

## What it does not do

It shows what Claude Code hands it on stdin and what it can count on disk. It
parses no transcripts, estimates no spend, keeps no cache and makes no network
call, so a render costs the same on your first day as on your thousandth —
around 50 ms, whatever your history looks like.

If you want spend figures, `/usage` is the one place with numbers Anthropic
stands behind.

## Uninstall

```
/plugin uninstall statusline@koderspa
```

Then remove the `statusLine` key from `~/.claude/settings.json`, delete
`~/.claude/statusline-launcher.mjs`, and delete `~/.claude/statusline.json` if
you created one. Nothing else is written.

## License

MIT. See [LICENSE](./LICENSE).
