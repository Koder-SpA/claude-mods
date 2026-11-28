# verify: razón de ser y casos borde

## Por qué

Un cambio "terminado" sin evidencia es una afirmación, no un hecho. Las dos formas
más comunes de cerrar en falso son (1) confiar en el resumen en vez del diff y
(2) hacer verde el CI debilitando el test en vez de arreglar el código. Esta skill
obliga a mirar ambas cosas y a citar lo observado.

## Por qué no se corre todo en local

Los checks viven en CI: es el entorno de referencia, y los minutos de Actions y el
tiempo del Mac son recursos que no conviene gastar dos veces. Excepción: repo sin CI.
Ahí corre una sola vez el comando propio (typecheck o test) y declara que fue local.

## Qué detecta `test-weakening.sh`

Solo mira líneas añadidas o quitadas en `git diff <base>...HEAD`:

| Señal | Ejemplo |
|---|---|
| Skip o foco añadido | `.skip(`, `.only(`, `xit(`, `xdescribe(`, `@pytest.mark.skip`, `t.Skip(` |
| Aserción quitada | línea eliminada con `expect(` o `assert` |
| Archivo de test borrado | nombre con `test` o `spec` |
| Umbral de cobertura bajado | `threshold`, `coverageThreshold`, `fail_under`, `--cov-fail-under`, `minimum_coverage`, con valor menor |
| Snapshot actualizado | archivos `*.snap`, `__snapshots__/`, `*.snap.*` modificados |

Es una red de seguridad heurística, no un análisis. Falsos positivos esperables.

## Casos borde

- **Aserción movida o refactorizada:** el script marca la línea quitada aunque haya
  otra equivalente añadida. Confirma en el diff que el total de aserciones no baja.
- **Skip legítimo** (test dependiente de una plataforma, test flaky documentado):
  se acepta si hay motivo escrito en el código o en el PR; si no, es hallazgo.
- **Test borrado porque el código se borró:** válido solo si el módulo probado
  también desapareció en el mismo diff.
- **Snapshots:** una actualización es legítima cuando el cambio de salida es el
  objetivo de la tarea. Revisa el diff del snapshot, no solo que exista.
- **Cobertura:** subir un umbral no es hallazgo; solo se marca la bajada. Si no
  puede compararse el valor, se marca para revisión manual.
- **Sin base remota:** si `origin/<base>` no existe, usa la rama local y dilo.
- **PR de otra persona o fork:** `gh pr checks` sigue funcionando; si requiere
  aprobación para correr los workflows, repórtalo como pendiente, no como verde.
- **Checks requeridos vs. informativos:** distingue `gh pr checks --required` de la
  lista completa; un fallo informativo se reporta pero no decide por sí solo.
- **Diff enorme:** parte la lectura por directorio con `git diff <base>...HEAD -- <ruta>`,
  pero cubre todos los archivos del `--stat`.
