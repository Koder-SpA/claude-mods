# Introduction to Claude Cowork

Apuntes del curso de Anthropic Academy. Fuente: https://anthropic.skilljar.com/introduction-to-claude-cowork (14 lecciones + quiz). Leído el 2026-11-28.

## Qué es Cowork

Claude hecho para el trabajo, no solo para la respuesta. La idea central: **delegar, no chatear**. Se describe un resultado y Claude planifica, ejecuta y entrega el entregable terminado. Trabaja en el entorno del usuario: sus archivos, sus apps (conectores), su navegador (Claude in Chrome) y sus herramientas.

- **Chat:** pensar con Claude, turno a turno; el usuario une los pasos.
- **Cowork:** delegar una tarea completa de varios pasos y herramientas.
- **Code:** construir software dentro del repo, con terminal y git.

Control: muestra el plan antes de empezar, pide permiso en acciones que importan y se puede redirigir en cualquier momento.

## Configuración

Disponible en app de escritorio (Mac y Windows), web y móvil; requiere plan de pago. El escritorio es el que puede abrir y guardar archivos locales.

- **Carpeta de trabajo:** la decisión más importante. Claude lee y escribe ahí. Elegir una carpeta acotada a un proyecto, con el contexto real (fuentes, plantillas).
- **Conectores:** correo y calendario, mensajería, almacenamiento en la nube, CRM y gestión de proyectos. Muchos conectores de nube son solo lectura y búsqueda; revisar la descripción de cada uno.
- **Sin conector:** Claude in Chrome lee y actúa sobre la página.
- Una tarea iniciada desde web o móvil llega a los conectores, no a las carpetas locales.

**Permisos:** dos modos. "Ask before acting" (por defecto) pausa antes de cada acción hacia afuera: enviar, publicar, compartir. "Act without asking" no pausa. En ambos modos Claude siempre pregunta antes de borrar un archivo de forma permanente, y ese aviso no se puede omitir.

## Qué tareas calzan

Tres patrones:

1. **Varios pasos:** reunir contexto, comparar, investigar, redactar, dar formato.
2. **Archivos reales:** el resultado es un Word, planilla, deck o PDF, y las entradas son archivos existentes.
3. **Varias herramientas:** correo, Slack, calendario, CRM en una sola delegación.

**Tareas programadas:** `/schedule` desde cero, o hacer la tarea una vez y luego `/schedule` para repetirla. Cadencias: cada hora, diaria, días hábiles o manual. Si solo usa conectores corre en remoto con el equipo apagado; si necesita archivos o apps locales, requiere la app abierta y se retoma al volver.

**Fuera del escritorio:** una tarea iniciada en web o móvil corre en remoto y se queda donde empezó.

## Primera tarea

Un buen prompt de Cowork nombra tres cosas:

- **El entregable:** formato y largo.
- **Las entradas:** carpeta, canales, rango de fechas, aplicación.
- **Los matices:** lo que el usuario sabe y Claude no vería.

Claude hace preguntas aclaratorias antes de empezar: cierran vacíos de contexto, no son fricción. Durante la tarea, interrumpir apenas se desvíe en vez de esperar al final. Al revisar: ¿cumple el objetivo?, ¿los datos coinciden con la fuente?, ¿hay algo que no se puede rastrear a una entrada? Si está casi bien, pedir cambios en vez de rehacer.

## Cuatro bloques que acumulan contexto

1. **Global instructions:** resumen fijo que aplica a cada sesión. Quién es el usuario, siglas y jerga, cómo quiere las entregas. Correcciones repetidas son candidatas a entrar aquí.
2. **Projects:** espacio por flujo de trabajo (cliente, entregable recurrente, lanzamiento). Tiene instrucciones, tareas programadas, contexto (carpetas o links) y memoria, que Claude construye sola con cada conversación. Se crea desde cero, desde una carpeta o desde un proyecto existente.
3. **Skills:** manual reutilizable que Claude carga cuando la tarea calza. Puede traer instrucciones (`SKILL.md`), assets (logos, plantillas), references (ejemplos de buen resultado) y scripts (pasos que deben salir siempre igual). Se construye conversando con Claude y se corrige pidiéndole el cambio.
4. **Plugins:** paquete de skills, conectores y subagentes en torno a un trabajo. Dos formas: un proceso de punta a punta, o las skills más usadas de un equipo. Se instalan en Customize → Plugins; se adaptan con Customize; `/setup-claude` entrevista y sugiere uno.

## Otras superficies

**Claude in Chrome:** puente para herramientas sin conector (dashboards internos, portales de proveedores, apps tras login). El usuario debe haber iniciado sesión; Claude no inicia sesión por él. Pide permiso en acciones sensibles.

**Claude for Microsoft 365:** complemento dentro de Excel, PowerPoint, Word y Outlook. Una conversación lleva el contexto de una app a otra. Regla: Cowork cuando el trabajo junta muchas fuentes y termina en un entregable; M365 cuando se edita el archivo abierto.

## Trabajar seguro

- Carpeta dedicada, nunca Documents, Downloads o Desktop completos.
- Respaldar lo irremplazable fuera del alcance de Cowork.
- Probar flujos nuevos sobre copias.
- Verbos destructivos explícitos: "quita la sección del borrador pero conserva el archivo".
- Nombrar límites en el prompt: "solo borrador, no envíes a nadie".
- Tareas programadas nuevas: que redacten para revisión antes de enviar solas.
- Leer el plan, detener si toca archivos o sitios no mencionados, leer cada confirmación antes de aprobar.

No usar Cowork para flujos regulados que exigen auditoría (su actividad no queda en audit logs; la Compliance API entrega transcripciones solo en Enterprise), ni para lo que no se confiaría a un colega sin supervisión, ni para datos personales muy sensibles fuera de lo aprobado por TI.

## Validar skills

Un eval es una prueba: entra un pedido realista, se mira la salida y se dice qué corregir. `skill-creator` genera dos o más prompts y, para cada uno, dos salidas: con la skill y sin ella. La comparación muestra si la skill mejora lo que Claude haría solo. Feedback específico, un cambio por vuelta. Suele bastar una o dos vueltas. La vara no es perfección: es que los casos que importan superen la base y que los casos no cubiertos estén nombrados.

## Compartir con el equipo

Marketplace privado de la organización, administrado por un admin. Tres niveles al publicar: Available, Installed by default y Required. El equipo lo usa pero no lo edita. Hábitos: un dueño por plugin, evals antes de cada publicación, nombres específicos (`sales-customer-renewal-prep`, no `meeting-prep`) y revisión trimestral.
