---
name: verify
description: "Trigger: terminar un cambio, antes de decir listo o cerrado, antes de mergear un PR, \"verifica\", revisar si un PR está bien. Puerta de cierre: lee el diff real, detecta tests debilitados y archivos fuera de alcance, y reporta los checks de CI observados. PASS o FAIL con evidencia; listo significa gates observados, nunca supuestos."
---

Corre esto antes de declarar terminado un cambio de código o de mergear un PR. Regla del usuario: los checks corren en CI, no en el Mac. No lances builds ni suites completas en local salvo que el repo no tenga CI.

Por qué existe y los casos borde: [reference.md](reference.md).

## Procedimiento

1. **Base.** Si hay PR abierto: `gh pr view --json baseRefName,number,url`. Si no, la rama por defecto (`gh repo view --json defaultBranchRef`). Usa `origin/<base>` como base tras un `git fetch`. Luego `git diff <base>...HEAD --stat` y el diff completo.
2. **Lee el diff mismo**, no un resumen ni el mensaje del commit. Lista los archivos tocados y marca cada uno que quede fuera del alcance declarado de la tarea (config, lockfiles, CI, archivos no relacionados). Un archivo fuera de alcance sin justificación es un hallazgo.
3. **Tests debilitados.** Corre `bash <dir-del-skill>/scripts/test-weakening.sh <base>` (usa la ruta del skill, no asumas el cwd). Exit 0 = limpio, 1 = hallazgos con `archivo:línea`. Cada hallazgo se justifica o se corrige; no se descarta en silencio.
4. **CI.** Con PR: `gh pr checks <n>`. Sin PR: `gh run list --branch <rama> --limit 5` y `gh run view <id>`. Si algo sigue corriendo, espera y vuelve a consultar con pausas (no en bucle apretado). Reporta cada check con su estado. Si el repo no tiene CI, corre una sola vez el typecheck o test propio del repo y dilo.
5. **Reporte.**

```
PASS | FAIL
- Checks: <nombre>: <success|failure|pending|skipped> ...
- Tests debilitados: ninguno | <archivo:línea: motivo>
- Fuera de alcance: ninguno | <archivos y por qué>
- Base: <rama> (PR #<n> si existe)
```

## Reglas

- `PASS` solo si todos los checks requeridos están en verde, el script sale 0 (o cada hallazgo está justificado por escrito) y no hay archivos fuera de alcance injustificados.
- Un check pendiente, cancelado o que no pudiste consultar es `FAIL` (o "no verificado"), nunca `PASS`.
- No arregles ni mergees dentro de esta skill: reporta. Corregir y mergear es el paso siguiente.
- No digas "listo" sin haber visto los checks. Si `gh` falla, repórtalo textual.
