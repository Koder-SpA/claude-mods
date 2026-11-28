# Claude 101

Apuntes del curso de Anthropic Academy. Fuente: https://anthropic.skilljar.com/claude-101 (13 lecciones + certificado). Leído el 2026-11-28.

## Qué es Claude

Asistente pensado como compañero de trabajo, no solo chatbot. Entrenado con principios (Constitutional AI) para ser seguro, honesto y dirigible en tono y comportamiento. Fuerte en escritura, investigación y análisis, código, razonamiento y aprendizaje. Ventana de contexto de 200K tokens o más (unas 500 páginas); hasta 1M en planes de pago con modelos compatibles. Thinking: puede razonar paso a paso antes de responder. Learning mode: guía el razonamiento en vez de dar la respuesta.

Superficies: Claude.ai (web, escritorio, móvil; se sincroniza), Claude Code, Claude Tag (Slack), Claude Design, Claude for Microsoft 365, Claude in Chrome.

## Primer prompt

Hablarle como a un colega: natural, conciso, conversacional. Tres partes de un buen prompt:

- **Preparar el escenario:** rol, objetivo, contexto.
- **Definir la tarea:** qué acción (escribir, analizar, construir).
- **Fijar reglas:** estilo, tono, formato, ejemplos.

Contexto extra: archivos (PDF, DOCX, CSV, TXT, imágenes), conectores y preferencias en Settings > "Instructions for Claude". Iterar: preguntas de seguimiento, feedback concreto, redirigir, o chat nuevo si se desvió. El lápiz edita y reenvía un mensaje. Memory guarda rol, preferencias y decisiones entre chats (editable en Settings). Skills aplican instrucciones reutilizables de forma automática.

## Mejores resultados

| Problema | Causa | Arreglo |
|---|---|---|
| Respuesta genérica | Falta contexto | Audiencia, rol, restricciones |
| Largo incorrecto | Claude adivina | Pedir largo explícito |
| Formato distinto | Entendió el qué, no el cómo | Mostrar un ejemplo |
| Dato falso con tono seguro | Alucinación en datos específicos | Verificar, pedir fuentes, activar web search |
| Tono incorrecto | Usa tono profesional por defecto | Describir el tono o dar muestra |

El primer prompt rara vez sale perfecto: es el inicio de una conversación.

**AI Fluency, marco 4D:** Delegation (qué hace la persona y qué la IA), Description (comunicar bien), Discernment (evaluar la salida), Diligence (uso responsable, transparencia, rendir cuentas).

**Evals simples:** juntar 5 a 10 ejemplos de una tarea recurrente, escribir prompts que generen lo mismo, comparar con los originales y ajustar.

## Tres formas de trabajo en el escritorio

| Trabajo | Forma | Dónde |
|---|---|---|
| Preguntar, idear, redactar turno a turno | Conversación | Chat (entrada rápida con doble Option, capturas, dictado) |
| Tarea de varios pasos, con entregable, entre herramientas o programada | Delegar | Cowork |
| Escribir, probar y entregar código | Construir software | Pestaña Code (local o nube) |

Cowork: acceso a carpeta local (lee y guarda ahí), tareas programadas (corren en remoto aunque el equipo duerma; si necesitan archivos locales, solo con la app abierta), subagentes en paralelo, proyectos, uso del navegador con Claude in Chrome, computer use (research preview en Pro y Max) y plugins por rol. Antes de actuar muestra el plan y pide aprobación en acciones sensibles. Disponible en Pro, Max, Team y Enterprise.

Code: modos Manually approve, Accept edits y Plan; sesiones en la nube siguen aunque se cierre la app.

## Projects

Espacios con memoria, historial, base de conocimiento e instrucciones propias. Sirven para trabajo continuo con material de referencia repetido, requisitos constantes o colaboración. Las instrucciones aplican a todos los chats del proyecto y pueden automatizar ("cuando suba una transcripción, resume con esta plantilla"). Al acercarse al límite de contexto, el proyecto pasa a RAG y busca solo lo relevante: hasta 10 veces más capacidad. Nombrar archivos de forma descriptiva ayuda a la búsqueda. Permisos al compartir (Team y Enterprise): Can view, Can edit, Owner.

## Artifacts

Salidas independientes (documento, deck, diseño, dashboard, prototipo) en una ventana junto al chat. En planes de pago quedan en la pestaña Artifacts; en Free viven en la conversación.

- **Claude Design:** landing, one-pager, mockup, prototipo; edición en canvas y sistema de diseño propio.
- **Claude Slides:** presentaciones; exporta a PowerPoint o PDF.
- **Claude Docs:** documentos vivos con edición simultánea y comentarios; exporta a Google Docs o .docx.

Los tres están en beta en planes de pago. Tres formas de cambiar un artifact: editar directo, comentar sobre el elemento, o pedirlo en la conversación. Un artifact se comparte por link; la creación de archivos entrega un archivo descargable.

## Skills

Carpetas de instrucciones, scripts y recursos que Claude carga cuando hacen falta. Las de Anthropic cubren Excel, Word, PowerPoint y PDF. Las propias codifican flujos repetibles. Requieren "Code execution and file creation" activo en Settings > Capabilities. Se crean conversando: Claude entrevista, recibe material de referencia y genera la skill. Instalar solo de fuentes confiables: pueden traer código ejecutable.

Projects guardan conocimiento (el qué); Skills ejecutan procesos (el cómo). Se complementan.

## Conectores

Dan a Claude acceso a herramientas y datos; pueden leer y actuar. Funcionan sobre MCP ("USB-C para IA"). Dos tipos: conectores web (servicios en la nube) y extensiones de escritorio (locales). Directorio en claude.ai/directory. Claude solo ve lo que el usuario ya puede ver; permisos acotados y revocables.

## Enterprise Search

Opción "Ask {organización}" en Team y Enterprise: proyecto preconfigurado que busca en documentos, chat y correo de la empresa y cita fuentes. Un Owner lo configura (conector de documentos y de chat obligatorios); luego cada usuario autentica sus cuentas. Respeta los permisos del origen y no indexa ni almacena los datos aparte.

## Research

Investigación agéntica: planifica con Thinking, lanza muchas búsquedas encadenadas, sintetiza y cita. Tarda minutos. Requiere web search activo. Usar para informes con varias fuentes; para un dato puntual basta web search; para razonar sin fuentes externas, Thinking; para conocimiento interno, Enterprise Search. Prompts: objetivo específico, secciones deseadas y restricciones.

## Otras superficies

- **Claude Code:** terminal, IDE, navegador o Slack; entiende el repo y ejecuta flujos completos.
- **Claude Tag:** Claude en Slack; resume hilos y puede abrir una sesión de Claude Code desde un reporte.
- **Claude for Excel, PowerPoint, Word y Outlook:** barra lateral que edita en el archivo abierto.
- **Claude in Chrome:** extensión que observa y actúa en el navegador; pide permiso en acciones de riesgo y bloquea sitios financieros por defecto. Recomendado para tareas de bajo riesgo en sitios confiables.
