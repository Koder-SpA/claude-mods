# Koder mods

Claude Code plugins by [Koder SpA](https://koderspa.com).

```
/plugin marketplace add Koder-SpA/claude-mods
```

![Status Dashboard](./cost-dashboard/docs/preview.png)

## Plugins

| Plugin | What it does |
|---|---|
| [`cost-dashboard`](./cost-dashboard) | Context, rate-limit and inventory gauges in the status line |
| [`task-router`](./task-router) | Delegates each sub-task to the model and effort that fit your plan |

```
/plugin install cost-dashboard@koderspa
/plugin install task-router@koderspa
```

Each plugin has its own README, its own version and its own uninstall. Neither
sends anything anywhere: no network calls, no telemetry.

Needs Node 18 or newer, which Claude Code already requires.

## License

MIT. See [LICENSE](./LICENSE).
