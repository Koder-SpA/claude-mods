# Building with the Claude API

Apuntes del curso de Anthropic Academy. Fuente: https://anthropic.skilljar.com/claude-with-the-anthropic-api (85 lecciones, con quizzes por módulo). Leído el 2026-11-28.

Nota: los ejemplos del curso usan nombres de modelo de su fecha de grabación (por ejemplo `claude-sonnet-4-0`). Para código nuevo, revisar los IDs vigentes en la documentación.

## Acceso a la API

Flujo de una petición: cliente → servidor propio → API de Anthropic → modelo → servidor → cliente. **Nunca llamar a la API desde el cliente:** la API key quedaría expuesta.

Campos obligatorios: API key, `model`, `messages` y `max_tokens`.

Dentro del modelo: tokenización → embedding → contextualización → generación (probabilidad de cada token siguiente más azar controlado). Se detiene por `max_tokens`, por token de fin natural o por una stop sequence. La respuesta trae el mensaje, `usage` (tokens de entrada y salida) y `stop_reason`.

```python
from dotenv import load_dotenv
load_dotenv()
from anthropic import Anthropic

client = Anthropic()
message = client.messages.create(
    model=model,
    max_tokens=1000,
    messages=[{"role": "user", "content": "What is quantum computing? Answer in one sentence"}],
)
message.content[0].text
```

`max_tokens` es un tope de seguridad, no un objetivo. La API key va en `.env`, y `.env` en `.gitignore`.

## Conversaciones de varios turnos

La API **no guarda historial**. Cada petición es independiente. Para mantener contexto hay que guardar la lista de mensajes y enviarla completa cada vez, alternando `user` y `assistant`.

```python
def add_user_message(messages, text):
    messages.append({"role": "user", "content": text})

def add_assistant_message(messages, text):
    messages.append({"role": "assistant", "content": text})
```

## System prompt

Parámetro `system` (string). Define rol, tono y enfoque; mantiene a Claude en la tarea. Ejemplo: tutor de matemáticas que da pistas en vez de la solución. La API no acepta `system=None`: incluir el parámetro solo si hay valor.

## Temperature

Valor entre 0 y 1 que cambia la distribución de probabilidad al elegir el token siguiente.

| Rango | Uso |
|---|---|
| 0.0 a 0.3 | Respuestas factuales, código, extracción de datos, moderación |
| 0.4 a 0.7 | Resumen, contenido educativo, resolución de problemas |
| 0.8 a 1.0 | Lluvia de ideas, escritura creativa, marketing |

Temperatura alta no garantiza salidas distintas; solo sube la probabilidad.

## Streaming

Sin streaming, el usuario espera 10 a 30 segundos mirando un spinner. Con streaming llegan eventos: `MessageStart`, `ContentBlockStart`, `ContentBlockDelta` (el texto), `ContentBlockStop`, `MessageDelta`, `MessageStop`.

```python
with client.messages.stream(model=model, max_tokens=1000, messages=messages) as stream:
    for text in stream.text_stream:
        print(text, end="")
final_message = stream.get_final_message()
```

`stream=True` en `messages.create` entrega los eventos crudos.

## Datos estructurados: prefill y stop sequences

Claude tiende a envolver el JSON en un bloque markdown con explicación. Truco: prellenar el mensaje del asistente y cortar con stop sequence.

```python
add_user_message(messages, "Generate a very short event bridge rule as json")
add_assistant_message(messages, "```json")
text = chat(messages, stop_sequences=["```"])
json.loads(text.strip())
```

Sirve igual para código, listas o CSV.

## Evaluación de prompts

Prompt engineering es el conjunto de técnicas para escribir prompts; prompt evaluation mide con pruebas automáticas qué tan bien funcionan. Probar una o dos veces a mano y dar el prompt por bueno es la trampa habitual.

Flujo de un eval:

1. Redactar el prompt.
2. Crear un dataset de entradas (a mano o generado con un modelo rápido como Haiku).
3. Pasar cada entrada por el prompt y por Claude.
4. Pasar cada salida por un grader, que da un puntaje (típico 1 a 10).
5. Cambiar el prompt y repetir; quedarse con la versión de mejor promedio.

Tres tipos de grader:

- **De código:** largo, palabras presentes o ausentes, sintaxis válida (`json.loads`, `ast.parse`, `re.compile`), legibilidad.
- **De modelo:** otra llamada evalúa calidad, seguimiento de instrucciones, completitud, seguridad.
- **Humano:** el más flexible y el más lento.

En el grader de modelo, pedir fortalezas, debilidades y razonamiento además del puntaje; sin eso los puntajes se amontonan cerca de 6. Se pueden promediar puntajes de código y de modelo.

## Técnicas de prompt engineering

Ciclo: fijar objetivo, escribir prompt inicial, evaluar, aplicar una técnica, reevaluar. Un cambio a la vez. En el ejemplo del curso (plan de comidas para atletas) el puntaje parte en 2,32.

- **Claro y directo:** la primera línea es la más importante. Instrucción con verbo de acción ("Genera un plan de comidas de un día..."), no una pregunta vaga. Sube a 3,92.
- **Específico:** lista de cualidades de la salida (largo, estructura, elementos) en casi todo prompt; pasos de proceso para problemas complejos. Sube a 7,86.
- **Estructura con etiquetas XML:** separan instrucciones de datos cuando se interpolan contenidos grandes. Nombres descriptivos (`<sales_records>`, no `<data>`).
- **Ejemplos (one-shot, multi-shot):** pares entrada/salida en etiquetas como `<sample_input>` e `<ideal_output>`, más una frase que explique por qué la salida es buena. Útiles para casos borde (sarcasmo), formatos complejos y tono. Buenos ejemplos salen de las salidas mejor puntuadas del eval.

## Tool use: fundamentos

Claude solo sabe lo de su entrenamiento. Tool use le permite pedir datos o acciones externas.

Flujo: (1) se envía la pregunta más los schemas de tools; (2) Claude responde pidiendo una tool; (3) el servidor ejecuta la función; (4) se devuelve el resultado; (5) Claude redacta la respuesta final.

**Función de tool:** función Python normal con nombres descriptivos, validación de entradas y errores claros. Claude ve el error y puede reintentar con parámetros corregidos.

**Schema:** tres partes: `name`, `description` (3 a 4 frases: qué hace, cuándo usarla, qué devuelve) e `input_schema` (JSON Schema de los argumentos). Se puede pedir a Claude que lo genere a partir de la función. Tipo `ToolParam` del SDK para chequeo de tipos.

```python
get_current_datetime_schema = {
    "name": "get_current_datetime",
    "description": "Returns the current date and time formatted according to the specified format",
    "input_schema": {
        "type": "object",
        "properties": {
            "date_format": {"type": "string", "description": "strftime format codes."}
        },
        "required": [],
    },
}
response = client.messages.create(model=model, max_tokens=1000, messages=messages, tools=[get_current_datetime_schema])
```

**Mensajes de varios bloques:** cuando Claude usa una tool, `content` trae un bloque de texto y un bloque `tool_use` (con `id`, `name` e `input`). Al guardar el historial hay que conservar `response.content` completo, no solo el texto.

## Tool use: ciclo completo

**Devolver resultados:** bloque `tool_result` dentro de un mensaje `user`, con `tool_use_id` igual al `id` del bloque `tool_use`, `content` (salida serializada como string) e `is_error`. Si Claude pide varias tools en una respuesta, cada una lleva su ID y cada resultado debe calzar con el suyo. La petición de seguimiento debe incluir de nuevo los schemas de tools.

**Bucle de conversación:** llamar a Claude hasta que `stop_reason` deje de ser `"tool_use"`.

```python
def run_conversation(messages):
    while True:
        response = chat(messages, tools=[...])
        add_assistant_message(messages, response)
        if response.stop_reason != "tool_use":
            break
        tool_results = run_tools(response)
        add_user_message(messages, tool_results)
    return messages

def run_tools(message):
    results = []
    for req in [b for b in message.content if b.type == "tool_use"]:
        try:
            out = run_tool(req.name, req.input)
            results.append({"type": "tool_result", "tool_use_id": req.id,
                            "content": json.dumps(out), "is_error": False})
        except Exception as e:
            results.append({"type": "tool_result", "tool_use_id": req.id,
                            "content": f"Error: {e}", "is_error": True})
    return results
```

Agregar una tool: escribir la función, definir el schema, sumar el schema a la lista y agregar el caso en el enrutador `run_tool`.

**Streaming con tools:** llegan eventos de JSON de entrada con `partial_json` (trozo) y `snapshot` (acumulado). Por defecto la API retiene los trozos hasta tener un par clave-valor de primer nivel completo y validado, por eso se ven pausas y ráfagas. *Fine-grained tool calling* desactiva esa validación: los trozos llegan apenas se generan, pero el JSON puede venir inválido y el código debe tolerarlo.

**Tools incorporadas:**

- **Text editor:** Claude ya conoce el schema (ver, crear, reemplazar, insertar, deshacer en archivos), pero la implementación de las operaciones la escribe uno. Se declara con un stub `{"type": "text_editor_<versión>", "name": "str_replace_editor"}`; la versión depende del modelo, revisar la documentación.
- **Web search:** la ejecuta Anthropic; basta el schema `{"type": "web_search_<versión>", "name": "web_search", "max_uses": 5}`. Hay que habilitarla en la consola de la organización. `allowed_domains` limita las fuentes. La respuesta trae bloques de texto, la consulta usada, los resultados y citas con URL y texto citado.

## RAG

Para documentos que no caben o no conviene meter enteros en el prompt: se trocean, y por cada pregunta se incluyen solo los trozos relevantes. Ventajas: foco, escala, menor costo y latencia. Costos: preprocesamiento, buscador, y riesgo de que el trozo no traiga todo el contexto.

**Estrategias de troceo:**

| Estrategia | Cómo | Cuándo |
|---|---|---|
| Por tamaño | Largos iguales, con solapamiento | Respaldo que sirve para cualquier contenido, incluido código |
| Por estructura | Encabezados y secciones | Mejor resultado si se controla el formato (Markdown) |
| Por oraciones | Grupos de oraciones con solapamiento | Punto medio para texto corrido |
| Semántica | Agrupa oraciones relacionadas | Más relevante y más cara |

**Embeddings:** representación numérica del significado de un texto; cada dimensión es una cualidad que el modelo aprendió y que no se puede nombrar. Anthropic no ofrece embeddings; el curso usa VoyageAI (`voyageai.Client().embed([...], model="voyage-3-large", input_type="query")`).

**Flujo completo:** trocear → generar embeddings (normalizados a magnitud 1) → guardar en base vectorial → al llegar la pregunta, generar su embedding con el mismo modelo → buscar los más cercanos → armar el prompt con pregunta y trozos.

Similitud coseno: de -1 a 1, cerca de 1 es muy similar. Distancia coseno = 1 − similitud; cerca de 0 es muy similar.

En la base vectorial se guarda el embedding junto con el texto original (o una referencia): al buscar se necesita el texto, no los números.

**Búsqueda híbrida:** la búsqueda semántica sola falla con términos exactos (un ID como `INC-2023-Q4-011`). Se corre en paralelo una búsqueda léxica con **BM25**: tokeniza la consulta, cuenta frecuencia de cada término en los documentos, da más peso a los términos raros y devuelve los documentos con más apariciones de esos términos.

**Fusión de resultados, Reciprocal Rank Fusion:** `RRF(d) = Σ 1 / (k + rango_i(d))`, con k habitual de 60. Un documento bien ubicado en ambos índices sube. Si todos los índices exponen la misma interfaz (`add_document`, `search`), un `Retriever` los envuelve y se pueden sumar índices nuevos sin acoplar.

## Extended thinking

Da a Claude espacio para razonar antes de responder. La respuesta trae un bloque de thinking y uno de texto. Mejora precisión en tareas difíciles y da transparencia; cuesta más (se pagan los tokens de thinking), añade latencia y complica el manejo de la respuesta.

- Cuándo: después de optimizar el prompt, si los evals siguen sin alcanzar la precisión requerida.
- Presupuesto mínimo de 1.024 tokens; `max_tokens` debe ser mayor que el presupuesto.
- El bloque trae una **firma** criptográfica: impide alterar el razonamiento.
- **Redacted thinking:** si los sistemas de seguridad marcan el razonamiento, llega cifrado; se devuelve tal cual en el historial para no perder contexto.
- No es compatible con prefill del asistente ni con temperature.

## Imágenes y PDF

Imágenes: hasta 100 por petición, 5 MB cada una; 8.000 px máximo con una imagen, 2.000 px con varias; por base64 o URL. Costo aproximado: `tokens = (ancho × alto) / 750`.

```python
{"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": image_bytes}}
```

Valen las mismas técnicas de prompt que con texto: pasos de análisis, verificación por un segundo método y ejemplos one-shot. Un prompt simple ("¿cuántas bolitas hay?") da conteos malos; una metodología paso a paso los corrige.

PDF: igual que imagen pero `"type": "document"` y `"media_type": "application/pdf"`. Claude lee texto, imágenes, gráficos y tablas del documento.

## Citas

Agregar `"title"` y `"citations": {"enabled": True}` al bloque de documento. Cada cita trae `cited_text`, `document_index`, `document_title` y páginas de inicio y fin; con texto plano (`"type": "text"`, `"media_type": "text/plain"`) trae posiciones de caracteres. Permite construir interfaces donde el usuario verifica la fuente.

## Prompt caching

Reutiliza el trabajo de procesar la parte inicial del prompt: respuestas más rápidas y parte cacheada más barata. La primera petición escribe en caché; las siguientes leen.

- No es automático: se marca un **cache breakpoint** con `"cache_control": {"type": "ephemeral"}` en un bloque (forma larga del bloque de texto).
- Se cachea todo lo anterior al breakpoint, incluido. El contenido debe ser **idéntico**: un carácter distinto invalida.
- Orden de procesamiento: tools → system → messages. Hasta 4 breakpoints.
- Mínimo de 1.024 tokens para que se cachee.
- Duración según el curso: una hora. Verificar en la documentación vigente, porque los plazos y precios de caché han cambiado.
- Mejores candidatos: system prompt y definiciones de tools, que casi no cambian.
- `usage` muestra `cache_creation_input_tokens` al escribir y `cache_read_input_tokens` al leer.

```python
params["system"] = [{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}]
# tools: copiar la lista y poner cache_control en la última tool
```

## Files API y ejecución de código

**Files API:** subir un archivo una vez y referenciarlo por `file_id` en vez de mandarlo en base64 cada vez.

**Code execution:** tool de servidor; Claude ejecuta Python en un contenedor Docker aislado, sin red, varias veces por conversación. Se declara con `{"type": "code_execution_<versión>", "name": "code_execution"}`.

Juntas: como el contenedor no tiene red, la Files API es la vía de entrada y salida de datos. Se sube un CSV, se incluye un bloque `{"type": "container_upload", "file_id": ...}` y se pide el análisis. La respuesta trae bloques de texto, de código ejecutado y de resultados; los archivos generados (gráficos) llegan como IDs que se descargan por la Files API.

## MCP

Mismo contenido que el curso Introduction to Model Context Protocol: ver [introduction-to-model-context-protocol.md](introduction-to-model-context-protocol.md). Resumen: MCP traslada la definición y ejecución de tools a servidores especializados; el cliente MCP lista y llama tools; tres primitivas (tools que controla el modelo, resources que controla la aplicación, prompts que controla el usuario).

## Claude Code y Computer Use

**Claude Code:** asistente de código en la terminal con tools de archivos, terminal, web y cliente MCP incorporado.

- `/init` recorre el repo y escribe `CLAUDE.md` (comandos de build, guías de estilo, patrones), que entra como contexto en cada conversación. Niveles: project (compartido), local (fuera de git) y user (todos los proyectos).
- Flujo que mejor rinde: (1) darle contexto, pidiéndole leer los archivos relevantes; (2) pedir un plan, sin escribir código; (3) pedir la implementación.
- Variante con tests: contexto → pedir casos de prueba → implementar los tests → escribir código hasta que pasen.
- Agregar un servidor MCP: `claude mcp add <nombre> <comando para iniciarlo>`. Ejemplos de servidores: Sentry, Playwright, Figma, Atlassian, Firecrawl, Slack.

**Computer Use:** conjunto de tools con las que Claude maneja un escritorio: navega, hace clic y escribe, recibiendo una captura de pantalla después de cada acción.

## Workflows y agentes

**Workflow:** serie predefinida de llamadas a Claude para un problema conocido. Se usa cuando se puede dibujar el flujo de pasos de antemano.

**Agente:** se le da a Claude un objetivo y un conjunto de tools, y él arma el plan. Se usa cuando no se sabe qué tarea ni qué parámetros llegarán.

Patrones de workflow:

| Patrón | Cómo funciona | Cuándo |
|---|---|---|
| Evaluator-optimizer | Un productor genera, un evaluador califica y devuelve feedback hasta aceptar | Hay criterio claro de calidad (imagen a modelo CAD, con render comparado contra el original) |
| Parallelization | Se parte la tarea en subtareas independientes, corren en paralelo y un paso final agrega | Decisión con varios criterios o dominios (evaluar un material por petición) |
| Chaining | Subtareas en secuencia; puede haber proceso sin LLM entre pasos | Prompt largo donde Claude ignora restricciones: generar primero, luego revisar con instrucciones puntuales |
| Routing | Una primera llamada clasifica la entrada y la deriva a un pipeline especializado | Pedidos diversos que necesitan tratamientos distintos |

**Diseño de tools para agentes:** tools abstractas y combinables, no hiperespecializadas. Claude Code tiene `bash`, `read`, `write`, `edit`, `glob` y `grep`, y no una tool "refactorizar": combina las básicas.

**Inspección del entorno:** Claude actúa a ciegas si no puede ver el resultado de sus acciones. Leer antes de escribir, captura después de cada acción de interfaz, revisar la respuesta de la API, validar lo generado. Pregunta de diseño: "¿cómo sabrá Claude si esta acción funcionó?".

**Workflows contra agentes:**

| | Workflows | Agentes |
|---|---|---|
| Precisión | Mayor: una subtarea a la vez | Menor tasa de éxito |
| Pruebas y evals | Fáciles: pasos conocidos | Difíciles: pasos impredecibles |
| Flexibilidad | Baja | Alta; resuelven casos no previstos y pueden pedir datos al usuario |

Recomendación del curso: implementar workflows siempre que se pueda y recurrir a agentes solo cuando de verdad hagan falta. Al usuario le importa que el producto funcione de forma consistente.
