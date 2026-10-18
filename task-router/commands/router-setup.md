---
description: Detect or pin the Claude plan that task-router routes for
---

Set up task-router for this machine.

1. Extract the tier with a command, and never open the account file with the Read
   tool. `~/.claude.json` also holds the account email, organisation identifiers, the
   directory history of every project on this machine, and user-scoped MCP server
   entries that may carry tokens. Reading it would put all of that into the
   conversation and the transcript. Run this instead:

   ```bash
   node -e 'const fs=require("fs"),os=require("os"),p=require("path");
   const f=p.join(process.env.CLAUDE_CONFIG_DIR||os.homedir(),".claude.json");
   let a={};try{a=JSON.parse(fs.readFileSync(f,"utf8")).oauthAccount||{}}catch{}
   console.log(a.organizationRateLimitTier||a.userRateLimitTier||"")'
   ```

   Report the raw value and which preset it maps to:
   - contains `max`, `team` or `enterprise` -> `max`
   - contains `pro` -> `pro`
   - anything else -> `api`

2. If the user passed an argument (`max`, `pro` or `api`), use that instead and say you
   are overriding detection.

3. Show the resulting routing table from the `routing` skill and ask the user to confirm
   it looks right for how they work. Detection reads an internal field that Anthropic
   does not document, so a wrong answer here is plausible and worth a glance.

4. On confirmation, write `~/.claude/task-router.json` (respecting `CLAUDE_CONFIG_DIR`),
   merging into the existing file if there is one:

   ```json
   { "plan": "max" }
   ```

   The config always wins over detection, so this also fixes the case where the field
   changes or disappears.

5. Tell the user the table takes effect in the next session, or now with
   `/reload-plugins`.

Do not change any other setting, and do not touch the statusline.
