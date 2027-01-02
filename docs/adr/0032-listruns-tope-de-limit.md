# ADR-0032: `listRuns` admite un `limit` de 1 a 500

- Estado: Aceptada
- Fecha: 2027-01-02
- Diseño relacionado: 15-storage.md §23.2.2 y §23.6

## Contexto

`listRuns` devuelve ejecuciones completas, y `limit` admitía hasta `Number.MAX_SAFE_INTEGER`: una sola llamada podía llenar la memoria del proceso. `StorageReader` es público, así que acotar `limit` afecta a todos los backends y a quien los usa.

La auditoría propuso además que SQLite leyera una página con una consulta por tabla, en lugar de dos por ejecución.

## Decisión

- `listRuns` admite un `limit` de 1 a 500 (`LIST_RUNS_MAX_LIMIT`, en el `defaults.ts` de core).
- Por encima lanza `RangeError`, como los demás `limit` inválidos. Lo comprueba `parseListRunsQuery`, que usan todos los backends.
- SQLite sigue leyendo por ejecución: 1 + 2·N consultas para N ejecuciones.

## Medidas

Ejecuciones sintéticas con errores cortos, en una máquina de 8 GB compartida con otros trabajos. Con errores y red reales, la memoria puede ser mayor.

**Por ejecución frente a por lotes.** Mediana de `listRuns` y pico de memoria del proceso. El prototipo por lotes usa `run_id IN (SELECT value FROM json_each(?))` e interpreta el JSON de cada ejecución por separado, como exige [ADR-0031](0031-listruns-ejecuciones-ilegibles.md):

| Ejecuciones × tests | Por ejecución | Por lotes |
|---|---|---|
| 30 × 200 | 50 ms / 147 MB | 64 ms / 147 MB |
| 1.000 × 5 | 94 ms / 147 MB | 105 ms / 148 MB |
| 100 × 1.000 | 830 ms / 270 MB | 1.140 ms / 406 MB |
| 30 × 5.000 | 1.320 ms / 467 MB | 1.800 ms / 529 MB |

SQLite corre en el mismo proceso, así que una consulta más cuesta muy poco. Con las mismas consultas ordenadas y sin Drizzle ni Zod, 100 × 1.000 tarda 230 ms por ejecución y 314 ms por lotes.

**Tamaño de la página.** Ejecuciones de 5.000 tests leídas por ejecución, una sola llamada por proceso y con la máquina más cargada que en la tabla anterior:

| Ejecuciones | Tiempo | Memoria retenida | Pico del proceso |
|---|---|---|---|
| 30 | 1,8 s | 93 MB | 296 MB |
| 100 | 6,5 s | 282 MB | 538 MB |
| 250 | 17,7 s | 687 MB | 1.156 MB |
| 500 | 35,1 s | 1.362 MB | 1.679 MB |

**Extrapolado, sin medir:** 1.000 ejecuciones de 5.000 tests retendrían unos 2,7 GB, más que el heap por defecto de Node en esa máquina (2,2 GB).

## Consecuencias

- Una página de 500 ejecuciones de 5.000 tests cabe en el heap por defecto de Node de una máquina de 8 GB.
- Quien pedía más de 500 recibe un `RangeError`. Hoy `listRuns` solo lo llaman los tests.
- Lo anterior a las 500 ejecuciones más recientes que coinciden no se puede leer con `listRuns`, que no tiene cursor ni fecha final. Con 30 ejecuciones al día (15-storage.md §23.4) caben los 14 días de datos raw (420), pero no los 30 de la ventana de análisis (900), que usa stats y rollups. Si la suite se divide en shards, cada uno guarda su propia ejecución ([02-data-model.md §9.4](../design/02-data-model.md)): con 2 shards, esos 14 días son 840 y tampoco caben.
- El tope acota la memoria, no el tiempo: una página llena de ejecuciones de 5.000 tests supera por sí sola los 15 s de `analyze` (01-requirements.md).

## Alternativas descartadas

- **Recortar en silencio a 500:** quien llama no sabría que falta historial.
- **Un tope de 1.000:** cubre 30 días, pero con 5.000 tests puede agotar el heap de Node.
- **Un tope solo en SQLite:** cada backend aceptaría consultas distintas.
- **Leer por lotes:** más lento y con más memoria, según las medidas.
