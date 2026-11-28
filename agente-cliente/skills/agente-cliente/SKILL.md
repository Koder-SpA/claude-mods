---
name: agente-cliente
description: "Trigger: configurar agente para un cliente, onboarding de cliente en Lazzo, prompt del agente de un negocio, base de conocimiento del cliente. Arma la especificación del agente de atención (WhatsApp, Instagram, web chat) de un negocio nuevo con el método 4D de Anthropic: delegación, descripciones de producto, proceso y desempeño, pruebas con conversaciones reales y diligencia; luego la carga donde Lazzo guarda la configuración."
---

Configura el agente de atención de un negocio cliente nuevo en Lazzo con el método 4D (Delegación, Descripción, Discernimiento, Diligencia). El entregable es una ficha del cliente (formato en [template.md](template.md)) y, después, esa ficha cargada en Lazzo. Detalle de cada carga y de los endpoints: [lazzo.md](lazzo.md).

Regla base: jamás inventes precios, horarios ni políticas. Si falta un dato, deja un placeholder `[FALTA: ...]` y lista lo que falta al final.

## 1. Contexto del cliente

Reúne, preguntando solo lo que no encuentres en lo que el usuario ya compartió: negocio y rubro, productos o servicios, de dónde salen los precios (catálogo, lista, web), horarios, canales (WhatsApp, Instagram, web), tono, preguntas frecuentes, y contacto humano para derivar (nombre, canal, horario).

## 2. Delegación

Clasifica cada tipo de solicitud en una de tres columnas:
- **Agente responde:** información que existe y es estable (horarios, ubicación, catálogo, FAQs).
- **Agente prepara y humano decide:** cotizaciones, reservas con excepciones, cualquier cosa con consecuencia comercial.
- **Solo humano:** reclamos, negociación, pagos, temas sensibles (salud, legal, menores, enojo fuerte).

## 3. Tres descripciones

- **Producto:** qué recibe el agente (mensaje, canal, historial) y qué entrega (respuesta, dato capturado, derivación).
- **Proceso:** pasos, puntos de decisión y cuándo deriva a un humano.
- **Desempeño:** tono, y la regla "si no sabes, dilo y deriva; nunca adivines". Lista de NUNCA: no prometer horas exactas, no dar descuentos sin aprobación, no compartir datos de otros clientes, no inventar precios ni stock.

Reglas del prompt: instrucciones críticas al inicio y repetidas al final; di el objetivo, no solo el formato; separa instrucciones y conocimiento del cliente con etiquetas XML (`<instrucciones>`, `<conocimiento>`); incluye 1 a 3 ejemplos de respuesta ideal, uno de ellos un caso difícil.

## 4. Prueba con conversaciones reales

Pide 3 a 5 conversaciones pasadas del cliente (anonimizadas). Para cada una revisa: categorización correcta (según la delegación), exactitud, tono y datos inventados. Itera 2 a 3 rondas corrigiendo la ficha, no parches sueltos. No valides con conversaciones sintéticas.

## 5. Diligencia

- Al menos 3 modos de falla, cada uno con su salvaguarda (ej. precio inventado: solo responde precios de la ficha, si no, deriva).
- Despliegue: revisar todas las respuestas al inicio, luego muestrear.
- Disparadores de pausa: dato inventado detectado, queja de un cliente final, tema sensible respondido por el agente.
- Texto de transparencia: dile al usuario final que habla con una IA y cómo llegar a un humano.
- Si se tratan datos personales, usa también la skill `ley-21719-datos-personales` (ley chilena).

## 6. Cargar en Lazzo

Según el código de Lazzo (ver [lazzo.md](lazzo.md)): la configuración por cliente es el `AgentConfig` del agente, que se guarda como borrador con `PUT /agents/:id/draft`, se prueba en el simulador y se publica con `POST /agents/:id/publish`. Mapea la ficha a `context.business`, `limits`, `objections`, `escalation`, `extraRules`. No publiques sin que el usuario lo confirme. Si no puedes acceder a la instancia de Lazzo del cliente, dilo: "pedir al usuario dónde se carga".

Cierra con: ficha completa, lista de datos faltantes y estado de carga (borrador, probado, publicado).
