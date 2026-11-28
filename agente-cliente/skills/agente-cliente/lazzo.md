# Dónde guarda Lazzo la configuración del agente

Verificado leyendo el código del backend de Lazzo (solo lectura), 2026-11-28.
Las rutas y nombres pueden cambiar: confirma contra `docs/api.md` y `docs/data-model.md`
del repo de Lazzo antes de cargar.

## Dónde vive cada cosa

| Qué | Dónde |
|---|---|
| Agente y borrador de su configuración | tabla `agents`, columna `draft_config` (un `AgentConfig`), con `draft_revision` para bloqueo optimista |
| Versiones publicadas | tabla `agent_config_versions`; `agents.active_version_id` apunta a la activa |
| Esquema de `AgentConfig` | `backend/src/modules/agents/agent-config/agent-config.schema.ts` |
| Prompt que se arma | `backend/src/modules/agents/prompt/prompt-compiler.ts` (determinista) |
| Reglas de negocio | tabla `business_rules` (capacidad, precios, descuentos, guardas, playbooks) |
| Conocimiento (FAQ, políticas, objeciones) | tablas `knowledge_documents` y `knowledge_chunks`; al 2026-11-28 no hay endpoint HTTP para cargarlas (las fuentes del turno llegan vacías hasta la "ola de conocimiento") |
| Catálogo y precios | módulo `catalog` (ítems del catálogo del negocio) |
| Casos de prueba | tablas `eval_cases`, `eval_runs`, `eval_results` |

## Campos del AgentConfig que usa la ficha

- `identity`: `agentName`, `role`, `company`, `language`, `timezone`.
- `objective`: `book_appointment`, `send_payment_link`, `qualify_lead`, `customer_support` o `collect_documents` (se elige al crear el agente y no cambia).
- `context` (cada campo hasta 4000 caracteres): `business` (negocio, productos, precios, FAQs), `limits` (lo que el agente nunca hace), `objections`, `escalation` (cuándo y a quién derivar), `extraRules`, `discardRules` (hasta 20 líneas).
- `schedule`: días, rangos de horas y qué hacer fuera de horario.
- `capture`: campos del lead que debe capturar.

## Endpoints (tenant, sesión iniciada)

- `POST /agents` o `POST /agents/generate`: crear el agente.
- `PUT /agents/:id/draft` con `{ revision, config }`: reemplaza el borrador completo.
- `GET /agents/:id/prompt?source=draft`: ver el prompt exacto que usaría el runtime.
- `POST /agents/:id/simulator/sessions` (`source: "draft"`) y `POST /conversations/:id/messages` con `as: "contact"`: probar sin tocar clientes reales.
- `POST /agents/:id/publish` con `{ revision, changelog }`: publica; falla con `invalid_config` si el borrador tiene errores.

## Mapeo de la ficha

| Ficha | AgentConfig |
|---|---|
| Negocio, productos, FAQs, precios | `context.business` |
| Lista de NUNCA, qué no hace | `context.limits` |
| Delegación "solo humano" y contacto | `context.escalation` |
| Objeciones frecuentes | `context.objections` |
| Tono, ejemplos, reglas extra | `context.extraRules` |
| Horarios del agente | `schedule` |

Si el negocio no tiene acceso a esa instancia o el usuario usa otra: pedir al usuario dónde se carga.
