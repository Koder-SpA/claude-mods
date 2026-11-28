# Claude Code in Action

Apuntes del curso de Anthropic Academy. Fuente: https://anthropic.skilljar.com/claude-code-in-action (9 lecciones + quiz). Leído el 2026-11-28; quiz 8 de 8.

## Sesiones largas

plan mode antes de escribir; leer el plan entero. `/compact <qué conservar>` dirige el resumen. Rewind (doble Esc con prompt vacío): restaurar código, conversación o ambos; "summarize from here / up to here". `/goal <condición>` sigue hasta que un evaluador la confirma; el evaluador solo lee el transcript, así que la condición debe verse en la salida (tests, typecheck); `/goal clear` cancela. `/loop` para sondear algo externo (CI, deploy); intervalo fijo dura hasta cancelar o 7 días. Trabajo paralelo en worktrees; `.worktreeinclude` en la raíz copia archivos ignorados por git (ej. `.env`) a cada worktree.

## CLAUDE.md

es guía, no configuración forzada; cada línea compite con las demás, así que archivo corto se obedece más. Reglas duras ("nunca push a main") van en hook PreToolUse. Cuatro ubicaciones que se suman: managed policy, user, project, local (ignorado por git). Los imports `@ruta` ordenan pero se expanden al inicio: no reducen contexto. Reglas específicas y verificables; nombrar el reemplazo ("usa named exports, no default"). El énfasis (IMPORTANT, YOU MUST) es presupuesto: solo 2 o 3 reglas. Cuando Claude falla, tratarlo como bug del CLAUDE.md.

## Skills de verificación

primera skill a construir. Se dispara por su descripción al terminar un cambio: corre tests, lee el diff, revisa que no se debilitó ningún test, reporta pass/fail con evidencia. SKILL.md corto; detalle en `reference.md`; scripts en la carpeta se ejecutan sin cargarse al contexto. Reparto: convenciones permanentes en CLAUDE.md, procedimientos por tipo de tarea en skill, lo que no se puede saltar en hook.

## Modos de permiso (6)

manual, accept edits, plan, auto, don't ask, bypass. Shift-tab rota manual, accept edits, plan, auto. Auto: un clasificador revisa intención (bloquea deploys y migraciones a producción, force push, `curl | sh`, envío de datos sensibles, borrado irreversible de archivos previos); no revisa corrección, por eso se combina con hook Stop que corre tests. Don't ask: para CI y jobs sin humano; lo que pediría permiso se niega solo. Bypass: solo en contenedor o VM aislada.

## Hooks

unos 30 eventos. Clave: PreToolUse (puede bloquear), PostToolUse (formato, lint), Stop y SubagentStop (negar el cierre), PreCompact/PostCompact, InstructionsLoaded, SessionStart. Para reinyectar contexto tras compactar: SessionStart con matcher `compact`, no PostCompact. PreToolUse responde JSON con exit 0: `hookSpecificOutput.permissionDecision` = allow, deny o ask (defer solo en `-p`); `updatedInput` reescribe la llamada y reemplaza el objeto entero, así que hay que repetir los campos sin cambios (sirve para redactar secretos en vez de bloquear). Exit codes: 0 éxito (texto plano entra al contexto solo en SessionStart, UserPromptSubmit y UserPromptExpansion); 2 bloquea y manda stderr a Claude; cualquier otro, incluido 1, no bloquea. PostToolUse no puede evitar la llamada; Notification y SessionStart ignoran el bloqueo.

## Tareas programadas y headless

tarea programada en la nube (antes "routines") = prompt + repo + conectores + disparador (cron, HTTP POST o evento de GitHub). Se crea en claude.ai/code/routines o con `/schedule`. Es research preview; frecuencia máxima cada hora; parte de un clon limpio de la rama por defecto y empuja a `claude/*`. Headless: `claude -p "..."`, carga hooks, skills, plugins, MCP y CLAUDE.md. `--output-format json --json-schema '{...}'` deja el resultado en `.structured_output`. `claude --resume <session_id>` para pasos encadenados. `--bare` omite el auto-descubrimiento y exige `ANTHROPIC_API_KEY`. Agent SDK (TypeScript y Python): `query` con `allowedTools`, system prompt y permission mode.

## GitHub

Code Review gestionado (planes Team y Enterprise): lo activa un Owner en los ajustes de admin; comenta en línea con severidad, nunca aprueba ni bloquea ni empuja arreglos. Localmente: `/code-review` y `/code-review --fix`. Action `anthropics/claude-code-action@v1`, instalación con `/install-github-app` (requiere admin del repo); inputs: `anthropic_api_key` o `claude_code_oauth_token`, `trigger_phrase` (por defecto `@claude`), `prompt`, `claude_args` (ej. `--max-turns 5`); permiso `id-token: write`. Una corrida por cron no comenta por sí sola.

## Verificar corridas sin supervisión

cuanto menos se miró, más se verifica. Partir del diff, no del resumen. Tests como hook Stop (exit 2 devuelve el fallo a Claude). Segunda opinión en frío: sesión o subagente nuevo sin memoria de cómo se construyó. Corridas headless se verifican por su JSON y exit code.

## Plugins

empaquetan skills, subagentes, hooks, MCP, LSP, monitores, temas. `/plugin install nombre@marketplace`, `/plugin marketplace add org/repo`, `/reload-plugins`. Un plugin corre código con los privilegios del usuario y sus hooks se apilan con los propios: leer antes de instalar. De su `settings.json` solo valen dos claves (agent y la del status line de subagentes); `agent` puede cambiar el agente principal. Empaquetar: misma forma que `.claude` (carpeta por skill, `agents/*.md`, `hooks/hooks.json`, `.mcp.json`) y manifiesto opcional `.claude-plugin/plugin.json` donde solo `name` es obligatorio; skills quedan como `/plugin:skill`.
