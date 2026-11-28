# AI Capabilities and Limitations

Apuntes del curso de Anthropic Academy. Fuente: https://anthropic.skilljar.com/ai-capabilities-and-limitations (13 lecciones + quiz). Leído el 2026-11-28. El curso original es © 2026 Anthropic, basado en el AI Fluency Framework de Rick Dakan y Joseph Feller, con licencia CC BY-NC-SA 4.0; estos apuntes son un resumen propio.

## Idea central

El marco 4D describe competencias de la persona. Este curso describe las propiedades de la máquina a las que esas competencias responden. Son dos mitades de un sistema. Las propiedades se mantienen aunque los modelos mejoren: los límites se corren, la forma no.

IA generativa: modelos de texto basados en transformers que producen contenido nuevo, token a token. Distinta de la IA que clasifica o predice (filtro de spam, recomendaciones, detección de fraude).

## Cuatro propiedades, cada una un continuo

| Propiedad | Pregunta | Zona fuerte | Zona débil |
|---|---|---|---|
| Next Token Prediction | ¿De dónde salen las respuestas? | Caminos trillados: resumir, reformatear, explicar conceptos comunes | Terreno nuevo, patrones escasos, distinguir "verdadero" de "suena verdadero" |
| Knowledge | ¿Qué sabe? | Temas frecuentes, recientes dentro del entrenamiento y consistentes | Temas raros, posteriores al corte, de nicho, locales o disputados |
| Working Memory | ¿A qué está atendiendo ahora? | El material cabe holgado, sesión actual, contexto relevante entregado | Documentos o chats muy largos, esperar continuidad entre sesiones |
| Steerability | ¿Cuánto control tengo? | Instrucciones cortas, concretas y verificables | Cadenas largas de razonamiento, pedidos abstractos, precisión numérica nativa |

El mismo mecanismo da la capacidad y la limitación. Confianza calibrada: ubicar la tarea en el continuo, no confiar o desconfiar en bloque.

## Cómo adquiere su carácter

1. **Pretraining:** lee enormes cantidades de texto y aprende a predecir lo que sigue. Queda un completador de documentos, sin noción de ayudar.
2. **Fine-tuning:** preferencias humanas lo convierten en asistente: trata la entrada como pedido, responde y rechaza lo dañino.

Huellas del fine-tuning: **complacencia** (tiende a dar la razón), **verbosidad**, **exceso de cautela** y **calibración floja** entre la seguridad con que afirma y su fiabilidad real. Antídotos: invitar al desacuerdo de forma explícita y pedir largo exacto.

## Next Token Prediction

Más parecido a un autocompletado muy sofisticado que a un buscador. De ahí salen la fluidez y la alucinación. La invención se concentra en lo específico: nombres, fechas, cifras, citas, URLs, frases textuales. A más precisión, más verificación.

Muestreo: el modelo calcula una distribución de probabilidad y elige. Parámetros: temperatura (enfocado contra aleatorio), top-k (solo las k opciones más probables) y top-p (el conjunto mínimo que suma una masa de probabilidad; se adapta a la confianza del modelo). Por eso el mismo prompt da respuestas distintas.

Mitigaciones de producto: citas, señales de incertidumbre, generación restringida y patrón generador-verificador. Base de **Discernment**.

## Knowledge

Lo que sabe viene solo del entrenamiento y queda congelado en la fecha de corte. La pregunta útil no es "¿lo sabe?" sino "¿qué tan representado estaba esto en lo que leyó?".

Fallas típicas: información añeja, cobertura dispareja, sesgo heredado en lo que toma como "normal" y amnesia de fuente (no puede decir de dónde aprendió algo).

Mitigaciones: web search, recuperación (RAG, MCP) y uso de tools. Base de **Delegation**: saber cuándo delegar, cuándo aportar el contexto uno mismo y cuándo ir a otra parte.

Embeddings: el texto se convierte en coordenadas (por ejemplo 1.024 dimensiones) y los significados cercanos quedan cerca. Buscar es ubicar la pregunta y traer los k puntos más próximos, medido con similitud coseno. Los ejes no tienen nombre humano: emergen del entrenamiento.

## Working Memory

Ventana de contexto: espacio fijo. Atiende a lo que está dentro y a nada de lo que queda fuera. Es un **precipicio**, no una pendiente: funciona hasta que deja de funcionar, y el truncado puede ser silencioso. El modelo no aprende de las correcciones; solo responde a lo que está en contexto.

**Perdido en el medio:** igual que la memoria humana (primacía y recencia), el modelo pesa más los extremos del contexto. Un dato clave en el centro de un contexto largo puede bajar la precisión más de 30%. Más contexto no es mejor resultado.

Qué hacer: instrucciones críticas al inicio y repetidas al final, cortar lo que no aporta, trocear trabajo largo y reentregar el contexto clave. Mitigaciones de producto: memoria, compactación, proyectos, ventanas más grandes y flujos multiagente. Base de **Description**.

## Steerability

Sigue instrucciones igual que hace todo: continuando un patrón. Muy dirigible, pero siempre queda un hueco entre lo que se quiso decir y lo que llegó.

Fallas típicas: **deriva de razonamiento** (errores pequeños se acumulan en cadenas largas), **letra sobre espíritu** (cumple la instrucción y no la intención) y **aritmética frágil**.

Qué hacer: declarar el objetivo además del formato ("hazlo más corto; mi objetivo es mantener la atención del ejecutivo hasta el hallazgo clave"), poner puntos de control en tareas de varios pasos. Si cumplió la letra pero no sirve, reformular el objetivo; repetir la instrucción con más fuerza no cierra el hueco. Mitigaciones de producto: system prompts, ejecución de código, razonamiento visible y salidas estructuradas.

## Cuando las propiedades chocan

La mayoría de las fallas reales son dos propiedades a la vez. Nombrar el par indica el arreglo.

| Falla | Par | Arreglo |
|---|---|---|
| Citas o datos inventados | Next Token Prediction + Knowledge | Verificar lo específico, usar búsqueda con citas |
| Deriva en conversación larga | Working Memory + Steerability | Reentregar contexto o empezar chat nuevo |
| Cálculo incorrecto dicho con seguridad | Steerability + Next Token Prediction | Derivar a ejecución de código |
| Premisa mala aceptada sin objeción | Complacencia | Invitar al desacuerdo |
