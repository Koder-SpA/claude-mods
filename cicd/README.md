# cicd

Pipelines de CI/CD para Claude Code, by [Koder SpA](https://koderspa.com).

```
/plugin install cicd@koderspa
```

Subir código a producción a mano es un ritual: entrar por SSH, traer los
cambios, correr unos comandos y esperar que nada se rompa. Funciona hasta que
alguien olvida un paso. Un pipeline convierte ese ritual en un procedimiento
repetible.

- **CI** responde *¿este código se puede mergear?* — lint, tipos, tests, build y
  vulnerabilidades en cada push y cada PR.
- **CD** responde *¿se puede publicar?* — artefacto, despliegue, health check y
  una forma de volver atrás.

## Uso

```
/cicd           genera el pipeline que falta en este proyecto
/cicd status    audita el que ya existe y reporta hallazgos
```

El plugin escribe dentro del proyecto en el que estás trabajando. No crea
repositorios, no hace commit y no hace push.

## Qué trae

| Archivo | Para qué |
|---|---|
| `assets/ci-node.yml` | Verificación: lint, tipos, tests, build y auditoría |
| `assets/cd-docker.yml` | Imagen, registry, deploy con aprobación y health check |
| `assets/cd-expo.yml` | Build y envío a las tiendas de una app móvil |
| `references/strategies.md` | Rolling, blue-green, canary y cómo se revierte |
| `references/gotchas.md` | Fallas reales donde el pipeline queda verde y el cambio no se publicó |

## Lo que no hace

No elige por ti entre entrega continua y despliegue continuo. Un repo sin tests
no gana nada publicando solo: el plugin empieza por CI y deja el despliegue
automático para cuando haya con qué sostenerlo.

## Licencia

MIT. Ver [LICENSE](./LICENSE).
