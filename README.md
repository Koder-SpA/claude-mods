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
| [`meta-tiktok`](./meta-tiktok) | Sets up the Meta and TikTok developer apps of a project and connects client accounts to them |
| [`verify`](./verify) | Gate before calling a change done: reads the real diff, flags weakened tests and out-of-scope files, reports the CI checks it observed |
| [`agente-cliente`](./agente-cliente) | Configures the AI customer-service agent of a new client business in Lazzo with the 4D method |
| [`cursos`](./anthropic) | Index of the Anthropic Academy course notes (Claude API, MCP, Claude Code, Cowork) so Claude reads the right section before building |

```
/plugin install statusline@koderspa
/plugin install task-router@koderspa
/plugin install board@koderspa
/plugin install harness@koderspa
/plugin install meta-tiktok@koderspa
/plugin install verify@koderspa
/plugin install agente-cliente@koderspa
/plugin install cursos@koderspa
```

Each plugin has its own README, its own version and its own uninstall. None
has telemetry or sends your data anywhere. `board` runs its server on
`127.0.0.1` only; it goes online to fetch its npm dependencies the first time
you run `/board`, and when you open a web tile.

Needs Node 18 or newer, which Claude Code already requires.

## License

MIT. See [LICENSE](./LICENSE).
