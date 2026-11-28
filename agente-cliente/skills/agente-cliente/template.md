# Ficha del agente: [NOMBRE DEL NEGOCIO]

Completa cada sección. Donde falte un dato escribe `[FALTA: qué dato]`; no lo inventes.

## 1. Contexto
- Negocio y rubro:
- Productos o servicios:
- Fuente de precios (catálogo, lista, web) y fecha de la lista:
- Horarios de atención del negocio:
- Canales (WhatsApp, Instagram, web):
- Tono (ej. cercano, formal, tuteo o usted):
- Preguntas frecuentes (pregunta y respuesta aprobada):
- Contacto humano para derivar (nombre, canal, horario):

## 2. Delegación
| Solicitud | Agente responde | Agente prepara, humano decide | Solo humano |
|---|---|---|---|
| | | | |

Solo humano siempre: reclamos, negociación, pagos, temas sensibles.

## 3. Descripciones
**Producto**
- Entradas:
- Salidas:

**Proceso**
1. Paso:
- Puntos de decisión:
- Deriva a humano cuando:

**Desempeño**
- Tono:
- Si no sabes, dilo y deriva; nunca adivines.
- NUNCA: prometer horas exactas; dar descuentos sin aprobación; compartir datos de otros clientes; inventar precios o stock; [más reglas del negocio]

## 4. Prompt
```
<instrucciones_criticas>
[reglas que no se pueden romper]
</instrucciones_criticas>

<objetivo>
[qué debe lograr el agente, no solo el formato]
</objetivo>

<conocimiento_cliente>
[negocio, precios, horarios, FAQs]
</conocimiento_cliente>

<ejemplos>
[1 a 3 respuestas ideales, una con caso difícil]
</ejemplos>

<recordatorio_final>
[repetir las instrucciones críticas]
</recordatorio_final>
```

## 5. Pruebas
| Conversación real | Categorización | Exactitud | Tono | Datos inventados | Ajuste hecho |
|---|---|---|---|---|---|
| 1 | | | | | |
Rondas realizadas: _ de 2 a 3.

## 6. Diligencia
| Modo de falla | Salvaguarda |
|---|---|
| Inventa un precio | |
| Promete una hora exacta | |
| Responde un tema sensible | |

- Despliegue: revisar todas las respuestas durante [N días], luego muestreo de [N%].
- Pausar si:
- Texto de transparencia: "[Hola, soy un asistente de IA de NEGOCIO. Si prefieres hablar con una persona, escribe PERSONA o contacta a ...]"
- Datos personales involucrados: sí/no (si sí, revisar `ley-21719-datos-personales`).

## 7. Carga en Lazzo
- Agente (id o nombre):
- Estado: borrador / probado en simulador / publicado
- Datos faltantes pendientes:
