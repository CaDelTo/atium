# Lectura por lotes en listRuns y tope de limit

- ID: v1-52-sqlite-list-runs-batch
- Fase: V1
- Paquete: packages/core, packages/storage/sqlite
- Depende de: ninguna
- Origen: auditoría del repositorio del 2026-11-06, hallazgo 7

## Contexto

Diseño: docs/design/15-storage.md, docs/design/01-requirements.md (presupuestos de rendimiento)
ADRs: [0032](../adr/0032-listruns-tope-de-limit.md)
Estándares: docs/engineering/04-testing.md

- `#assemble` (`sqlite-storage.ts:202-206`) hace dos consultas por ejecución (`resultsOf` y `attemptsOf`), así que `listRuns` hace 1 + 2·N consultas.
- `limit` acepta hasta `Number.MAX_SAFE_INTEGER`: con `limit: 5000` y ejecuciones de 5.000 tests son 10.000 consultas y millones de filas validadas en memoria.
- Hoy solo lo llaman los tests; lo usarán los analizadores de historial.

## Hacer

- Poner un tope de 500 a `limit` en `ListRunsQuery`, con el valor en el `defaults.ts` de core y en el diseño. Por encima, `RangeError`.
- Agregar un benchmark de `listRuns` en `bench/`.
- Explicar en el diseño por qué SQLite lee por ejecución.

## Decisiones

De la persona, el 2027-01-02:

- El tope de `limit` es 500 y se rechaza, no se recorta.
- No se leen los resultados e intentos por lotes. La tarea pedía una consulta por tabla (`WHERE run_id IN (…)`), pero un prototipo resultó más lento y usó más memoria; las medidas están en el ADR-0032.

## Criterios de aceptación

- Un `limit` por encima del tope (500) se rechaza con `RangeError`, según el diseño, en todos los backends.
- Los tests del contrato de storage siguen pasando.
- Hay un benchmark de `listRuns`, y el diseño explica por qué SQLite lee por ejecución.
- `pnpm verify` pasa
- `/review` sin hallazgos bloqueantes
- `delivery-auditor` aprueba la entrega

## Criterios retirados

Con la decisión de no leer por lotes:

- `listRuns` hace un número de consultas que no crece con el número de ejecuciones de la página.
- El benchmark muestra la diferencia con la versión actual.

## Fuera de alcance

- Una vista ligera de ejecuciones (resúmenes) para los analizadores.
- Retención o borrado de ejecuciones antiguas.
