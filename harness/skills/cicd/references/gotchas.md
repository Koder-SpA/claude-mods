# Fallas reales vistas en los repos de Koder

Cada una costó tiempo al menos una vez. Todas comparten la misma forma: **el
pipeline dice que salió bien y el cambio no está publicado.**

## Vercel mira el autor del commit, no quién mergea

```
Git author <usuario> must have access to the project on Vercel
to create deployments.
```

El build ni arranca. La PR se mergea igual porque el check no es obligatorio, así
que el repo queda al día y el dominio no. Se arregla dando acceso a esa identidad
de git en el proyecto de Vercel; el parche de empujar un commit vacío con otra
autoría funciona una vez y vuelve a fallar en la siguiente publicación.

**Regla:** después de mergear, verifica el dominio, no el estado de la PR.

## Mergear no publica

Un repo puede tener dos remotos: donde se trabaja y el que sirve el dominio.
Mergear en el primero no toca el segundo. Lo mismo con una app móvil: `eas build`
produce un binario y `eas update` publica JavaScript — son cosas distintas, y
ninguna de las dos envía a las tiendas, que es `eas submit`.

**Regla:** el pipeline termina cuando el artefacto está en el entorno, no cuando
el job está verde.

## El 200 miente

Con una ruta catch-all (`/[slug]`), cualquier URL inexistente devuelve 200 con el
cascarón de la aplicación. Un health check contra la raíz pasa siempre.

**Regla:** comprueba una ruta concreta y su contenido. En Next.js sirve la
cabecera `x-matched-path` con `RSC: 1` para ver qué ruta resolvió de verdad.

## Un secreto que falta no rompe el build

Una variable de entorno mal escrita no falla al desplegar: falla cuando alguien
usa la función, con un 503 que no deja rastro en el arranque. Un typo en el
nombre de una llave costó un módulo entero caído sin señal en los logs.

**Regla:** el health check toca al menos una ruta que use cada integración
crítica, o el pipeline valida que las variables esperadas existen y no están vacías.

## `NEXT_PUBLIC_*` se congela en el build

Esas variables se incrustan al compilar. Cambiarlas en el panel del proveedor no
hace nada hasta que se vuelve a construir, y el despliegue anterior sigue
apuntando al valor viejo.

**Regla:** si cambia una `NEXT_PUBLIC_*`, hay que reconstruir, no reiniciar.

## El caché del gestor de paquetes esconde un lockfile roto

`pnpm install` sin `--frozen-lockfile` resuelve lo que puede y sigue. En CI eso
significa que el pipeline instala dependencias distintas a las del repo.

**Regla:** `--frozen-lockfile` siempre en CI. Que falle ahí es el objetivo.
