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
| [`board`](./board) | Infinite canvas at `localhost:7777` to see and drive every live session and terminal |
| [`harness`](./harness) | Writes the Koder Engineering Standard docs (product, database, agent-ops) into your project, and the CI/CD pipeline with `/cicd` |

```
/plugin install statusline@koderspa
/plugin install task-router@koderspa
/plugin install board@koderspa
/plugin install harness@koderspa
```

Each plugin has its own README, its own version and its own uninstall. None
has telemetry or sends your data anywhere. `board` runs its server on
`127.0.0.1` only; it goes online to fetch its npm dependencies the first time
you run `/board`, and when you open a web tile.

Needs Node 18 or newer, which Claude Code already requires.

## License

MIT. See [LICENSE](./LICENSE).
