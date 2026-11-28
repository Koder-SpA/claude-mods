# Verify

A gate to run before saying a code change is finished or before merging a PR.
It reads the actual diff (not a summary), flags weakened tests and files outside
the task's scope, and reports the CI checks it observed. The answer is `PASS` or
`FAIL` with evidence.

- Skill: `verify` (triggers on "verifica", "antes de decir listo", "antes de mergear").
- Script: `skills/verify/scripts/test-weakening.sh <base>` flags added skips,
  removed asserts, deleted tests, lowered coverage thresholds and updated snapshots.
  Plain bash, works on macOS bash 3.2.
- Checks run in CI, not on your machine; the skill only runs a local command when
  the repo has no CI.

```
/plugin install verify@koderspa
```

MIT. No telemetry; it only runs `git` and `gh` in your repo.
