# ADR-0031: `listRuns` salta las ejecuciones ilegibles

- Estado: Propuesta
- Fecha: 2027-01-01
- Diseño relacionado: 15-storage.md §23.2.2 y §23.6

## Contexto

Un backend que valida lo que lee encuentra a veces una ejecución ilegible: la escribió una versión más nueva de Atium, o alguien editó o dañó la base. Hasta ahora `listRuns` devolvía `MODEL_INVALID` con la primera que encontraba, así que una sola ejecución dejaba sin historial a todos los que lo leen. `StorageReader` es público: cambiar lo que devuelve afecta a todos los backends y a quien los usa.

## Decisión

- **Ilegible** es una ejecución guardada que da `MODEL_INVALID` al leerla.
- Si al menos una ejecución de la página es legible, `listRuns` devuelve las legibles y registra un solo aviso por llamada en el `logger`, con cuántas saltó y el motivo de la primera.
- Si hay ejecuciones que coinciden con la consulta y ninguna de la página es legible, devuelve el `MODEL_INVALID` de la primera.
- `limit` cuenta también las ilegibles: se aplica antes de saltarlas, y no se leen ejecuciones más antiguas para completar la página.
- Un fallo del storage sigue dando `STORAGE_UNAVAILABLE` para toda la lista. `getRun` no cambia: devuelve `MODEL_INVALID` si la ejecución pedida es ilegible.

## Consecuencias

- Una ejecución dañada o de una versión más nueva ya no oculta el resto del historial.
- La firma de `listRuns` no cambia.
- Quien llama no sabe por el resultado que falta historial: solo lo dice el log.
- `listRuns` puede devolver menos de `limit` ejecuciones aunque haya más antiguas legibles. Con `limit: 1` y la más reciente ilegible, da `MODEL_INVALID`.

## Alternativas descartadas

- **Devolver una lista vacía si ninguna es legible:** se confunde con que no hay historial.
- **Devolver las ejecuciones y cuántas se saltaron:** quien llama lo sabría, pero cambia la firma pública para todos los backends y consumidores.
- **Leer más atrás hasta completar `limit`:** más lecturas, sin cota si hay muchas ilegibles seguidas.
- **Dejar que una ejecución ilegible haga fallar toda la lista:** es el problema que motiva la decisión.
