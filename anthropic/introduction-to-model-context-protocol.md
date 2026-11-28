# Introduction to Model Context Protocol

Apuntes del curso de Anthropic Academy. Fuente: https://anthropic.skilljar.com/introduction-to-model-context-protocol (11 lecciones + evaluación final). Leído el 2026-11-28.

## Qué resuelve MCP

Capa de comunicación que da a Claude contexto y herramientas sin escribir el código de integración. Mueve la definición y ejecución de tools desde el servidor propio hacia servidores MCP especializados. Ejemplo: en vez de escribir y mantener todos los schemas de la API de GitHub, se conecta un servidor MCP de GitHub que ya los expone.

- Cualquiera puede escribir un servidor MCP; a menudo lo publica el propio proveedor del servicio.
- **MCP no es lo mismo que tool use.** Tool use es cómo Claude llama a una tool; MCP define quién hace el trabajo de implementarla. Son complementarios.

## Cliente MCP

Puente entre el servidor de la aplicación y el servidor MCP. MCP es agnóstico al transporte: lo más común es stdio en la misma máquina; también HTTP, WebSockets y otros.

Mensajes principales:

- `ListToolsRequest` / `ListToolsResult`: qué tools ofrece el servidor.
- `CallToolRequest` / `CallToolResult`: ejecutar una tool con argumentos.

Flujo completo de una consulta:

1. Usuario pregunta al servidor de la aplicación.
2. La aplicación pide la lista de tools al cliente MCP, que la obtiene del servidor MCP.
3. La aplicación envía a Claude la pregunta más las tools.
4. Claude decide usar una tool.
5. La aplicación pide al cliente MCP ejecutarla; el servidor MCP llama a la API externa.
6. El resultado vuelve a Claude como tool result.
7. Claude redacta la respuesta final.

## Definir tools (SDK de Python)

```python
from mcp.server.fastmcp import FastMCP
from pydantic import Field

mcp = FastMCP("DocumentMCP", log_level="ERROR")

@mcp.tool(
    name="read_doc_contents",
    description="Read the contents of a document and return it as a string."
)
def read_document(
    doc_id: str = Field(description="Id of the document to read")
):
    if doc_id not in docs:
        raise ValueError(f"Doc with id {doc_id} not found")
    return docs[doc_id]
```

El decorador registra la tool; los type hints y `Field` generan el schema. Sin JSON escrito a mano. Los errores son excepciones normales de Python.

## Inspector

`mcp dev mcp_server.py` (o `uv run mcp dev mcp_server.py`) abre un inspector en el navegador. Connect, luego pestañas Tools, Resources y Prompts para probar cada primitiva. Mantiene el estado del servidor entre llamadas, así se prueba editar y luego leer.

## Implementar el cliente

En proyectos reales se implementa cliente o servidor, rara vez ambos. El cliente envuelve una `ClientSession` del SDK y se encarga de cerrar la conexión.

```python
async def list_tools(self) -> list[types.Tool]:
    result = await self.session().list_tools()
    return result.tools

async def call_tool(self, tool_name: str, tool_input: dict):
    return await self.session().call_tool(tool_name, tool_input)
```

## Resources

Exponen datos de solo lectura, como un handler GET. El cliente envía `ReadResourceRequest` con un URI y recibe `ReadResourceResult`.

- **Directos:** URI fijo, sin parámetros. `@mcp.resource("docs://documents", mime_type="application/json")`
- **Con plantilla:** parámetros en el URI que llegan como argumentos. `@mcp.resource("docs://documents/{doc_id}", mime_type="text/plain")`

El SDK serializa el valor devuelto. `mime_type` indica al cliente cómo interpretar el contenido.

Lectura en el cliente:

```python
async def read_resource(self, uri: str) -> Any:
    result = await self.session().read_resource(AnyUrl(uri))
    resource = result.contents[0]
    if isinstance(resource, types.TextResourceContents):
        if resource.mimeType == "application/json":
            return json.loads(resource.text)
        return resource.text
```

Uso típico: menciones `@documento`. El contenido entra directo al prompt, sin que Claude gaste una llamada de tool.

## Prompts

Instrucciones prearmadas y probadas que el servidor ofrece a los clientes. El autor del servidor invierte en redactar y evaluar el prompt; el usuario lo usa como comando (por ejemplo `/format doc_id`).

```python
@mcp.prompt(
    name="format",
    description="Rewrites the contents of the document in Markdown format."
)
def format_document(
    doc_id: str = Field(description="Id of the document to format")
) -> list[base.Message]:
    prompt = f"..."
    return [base.UserMessage(prompt)]
```

En el cliente: `session().list_prompts()` y `session().get_prompt(nombre, args)`; los argumentos se interpolan en la plantilla y vuelven como mensajes listos para el modelo.

## Qué primitiva usar

| Primitiva | Quién la controla | Para qué |
|---|---|---|
| Tools | El modelo | Dar a Claude capacidades nuevas que usa por su cuenta |
| Resources | La aplicación | Traer datos para la interfaz o para sumar contexto |
| Prompts | El usuario | Flujos predefinidos que el usuario dispara (botón, slash command) |
