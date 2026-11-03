---
description: Generar o auditar el pipeline de CI/CD de este proyecto
argument-hint: "[status]"
---

# CI/CD

Argumento: `$ARGUMENTS` (vacío = generar, `status` = auditar lo que ya existe).

Carga la skill `cicd` primero. Ella tiene las reglas, las plantillas y las fallas
ya vistas; este comando es el procedimiento.

El pipeline se escribe **dentro del proyecto en el que está trabajando la
persona**. Nunca crees un repositorio y nunca hagas push: deja los archivos en el
árbol de trabajo y detente.

## Generar

1. **Detecta antes de escribir.** Lee `package.json` (scripts reales y gestor de
   paquetes), la versión de Node, qué ramas existen en el remoto y si ya hay algo
   en `.github/workflows/`. No asumas `npm`, ni `main`, ni que existe `test`.
2. **Pregunta solo lo que no se puede leer:** dónde se despliega hoy y quién
   tiene acceso a ese proveedor. Todo lo demás sale del repo.
3. **Empieza por CI.** Si no hay ningún workflow, entrega solo verificación y
   para ahí. Un repo que nunca corrió tests en CI no necesita despliegue
   automático el mismo día.
4. **Copia la plantilla** de `assets/` que corresponda y ajústala a los scripts
   reales. Borra los pasos que el repo no puede correr en vez de dejarlos
   fallando.
5. **Los secretos quedan como `secrets.NOMBRE`.** Entrega la lista de los que hay
   que cargar y dónde se cargan. Si encuentras un secreto escrito en el repo,
   detente y repórtalo: hay que rotarlo.
6. **Corre el workflow una vez a mano** con `workflow_dispatch` o `gh workflow
   run`, y pega el resultado. Un pipeline que nunca corrió no está entregado.

## Auditar (`status`)

Revisa lo que ya existe y responde con hallazgos, sin tocar nada:

- ¿Qué dispara cada workflow y sobre qué ramas?
- ¿Algún paso lleva `continue-on-error` o `|| true` y por eso no verifica nada?
- ¿Las acciones están fijadas a una versión o apuntan a una rama móvil?
- ¿El health check prueba la aplicación o solo que el servidor responde?
- ¿Se puede revertir por etiqueta, o habría que reconstruir?
- ¿Hay algún secreto en texto plano?

Contrasta cada punto con `references/gotchas.md`: esas son las fallas que ya
pasaron y que un pipeline verde no detecta.

## Al terminar

Responde con: archivos creados o modificados, secretos pendientes de cargar, qué
verifica cada job, qué dispara el despliegue y cómo se revierte.
