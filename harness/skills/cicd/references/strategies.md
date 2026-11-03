# Estrategias de despliegue y rollback

Cómo llega una versión nueva a producción sin que un error afecte a todos a la
vez. Elige por el costo de equivocarse, no por lo moderno que suene.

## Las cuatro formas

| Estrategia | Cómo funciona | Cuándo conviene | Qué cuesta |
|---|---|---|---|
| **Recreate** | Apaga la versión vieja, levanta la nueva | Interno, downtime tolerable | Corte de servicio |
| **Rolling** | Reemplaza instancias de a poco | Servicio con varias réplicas | Dos versiones conviven: el contrato debe aguantarlo |
| **Blue-green** | Dos entornos completos; se cambia el tráfico de golpe | Rollback inmediato | Doble infraestructura |
| **Canary** | 5% del tráfico, luego 25, 50, 100 | Cambio riesgoso con buen monitoreo | Necesita métricas por versión |

## Canary en concreto

Cada escalón espera y mira. Lo que se mira define si sirve:

1. **5%** — 10 minutos. Tasa de error y latencia p95 frente a la versión vieja.
2. **25%** — 30 minutos. Se suma el indicador de negocio que importe (checkout
   completado, reserva creada).
3. **50%** — 1 hora.
4. **100%**.

Si un escalón empeora el error o la latencia respecto de la versión anterior, se
revierte sin discutir. Un canary sin métricas por versión no es un canary: es un
despliegue lento.

## Rollback

El rollback debe ser una operación, no una reconstrucción.

- Despliega **por etiqueta inmutable** (el SHA del commit), nunca `latest`.
  Revertir es volver a desplegar la etiqueta anterior.
- Guarda qué etiqueta está viva. Si hay que leer logs para saberlo, el rollback
  ya tardó de más.
- **Las migraciones de base de datos no se revierten solas.** Separa el despliegue
  del esquema del despliegue del código: primero una migración compatible hacia
  atrás, después el código, y la limpieza del esquema en un release posterior.
  Si el código nuevo y el viejo no pueden convivir con el mismo esquema, ni
  rolling ni canary son posibles.

## Qué mide un despliegue sano

No basta con que el proceso arranque:

- **Health check de la aplicación**, no del servidor: que responda una ruta real
  con su contenido esperado.
- **Tasa de error** de la versión nueva comparada con la anterior, no contra cero.
- **Latencia p95**, que es donde se ve la degradación; el promedio la esconde.
- **Un indicador de negocio**, el que caiga primero si algo se rompe.
