# ADR-0030: El índice de la suite lee los `tsconfig` sin el project service

- Estado: Aceptada
- Fecha: 2027-01-01
- Reemplaza parcialmente: [ADR-0005](0005-linter-eslint-plugin.md), en que el índice se construye con el project service de TypeScript
- Diseño relacionado: 03-linter.md §11.4

## Contexto

ADR-0005 dice que el índice de la suite se construye con typescript-eslint y el project service de TypeScript. El índice solo necesita de él las opciones que resuelven los alias de rutas (`paths`, `baseUrl`).

Para dar esas opciones, el project service carga el programa completo del `tsconfig`: lee el código de todo lo que incluye o importa, también de archivos a los que se llega por un symlink o un import que sale de la raíz. El índice no los usaba, pero los leía, y la tarea (#70) pide que un symlink o un glob que sale de la raíz no se lea. Tampoco se aplicaba a esos archivos el límite de 1 MiB. Además, typescript-eslint guarda un solo project service por proceso, con las opciones de quien lo pide primero: si el índice se construía antes que ESLint, se perdía el `allowDefaultProject` del usuario.

## Decisión

- El índice lee los `tsconfig.json` con la API de configuración de TypeScript (`ts.getParsedCommandLineOfConfigFile`), que da las opciones y la lista de archivos que cubre cada uno, sin leer código fuente.
- Los archivos de configuración se pueden leer fuera de la raíz: un `tsconfig.json` de un directorio superior, los que nombran `extends` y `references`, el `package.json` de un `extends` que nombra un paquete y el destino de un `tsconfig.json` que es un symlink. De ellos solo salen opciones y nombres de archivo; un alias solo llega a archivos del índice. Uno de más de 1 MiB, el límite de los archivos de la suite, o que no es un archivo normal, no se lee.
- El código fuente sigue como estaba: nunca se lee un archivo cuya ruta real quede fuera de la raíz, salvo que un `tsconfig` lo nombre como configuración.
- El parser sigue siendo el de typescript-eslint, y las reglas con tipos que corren en ESLint siguen usando el project service.

## Consecuencias

- El índice cumple su regla de la raíz también con `tsconfig`, y no cambia nada en el ESLint del mismo proceso.
- Cada `tsconfig` se procesa una vez, y los archivos se consultan uno a uno en su lista, sin agruparlos por directorio.
- Atium decide qué `tsconfig` cubre un archivo: el más cercano o, si no lo incluye, los que ese referencia. Es lo que hace el project service en los casos comunes, con estas diferencias:
  - **Un archivo que no está en `include` ni en `files` y al que solo se llega por un import no está cubierto.** El project service sí le daba opciones. Con `include: ["tests"]`, un `helpers/login.ts` que importa por un alias deja esa llamada como desconocida y esa referencia sin contar; se arregla añadiendo `helpers` a `include`. Saberlo sin esa ayuda exigiría seguir los imports del programa.
  - No sigue buscando en directorios superiores cuando el más cercano no cubre el archivo.
  - Si dos `references` cubren el mismo archivo, las de la primera van antes que la segunda; el project service mira antes todas las directas.
  - Un `jsconfig.json` y `disableReferencedProjectLoad` no cuentan.
- Para saber qué archivos cubre, TypeScript recorre los directorios de `include`, que pueden estar fuera de la raíz, y lista nombres sin leer el código. Un `include` muy amplio, o un `tsconfig.json` suelto en un directorio superior con muchos archivos, cuesta lo mismo que en `tsc` y no se puede cancelar a medias.
- Un error en un `tsconfig` puede citar en el aviso nombres de opciones y rutas de ese archivo, aunque esté fuera de la raíz.

## Alternativas descartadas

- **Mantener el project service y documentar la excepción:** se seguiría leyendo código de fuera de la raíz, y habría que vaciar su caché para no afectar a ESLint.
- **Usar las opciones del `tsconfig` más cercano sin mirar si cubre el archivo:** es más simple, pero falla con un `tsconfig` que solo tiene `references`, y aplicaría a un archivo alias que TypeScript no le da.
