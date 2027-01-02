# Stack tecnológico

> Parte del documento de diseño de Atium. Índice: [README](README.md)

## 25. Stack tecnológico

| Área | Elección | Motivo |
|---|---|---|
| Lenguaje / runtime | TypeScript, Node.js LTS | Mismo ecosistema que Playwright y Cypress |
| Monorepo | pnpm workspaces + Turborepo | Builds incrementales y caché |
| Build | tsup | ESM + CJS para adapters |
| Versionado y publicación | Changesets | Versiones independientes por paquete |
| Tests | Vitest; `RuleTester` de ESLint (`@typescript-eslint/rule-tester`, que acepta los tipos de las reglas creadas con typescript-eslint) | Rápido, compatible con TS |
| Validación | Zod (con exportación a JSON Schema) | Config y modelo con tipos derivados y esquema publicable |
| Carga de config | jiti ([ADR-0017](../adr/0017-carga-config-jiti.md)) | Soporta `atium.config.ts`; precedencia y validación propias |
| CLI | Commander | Los plugins van en la config; no hace falta oclif |
| Terminal | picocolors, cli-table3; respeta `NO_COLOR` | Ligeros |
| Logs de depuración | Sintaxis de `DEBUG` del paquete debug (`DEBUG=atium:*`), leída por el logger de core sin la dependencia | Estándar en Node; el paquete usa estado global y escribe solo en stderr, sin redacción ni stream inyectado ([ADR-0022](../adr/0022-logger-reloj-en-core.md)) |
| Detección de CI | env-ci + reglas propias | Cubre los proveedores comunes |
| Linter | ESLint 9 + typescript-eslint (project service); reglas con `RuleCreator` de `@typescript-eslint/utils`; los helpers de `@atium/eslint-plugin/syntax` usan `@typescript-eslint/types`, que no carga ESLint, y sus tests parsean con `@typescript-eslint/typescript-estree`; `@atium/suite-index` parsea los archivos con `@typescript-eslint/typescript-estree`, importado de forma diferida, y resuelve los ámbitos de las variables con `@typescript-eslint/scope-manager`; los presets analizan TypeScript con `@typescript-eslint/parser`; `@atium/cli` usa la API de Node de ESLint y vuelve a parsear con `@typescript-eslint/typescript-estree` los archivos que el proyecto analiza con otro parser | Editor, autofix, resolución entre archivos |
| Reglas externas de lint | eslint-plugin-playwright 2.x y eslint-plugin-cypress 6.x (la 7.x exige ESLint 10) | Los presets activan sus reglas relevantes (03-linter.md §11.1; decidido en #60) |
| Parser CSS | parsel-js | Tokeniza selectores CSS para E2E002, E2E007 y la clasificación de §14.1 |
| Similitud | fastest-levenshtein | Renombres y duplicados |
| Archivos | tinyglobby | Búsqueda rápida de tests |
| Globs de rutas | picomatch | Comprueba si un archivo está en `pageObjectDirs` (§11.1); ya llegaba como dependencia de tinyglobby (decidido en #53) |
| Compresión | `node:zlib` para los runs `.ndjson.gz`; fflate, previsto para los datos del reporte HTML | zlib: stream nativo, sin dependencia, que el lector de líneas consume mientras comprueba los límites de bytes descomprimidos (gzip bomb, [ADR-0018](../adr/0018-formato-archivos-run.md)); fflate: funciona en el navegador |
| Concurrencia | p-limit | Límite de uploads y analizadores en paralelo |
| IDs | uuid v7 | Ordenables por tiempo |
| Base de datos local | SQLite (better-sqlite3) + Drizzle | Migraciones; camino a PostgreSQL |
| Storage remoto | @aws-sdk/client-s3 | Un cliente para S3 y compatibles |
| Git | simple-git | Diff, renombres, commits |
| Red | Eventos de Playwright / `cy.intercept`; HAR para exportar | Estándar, abrible en DevTools |
| Selectores | Traces de Playwright, `ariaSnapshot` | Datos ya generados por el framework |
| OpenAPI | @apidevtools/swagger-parser | Parseo y resolución de referencias |
| Coverage | monocart-coverage-reports / v8-to-istanbul | Coverage por test en Playwright |
| Cucumber | @cucumber/gherkin, @cucumber/messages | Formatos oficiales |
| Reporte HTML | React + Vite + vite-plugin-singlefile, Recharts, TanStack Table / Virtual | Un archivo estático que escala a miles de tests |
| GitHub Action | @actions/core, @actions/github | Comentarios en PR, outputs |
| Mutation (opcional) | Stryker | No reinventar |
| Documentación | Astro Starlight o VitePress | Una página por regla |

Las dependencias se fijan en la última versión estable, con una excepción: TypeScript se queda en la serie 6.x. TypeScript 7 es la versión nativa y su paquete npm ya no expone la API JS del compilador, que necesitan tsup (para generar las declaraciones) y typescript-eslint. Se pasa a 7 cuando ambas herramientas la soporten ([ADR-0021](../adr/0021-typescript-6.md)). `@atium/cli` no fija `eslint` ni `typescript`: declara rangos dentro de los peers de `@atium/eslint-plugin`, para compartir la copia del proyecto si es compatible. Las versiones transitivas solo se fuerzan con los `overrides` de seguridad de [06-security.md](../engineering/06-security.md#dependencias).

### Calidad de código

Herramientas que hacen cumplir los estándares de [`docs/engineering/`](../engineering/README.md); su configuración está en [10-tooling.md](../engineering/10-tooling.md).

| Área | Elección | Motivo |
|---|---|---|
| Formato | Prettier + eslint-config-prettier | Sin discusiones de estilo; ESLint no compite con Prettier |
| Reglas de código | typescript-eslint (`strictTypeChecked`) | Reglas con información de tipos |
| Capas y ciclos | dependency-cruiser | Verifica las dependencias permitidas entre paquetes |
| Código sin usar | knip | Archivos, exports y dependencias sin uso |
| Código duplicado | jscpd | Umbral de duplicación en `pnpm verify` |
| Code smells | eslint-plugin-sonarjs | Complejidad cognitiva, funciones y ramas duplicadas |
| Paquetes publicables | publint, @arethetypeswrong/cli | Exports, tipos y ESM/CJS correctos |
| Commits | commitlint + `@commitlint/config-conventional` | Conventional Commits |
| Hooks de Git | lefthook | Rápido, sin dependencias de Node en el hook |
| Property-based testing | fast-check | Normalizadores, fingerprints y fórmulas |
| Validación contra un JSON Schema externo | ajv, solo en los tests de `@atium/reporter-sarif` | Valida el SARIF contra el esquema oficial; `z.fromJSONSchema` no comprueba sus `anyOf` y rechaza rutas relativas (decidido en #67) |
| Cobertura | @vitest/coverage-v8 | Umbrales por paquete |
| Mutation testing | Stryker | Nocturno sobre `core` y analizadores |
| Dependencias | Renovate | Actualizaciones con espera mínima de 14 días |

