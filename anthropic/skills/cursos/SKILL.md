---
name: cursos
description: "Trigger: construir un servidor o cliente MCP, usar la API de Claude o el SDK de Anthropic, tool use, streaming, prompt caching, extended thinking, citas, PDF e imágenes, Files API, code execution, RAG, embeddings, BM25, evals de prompts, prompt engineering, workflows vs agentes, hooks, permisos, headless y plugins de Claude Code, Cowork, skills, límites de los LLM. Índice de los apuntes de Anthropic Academy: lee la sección correspondiente antes de escribir código."
---

Apuntes de siete cursos de Anthropic Academy. Viven en la carpeta del plugin, **dos niveles arriba del directorio base de esta skill** (`skills/cursos/`), y son la única fuente: no los copies ni los resumas de memoria. Ruta desde aquí: `../../<archivo>.md`.

## Reglas

1. **Lee primero la sección del apunte** que corresponde (tabla de abajo) y después aplica. Con `grep -n "^## "` sobre el archivo ves los encabezados vigentes.
2. **Los apuntes son un resumen al 2026-11-28** y parte del código de los cursos es anterior. Todo dato sensible a la versión se verifica contra documentación actual (Context7 o la skill `claude-api`) antes de escribir código: IDs de modelo, versiones de los tipos de tool (`web_search_2025…`), TTL del caché, precios y límites.
3. Si el apunte y la documentación actual difieren, manda la documentación; dilo al usuario.

## Índice: tema, archivo y sección

| Tema | Archivo (`../../`) | Sección `##` |
|---|---|---|
| Acceso a la API, API key, SDK | building-with-the-claude-api.md | Acceso a la API |
| Multi-turno, system prompt, temperature | building-with-the-claude-api.md | Conversaciones de varios turnos; System prompt; Temperature |
| Streaming | building-with-the-claude-api.md | Streaming |
| Salida estructurada, prefill, stop sequences | building-with-the-claude-api.md | Datos estructurados: prefill y stop sequences |
| Evals de prompts | building-with-the-claude-api.md | Evaluación de prompts |
| Prompt engineering | building-with-the-claude-api.md | Técnicas de prompt engineering |
| Tool use (schemas, ciclo completo, web search) | building-with-the-claude-api.md | Tool use: fundamentos; Tool use: ciclo completo |
| RAG, embeddings, BM25, búsqueda híbrida | building-with-the-claude-api.md | RAG |
| Extended thinking | building-with-the-claude-api.md | Extended thinking |
| Imágenes y PDF | building-with-the-claude-api.md | Imágenes y PDF |
| Citas | building-with-the-claude-api.md | Citas |
| Prompt caching | building-with-the-claude-api.md | Prompt caching |
| Files API y code execution | building-with-the-claude-api.md | Files API y ejecución de código |
| MCP dentro de la API | building-with-the-claude-api.md | MCP |
| Claude Code y Computer Use (desde la API) | building-with-the-claude-api.md | Claude Code y Computer Use |
| Workflows vs agentes | building-with-the-claude-api.md | Workflows y agentes |
| Servidor MCP (FastMCP, tools, resources, prompts) | introduction-to-model-context-protocol.md | Qué resuelve MCP; Definir tools (SDK de Python); Resources; Prompts; Qué primitiva usar |
| Cliente MCP | introduction-to-model-context-protocol.md | Cliente MCP; Implementar el cliente |
| Depurar un servidor MCP | introduction-to-model-context-protocol.md | Inspector |
| Claude Code: sesiones, CLAUDE.md, verificación | claude-code-in-action.md | Sesiones largas; CLAUDE.md; Skills de verificación |
| Permisos y hooks | claude-code-in-action.md | Modos de permiso (6); Hooks |
| Headless y tareas programadas, GitHub | claude-code-in-action.md | Tareas programadas y headless; GitHub; Verificar corridas sin supervisión |
| Plugins de Claude Code | claude-code-in-action.md | Plugins |
| Cowork: qué es, configuración, tareas, seguridad | introduction-to-claude-cowork.md | Qué es Cowork; Configuración; Qué tareas calzan; Trabajar seguro |
| Cowork: skills y equipo | introduction-to-claude-cowork.md | Cuatro bloques que acumulan contexto; Validar skills; Compartir con el equipo |
| Claude (app): Projects, Artifacts, skills, conectores, Research | claude-101.md | Projects; Artifacts; Skills; Conectores; Enterprise Search; Research |
| Mejores prompts en la app | claude-101.md | Primer prompt; Mejores resultados |
| Límites de los LLM, steerability, memoria de trabajo | ai-capabilities-and-limitations.md | Next Token Prediction; Knowledge; Working Memory; Steerability; Cuando las propiedades chocan |
| Marco 4D, delegar, automatizar, datos y transparencia | ai-fluency-for-small-businesses.md | Marco 4D; Automatizar un flujo; Datos y transparencia (ciclo externo); Persona en el circuito |

## Construir un servidor MCP

Empieza por `../../introduction-to-model-context-protocol.md`: decoradores de FastMCP, resources, prompts, cliente e inspector. Los apuntes **no cubren** autenticación, detalles del transporte HTTP remoto ni despliegue. Para eso consulta la documentación actual del SDK de MCP (Context7) antes de diseñar.
