# Koder mods

Claude Code plugins by [Koder SpA](https://koderspa.com).

```
/plugin marketplace add Koder-SpA/claude-mods
```

![Status Dashboard](./statusline/docs/preview.png)

## Plugins

| Plugin | What it does |
|---|---|
| [`statusline`](./statusline) | Context, rate-limit and inventory gauges in the status line |
| [`task-router`](./task-router) | Delegates each sub-task to the model and effort that fit your plan |

```
/plugin install statusline@koderspa
/plugin install task-router@koderspa
```

Each plugin has its own README, its own version and its own uninstall. Neither
sends anything anywhere: no network calls, no telemetry.

Needs Node 18 or newer, which Claude Code already requires.

## License

MIT. See [LICENSE](./LICENSE).
