# Progreso

Bitácora entre sesiones de trabajo. La escribe `/handoff` al cerrar cada sesión y se lee al empezar la siguiente.

- Las entradas más recientes van primero.
- Se conservan las 10 últimas; las anteriores pasan a `docs/progress-archive.md`.
- El estado de cada tarea vive en su issue de GitHub (índice en `docs/tasks/README.md`); aquí va el contexto que no cabe ahí.

## Entradas

### 2026-12-11 — Orquestador: #62 (PR #152), #69 (PR #153) y estado de #149, #150 y #151

- **Hecho:**
  - **PRs mergeados desde la entrada anterior** (las entradas de #64, #57 y #69 PR 1 decían "en borrador"; ya no aplica):
    - #149 (#69 PR 1, `feat/69-suite-index-file`), mergeado el 2026-11-14.
    - #151 (#57, E2E005), mergeado el 2026-11-14. #57 está cerrada.
    - #150 (#64, modelo del reporte), mergeado el 2026-11-14. #64 está cerrada.
  - **#152 (#62, fingerprint de lint):** `gh pr ready 152` con los 7 checks en verde, incluido `audit`. Sigue abierto, a la espera de revisión. Su entrada de handoff está en su rama (`feat/62-lint-fingerprint`), no en `main`.
  - **#69 PR 2:** retomado desde el worktree `.claude/worktrees/agent-a21444ec566e2f6df`, que tenía sin commit el diseño, el esquema, los stubs y los tests de especificación (rojo: 23 de 48). Lo terminó un `task-runner`, que entregó el PR #153 (detalle en la entrada de #69 PR 2, justo debajo).
  - **Comentarios en issues:**
    - #69: excepción de tamaño del PR 2 (issuecomment-7610588147).
    - #75 (v1-35, E2E011): `expect.extend({...})` hoy se indexa como fixture. Antes de implementar E2E011 hay que excluirlo en `suite-index` y corregir la frase de §11.4.
- **En curso:** PR #153 listo para revisión. Tras el último push (el handoff del runner), los `verify` estaban pendientes y `audit` fallaba (ver Problemas).
- **Decisiones** (todas de la persona):
  - Cambios en `extract-file-index.test.ts` de #69 aprobados: solo añaden a lo esperado los campos nuevos del esquema. Está escrito en la descripción del PR #153 y en el anexo del plan de #69 (A2(a)).
  - Excepción de tamaño del PR 2 de #69: escrita en #69.
  - `expect.extend` se queda como dice §11.4 en #153: escrito en #75.
- **Problemas:**
  - **`audit` falla en #153** por `cross-spawn` <7.1.1, que llega vía `eslint` (GHSA-m6qr-m48x-3xhh y GHSA-w3gc-668g-rf8f).
    - El runner lo tomó como preexistente porque el lockfile de `origin/main` da los mismos avisos, y marcó el PR como listo.
    - Pero el criterio literal de `.claude/commands/deliver.md` es "falla también en el último PR mergeado", y #151 pasó `audit` porque corrió antes de que salieran los avisos. Así que la regla no cubre este caso: o se ajusta `deliver.md`, o #153 vuelve a borrador hasta que haya un `overrides` de seguridad (06-security.md) en un cambio aparte.
    - Es probable que #152 también falle `audit` si se vuelve a ejecutar su CI.
  - **`docs/progress.md` en conflicto:** #152 y #153 añaden cada uno su entrada al inicio, así que el que se mergee segundo tendrá un conflicto trivial ahí.
  - **corepack/pnpm:** el shim de pnpm de nvm (corepack 0.29.4) fallaba con "Cannot find matching keyid". La persona actualizó corepack y pnpm 12.6.0 funciona. No se desactivó la verificación de firmas.
  - **Sin explicación:** #69 se cerró 3 s después del merge de #149, aunque ese PR no llevaba `Closes`. La persona lo reabrió.
- **Siguiente paso:**
  1. La persona decide qué hacer con `audit`: un `overrides` de `cross-spawn` en un PR aparte, y si ajusta `deliver.md`.
  2. Después revisa y mergea #152 y #153.
  3. Luego, `/task` sin argumentos para la siguiente tarea de V1 (v1-30 usa el índice de #69).

### 2026-12-11 — #69 v1-29-suite-index-file (PR 2 de 2)

- **Hecho:**
  - **Contexto:** la ejecutó un `task-runner` de `/task` en el worktree `agent-a21444ec566e2f6df`, sin tareas en paralelo.
  - **Rama y PR:**
    - Rama `feat/69-suite-index-declarations`, desde `origin/main` (`b9e2e7d`).
    - PR #153 en borrador, con `Closes #69` y sin mergear.
    - Plan: comentarios "## Plan aprobado" y "## Plan aprobado (PR 2, addendum)" de #69.
    - Excepción de tamaño del PR 2 aprobada por la persona en #69 (issuecomment-7610588147): unas 780 líneas sin tests ni lockfile.
  - **Commits:**
    - `0da2b9d` `docs`: §11.4 de 03-linter.md con describes, helpers, fixtures, imports, exports y estado de módulo y de archivos.
    - `815e3f9` `test`: revisión de AC-1, AC-2 y AC-3 del PR 1 (A2(a)); solo añade los valores esperados de los campos nuevos.
    - `e1a4253` `test(suite-index): specify declarations and module state`: esquema, `defaults.ts`, stubs y tests AC en rojo (23 de 48).
    - `636e994` `feat`: `declarations.ts`, `module-state.ts` (scope-manager), `position.ts`; `@typescript-eslint/scope-manager` como dependencia directa y fila de 17-tech-stack.md.
    - `27b29b1` `test`: casos borde de test-writer.
    - `b7a92c8` `refactor(eslint-plugin)`: `literalText` compartido en `syntax/ast.ts`; `syntax` exporta `calleeName`, `isFunctionNode`, `isStringLiteral` y `literalText`.
    - `9959c85` `refactor(suite-index)`: reutiliza esos helpers; sin tests no ejecuta `analyze`.
    - `ad4662a` `docs`: §11.4 aclara que un `const` no cuenta; notas en v1-34 y v1-35 de que ampliarán `suite-index`.
  - **Verificación:** `pnpm verify` exit 0 sobre `ad4662a`. `/review` sin bloqueantes; `delivery-auditor` APROBADO en la segunda ronda (la primera rechazó por las notas de v1-34/v1-35 y por el tamaño).
- **En curso:** PR #153 listo para revisión: los 6 jobs `verify` pasan. El job `audit` falla por `cross-spawn` <7.1.1 (vía `eslint`; GHSA-m6qr-m48x-3xhh y GHSA-w3gc-668g-rf8f). Es preexistente: el lockfile de `origin/main` da los mismos 5 avisos con `pnpm audit --audit-level high`. Hace falta un `overrides` de seguridad (06-security.md) en un cambio aparte.
- **Decisiones:**
  - De la persona: excepción de tamaño del PR 2 (en #69); `expect.extend({ … })` cuenta como fixture, como dice §11.4, con una nota en #75 (v1-35).
  - En la tarea, escritas en §11.4: la redacción de que asignar una propiedad es una lectura y un `const` no cuenta.
  - Sin escribir en el diseño (detalles de implementación, en tests): las rutas de archivo se guardan como están escritas; una ruta `""` y una clave `""` se ignoran; el rango de un helper es el de la `FunctionDeclaration` o del declarador, sin `export`; `export default` anónimo da `local: null`; `export import A = B.C` cuenta como export `A`.
- **Problemas:**
  - `perf-benchmarker`: sin presupuesto para `extractFileIndex`; en un spec sintético de 2000 tests pasa de 88 a 112 ms (+27 %), unos 15 ms de `analyze`. Lo revisará v1-31 o v1-38 si el lint de 1000 archivos se acerca al presupuesto.
  - Durante la sesión, el shim `pnpm` de nvm (corepack 0.29.4) fallaba con "Cannot find matching keyid"; la persona actualizó corepack y ya funciona.
  - `extract-file-index.declarations.test.ts` (test de especificación) tiene 470 líneas: aviso `max-lines`, no error.
- **Siguiente paso:** que la persona revise y mergee #153 y decida el `overrides` de `cross-spawn`; después, la siguiente tarea de V1 (v1-30 usa este índice).

### 2026-11-13 — #62 v1-22-lint-fingerprint

- **Hecho:**
  - Rama `feat/62-lint-fingerprint`, creada desde `origin/main` (`7a29001`) y actualizada con merge de `origin/main` tras #149, #151 y #150. PR #152 con `Closes #62`. Plan aprobado por la persona y comentado en #62 (etiqueta `plan:approved`). La persona aprobó en #62 que el PR pase de 400 líneas (issuecomment-6869870789): son unas 612, de ellas 513 de tests.
  - `8cb4df3` `test(core): specify lint fingerprint`: stubs, tests `AC-n` en `packages/core/src/findings/lint-fingerprint.test.ts` y §11.5 de `docs/design/03-linter.md`. Rojo verificado: los 25 tests fallaban por el stub.
  - `c9eb214` `feat(core)`: `lintFingerprint`, `lintFingerprints` (ocurrencias por posición) y `normalizeNodeCode` en `packages/core/src/findings/lint-fingerprint.ts`, exportadas (salvo `normalizeNodeCode`) desde `@atium/core` y `@atium/core/pure`.
  - `16c1a52`: tests de casos límite de `test-writer` en `lint-fingerprint.edge.test.ts`.
  - `7a5b2be` `fix(core)`: `lintFingerprints` delega en `lintFingerprint`; §11.5 compactado y con las referencias corregidas a §11.3.1.
  - Puertas:
    - `plan-reviewer` (opus): REQUIERE PERSONA por las dos decisiones abiertas; la persona decidió.
    - `/verify`: PASS sobre `7a5b2be`.
    - `/review`: sin bloqueantes. `design-auditor` conforme. `delivery-auditor` RECHAZADO en la ronda 1 solo por el tamaño; APROBADO en la ronda 2 con la excepción.
- **En curso:** nada. PR #152 pendiente de CI y de revisión humana.
- **Decisiones:** escritas en `docs/design/03-linter.md` §11.5 ("Decidido en #62") y en el comentario "## Plan aprobado" de #62:
  - D1: `normalizeNodeCode` quita todo el espacio en blanco y cambia `'` por `"`; deja comentarios, backticks y Unicode.
  - D2: fuera de un test, el `titlePath` son los títulos de los describes que contienen el nodo; `[]` a nivel de módulo.
- **Problemas:** el `FileIndex` de #69 (§11.4) da `titlePath: null` para un locator fuera de un test. Con D2, los títulos de los describes los tiene que calcular v1-37 o añadirlos la segunda entrega de #69. No está escrito en esas tareas.
- **Siguiente paso:** revisar y mergear #152; al hacer v1-37 o la entrega 2 de #69, resolver de dónde salen los describes de D2.

### 2026-11-13 — #64 v1-24-report-model

- **Hecho:**
  - **Contexto:** la ejecutó un `task-runner` de `/task` en su worktree, en paralelo con #69 y #57.
  - **Rama y PR:**
    - Rama `feat/64-report-model`, creada desde `origin/main`.
    - PR #150 en borrador, con `Closes #64` y sin mergear.
    - Plan aprobado por la persona, comentado en #64 bajo "## Plan aprobado", con la etiqueta `plan:approved`.
    - Excepción de tamaño aprobada por la persona en #64 (unas 1580 líneas, la mayoría tests).
  - **Commits:**
    - `760854c` `docs(core)`: ADR-0027, la subsección "Modelo del reporte" de §21.5 (13-score-baseline-reports.md) y `Reporter` en §22.4.
    - `ed5333f` `test(core): specify the report model`: el esquema `model/report.ts`, stubs y 85 tests en rojo.
    - `289cf5f` `feat(core)`:
      - `createReport` (`report/create-report.ts`) y la interfaz `Reporter` (`report/reporter.ts`);
      - `reportJsonSchema` y `schemas/report.v1.json`;
      - los builders `aFinding` y `aReport`;
      - `SKIP_REASON_KINDS` en `pipeline/analyzer.ts`;
      - `compareStrings` exportada dentro de core.
    - `2ec79d5` y `3af52a9` `test(core)`: casos borde de test-writer (`create-report.edge.test.ts`).
    - `8622fd1` `fix(core)`: sugerencias de code-reviewer.
  - **Puertas:**
    - `plan-reviewer` (opus): REQUIERE PERSONA (D1-D6 y el ADR), resuelto por la persona.
    - Rojo verificado.
    - `/verify`: PASS en la ejecución completa final.
    - `/review`: 0 bloqueantes. `delivery-auditor` dio RECHAZADO solo por tamaño y APROBADO tras la excepción. `code-reviewer` aprobó las dos pasadas.
- **En curso:** PR #150 en borrador. Falta `gh pr ready 150` cuando la CI esté en verde.
- **Decisiones:** las tomó la persona y están en ADR-0027 y en §21.5:
  - Findings planos con `baselineState: "new" | "unchanged"`.
  - Sin fecha.
  - `render` asíncrono.
  - Omitidos sin el texto del error.
  - `RuleDescriptor.name` legible y obligatorio, y `shortDescription` con el título de §11.2.
  - Las tomó el agente y están en §21.5: los omitidos se ordenan por `reason` como texto; `missing` no puede estar vacío; un `id` de regla repetido lanza `Error`, porque es un bug del llamador.
- **Problemas:**
  - Con la máquina cargada (load average de 12 por los runners en paralelo), los tests de tiempo de `@atium/eslint-plugin` (presupuesto de 2000 ms en `selectors*.test.ts`) fallaron en un `pnpm verify` completo. En aislado y en la ejecución final pasan.
  - Sugerencias menores sin aplicar: la redacción de la `description` de `report.v1.json` ("…which this schema does not check"); `{ total, new }` repetido en `byRule`; solapes de los edge tests con la especificación.
- **Siguiente paso:** con la CI de #150 en verde, `gh pr ready 150`. Después, una persona revisa y mergea. Desbloquea v1-25, v1-26 y v1-27 (#65, #66, #67).

### 2026-11-13 — #57 v1-17-rule-e2e005-test-size

- **Hecho:**
  - Ejecutada por un `task-runner` de `/task`, en paralelo con #69 y #64, en el worktree `.claude/worktrees/agent-af3cda936c054a45c`. Rama `feat/57-rule-e2e005-test-size`, creada desde `origin/main` (`7a29001`). PR #151 en borrador con `Closes #57`, sin mergear. Plan aprobado por la persona y comentado en #57 (etiqueta `plan:approved`).
  - `aca78c2` `test(eslint-plugin): specify max-test-size`:
    - stub de `max-test-size.ts` y `TEST_SIZE_DEFAULTS` (25/150) en `defaults.ts`;
    - tests `AC-1` en `max-test-size.test.ts` y `AC-2` en `max-test-size.limits.test.ts`, con builders en `packages/eslint-plugin/test/test-size.ts`;
    - decisiones D1–D4 en 03-linter.md §11.3 y §11.3.1;
    - rojo verificado: 54 de 56 fallaban por el stub.
  - `6e53ecd` `feat(eslint-plugin): add max-test-size (E2E005)`:
    - cuenta con `actionOf` y atribuye cada acción al test más interno con `testContextOf`;
    - en `CallExpression:exit` de cada test compara acciones y líneas del callback con `>`;
    - un hallazgo `tooLarge` con `loc` en la cabecera del callback;
    - regla registrada en `rules/index.ts`, página `docs/rules/e2e005.md` y README actualizado.
  - `259bcdf`: tests de borde de `test-writer` (`max-test-size.edge.test.ts`). No encontró bugs.
  - `b5a4ffd`: aclaraciones de la página (`/review`).
  - `595038f`: las cuatro ambigüedades de `design-auditor`, documentadas en §11.3.1.
  - **Puertas:**
    - `plan-reviewer` (opus): REQUIERE PERSONA por D1–D4.
    - `/verify`: PASS sobre `595038f`.
    - `code-reviewer`: APROBADO en la segunda pasada.
    - `design-auditor`: CONFORME.
    - `delivery-auditor`: RECHAZADO en la ronda 1 solo por el tamaño; APROBADO en la ronda 2, tras la excepción.
    - Push con `open-pr.mjs`.
- **En curso:** PR #151 en borrador. Al crearlo, la CI aún no había registrado checks. Falta `gh pr ready 151` cuando los `verify (…)` estén en verde.
- **Decisiones** (de la persona, en 03-linter.md §11.3 y §11.3.1 como "Decidido en #57"):
  - Las líneas son las físicas del callback, con blancos y comentarios. Las del título anteriores a la cabecera no cuentan.
  - Opciones: `maxActions` (entero ≥ 0, por defecto 25) y `maxLines` (entero ≥ 1, por defecto 150).
  - Un solo hallazgo por test, en la cabecera del callback, para que el `titlePath` del fingerprint incluya el test.
  - En un test anidado, el más interno se queda sus acciones.
  - Las funciones locales del callback cuentan.
  - Un hook o describe dentro de un test suma al test exterior.
  - Toda llamada `cy` salvo `.should`/`.and` es una acción.
  - Excepción de tamaño del PR (823 líneas, unas 650 de tests) publicada por la persona en #57. Las cuatro últimas decisiones solo constan en el diseño y en el PR, no en un comentario del issue.
- **Problemas:**
  - Hallazgos menores de `duplication-auditor` sin corregir:
    - el helper de offset a posición de `test/test-size.ts` duplica 4 líneas de `prefer-web-first-assertion.test.ts`;
    - `pw` frente a `playwrightTest` e `indexOf` sin comprobar -1 en `test/test-size.ts`.
    No se tocaron porque son tests de especificación o el test de otra regla.
  - Sin test propio de E2E005: hook dentro de un test, función local en el callback, y `cy.wrap`/`cy.log`/`cy.its`.
  - Siguen los avisos preexistentes: `max-lines` en `packages/core/src/storage/run-file.test.ts` y 2 clones de `vitest.config.ts`.
- **Siguiente paso:** con la CI de #151 en verde, `gh pr ready 151`. Después, una persona revisa y mergea.

### 2026-11-13 — #69 v1-29-suite-index-file (PR 1 de 2)

- **Hecho:**
  - Rama `feat/69-suite-index-file`, creada desde `origin/main` (`7a29001`). PR #149 con `Part of #69 (1 of 2)`, listo para revisión, sin mergear. Plan aprobado por la persona, comentado en #69 (etiqueta `plan:approved`). La persona aprobó en #69 que el PR pase de 400 líneas (issuecomment-6869497757): son unas 1.100, de ellas unas 520 de tests.
  - `8d035c6` `test(suite-index): specify file index extraction`:
    - paquete nuevo `@atium/suite-index` (private), con `FileIndexSchema`, `FILE_INDEX_SCHEMA_VERSION = 1`, el stub de `extractFileIndex(program, source, options)` y `test/source.ts` (`parseSource`, `playwrightSpec`);
    - tests `AC-n` en `src/extract-file-index.test.ts`;
    - regla `suite-index-only-core-and-syntax` en `.dependency-cruiser.cjs`;
    - subsección "Índice por archivo (`FileIndex`)" en `docs/design/03-linter.md` §11.4.
    - Rojo verificado: los 9 tests fallaban por el stub.
  - `19161d8` `feat(suite-index): extract tests and locators of a file`: `src/extract-file-index.ts` y `src/calls.ts`, que recorre el AST sin cargar el parser.
  - `875bc23`: 21 tests de casos límite de `test-writer`, en `extract-file-index.edge.test.ts`.
  - `04bf308` `fix(suite-index)`: un array literal de más de 100.000 elementos daba `RangeError`, porque se hacía `push(...spread)`. Corregido, con test de regresión.
  - `26afd55` `refactor(suite-index)`: `nearestQuery` reutiliza `baseQuery`, que ahora exporta `@atium/eslint-plugin/syntax`.
  - `2b215cf` `docs(docs)`: en 08-git-workflow.md, una tarea dividida en varios PRs usa `Part of #N (k of m)` y solo el último lleva `Closes #N`.
  - `@atium/eslint-plugin/syntax` exporta además `calleePath`, `baseQuery` e `isGetByMethod`.
  - Puertas:
    - `plan-reviewer` (opus): REQUIERE PERSONA; la persona decidió.
    - `/verify`: PASS sobre `2b215cf`.
    - `/review`: sin bloqueantes. `delivery-auditor` y la segunda pasada de `code-reviewer`, APROBADO.
- **En curso:**
  - PR #149 listo para revisión, con los 7 checks de CI en verde. En la primera ejecución el test de regresión del array largo pasó de los 5 s de timeout por el parseo de 200.000 elementos; `3554665` construye la lista repitiendo un elemento ya parseado.
  - El PR 2 de #69 no está empezado. Va en la rama `feat/69-suite-index-declarations`, creada desde `origin/main` después del merge de #149, con `Closes #69`. Contenido:
    - helpers (funciones de módulo y miembros de clases o Page Objects);
    - fixtures (`X.extend({…})`);
    - imports con alias y exports;
    - `moduleReads`/`moduleWrites` por test, con `@typescript-eslint/scope-manager` como dependencia directa (confirmada por la persona), añadida a la fila Linter de 17-tech-stack.md;
    - `fileReads`/`fileWrites` con la lista mínima de `defaults.ts` (`writeFile*`, `appendFile*`, `readFile*`);
    - notas en `docs/tasks/v1-34-crossfile-e2e008.md` y `v1-35-crossfile-e2e011.md` de que esas tareas modificarán `suite-index`;
    - los tests AC-1 de helpers exportados e imports con alias.
- **Decisiones:**
  - De la persona, en el comentario "Plan aprobado" de #69:
    - dos PRs;
    - la lista mínima de archivos para E2E008;
    - solo `let`/`var` de módulo;
    - fuera del índice v1: `serial`, fixtures por test, hooks y `require`/`import()`;
    - `scope-manager` como dependencia directa.
  - De la persona, en `08-git-workflow.md`: el formato `Part of #N (k of m)`.
  - Tomada en la implementación, en 03-linter.md §11.4: el argumento de un `getBy*` se guarda tal como está escrito, sin normalizarlo como CSS.
  - `extractFileIndex` recibe un AST que ya tiene `parent` (TSDoc y §11.4). `typescript-estree` solo está en devDependencies.
- **Problemas:**
  - Avisos que ya existían, fuera de alcance: `max-lines` en `packages/core/src/storage/run-file.test.ts` (405 líneas). jscpd marca el `vitest.config.ts` de suite-index como cuarta copia de la misma configuración de cobertura.
  - `options`/`indexOf` se repiten en los dos archivos de test de suite-index, porque el archivo AC no se toca después de la especificación.
  - `calls[]` solo cubre llamadas dentro de los tests; no las de hooks, fixtures, el nivel de módulo ni `new X()`. Lo amplía v1-30 si lo necesita.
- **Siguiente paso:** que una persona revise y mergee #149. Después, empezar el PR 2 de #69 con el plan ya aprobado: en la rama nueva, primero los tests `AC-1` de la segunda parte con `spec-tester`.

### 2026-11-13 — #56 v1-16-rule-e2e009-web-first

- **Hecho:**
  - **Antes, en la misma sesión:** PR #145 (#55, E2E004) mergeado.
  - **Rama y PR de #56:**
    - Rama `feat/56-rule-e2e009-web-first`, creada desde `origin/main`.
    - PR #146 en borrador, con `Closes #56` y sin mergear.
    - Plan aprobado por la persona, comentado en el issue bajo "## Plan aprobado", con la etiqueta `plan:approved`.
  - **Commits:**
    - `49d9fcd` `test(eslint-plugin): specify prefer-web-first-assertion`: spec en `src/rules/prefer-web-first-assertion.test.ts`, stub, listas y tabla en `defaults.ts`, decisiones en 03-linter.md §11.3/§11.3.1 y el ejemplo de `toHaveText` de la tarea; 49 en rojo.
    - `edcf9c0` `feat`: la regla, `propertyName` exportado en `syntax/ast.ts`, registro, `docs/rules/e2e009.md` y README.
    - `ec0c0da` `fix`: edge tests y propiedades fast-check de test-writer (`.edge.test.ts`, `.properties.test.ts`) y 2 bugs que encontró: receptor `(a, b)` sin paréntesis y `await` doble a través de `?.`.
    - `16197d3` `fix`: hallazgos de /review (`count()` con literal no numérico ya no da autofix; paréntesis ante `**`; `satisfies`; TSDoc; docs), con `.review.test.ts`.
  - **Puertas:**
    - `plan-reviewer`: REQUIERE PERSONA, después CAMBIOS, incorporados.
    - Rojo verificado.
    - `/verify`: PASS, con 884 tests en eslint-plugin.
    - `/review`: 0 bloqueantes; 1 importante y 3 menores corregidos; el resto justificado; segunda pasada de `code-reviewer` APROBADO.
    - `delivery-auditor`: APROBADO a la primera. Son 1411 líneas, con la excepción de tamaño publicada por la persona en #56.
    - Push con `push-branch.mjs`, resumen de entrega comentado en #56 y PR vinculado a la sesión.
- **En curso:** PR #146 en borrador. Al crearlo, la CI todavía no había reportado ningún check. Falta `gh pr ready 146` cuando estén en verde.
- **Decisiones** (de la persona, en 03-linter.md §11.3 y §11.3.1 como "Decidido en #56"):
  - `textContent()` solo da sugerencia (`toHaveText` normaliza espacios y `textContent()` puede ser `null`).
  - Autofix solo en `isVisible()`/`count()` sobre un locator de Playwright reconocido (`locator()`, `getBy*`, o `.nth/.first/.last` sobre uno; no `$()`); otro receptor da sugerencia.
  - La consulta sin `await` no se detecta.
  - Tomadas por el agente con delegación de la persona: `.filter({})` sin refinamiento sigue como sugerencia (lo seguro); `expect<T>()` pierde su argumento de tipo a propósito. Están justificadas en el PR, no en el diseño.
- **Problemas:**
  - **Tarea propuesta sin iniciar:** "Shared Linter test helper in eslint-plugin" (el montaje de `Linter` copiado en 4-5 archivos de test); debe empezar desde `main` cuando #56 esté mergeado.
  - Siguen: `08-git-workflow.md:110` no prevé excepciones de tamaño; la sesión "Align §14.1 selector levels with E2E002 depth" sin iniciar; la ruta del worktree eliminado `cranky-kowalevski-258155` en el test de `example-playwright-demo`; `max-lines` en `packages/core/src/storage/run-file.test.ts`.
  - El primer intento de `test-writer` se cortó por el límite de uso y se reanudó; no afectó al resultado.
- **Siguiente paso:** con la CI de #146 en verde, ejecutar `gh pr ready 146`; después, una persona revisa y mergea. La siguiente tarea de V1 por antigüedad es #57 (v1-17, E2E005 test demasiado grande).

### 2026-11-13 — #55 v1-15-rule-e2e004-nth

- **Hecho:**
  - **Antes, en la misma sesión:** PR #144 (#54, E2E003) mergeado.
  - **Rama y PR de #55:**
    - Rama `feat/55-rule-e2e004-positional-locator`, creada desde `origin/main`.
    - PR #145 en borrador, con `Closes #55` y sin mergear.
    - Plan aprobado por la persona, comentado en el issue bajo "## Plan aprobado", con la etiqueta `plan:approved`.
  - **Commits:**
    - `ca0b77d` `test(eslint-plugin): specify no-positional-locator`: tests AC en `src/rules/no-positional-locator.test.ts`, tests de `.eq` en `src/syntax/locators.cypress-eq.test.ts`, stub de la regla y constantes en `defaults.ts`; 19 en rojo.
    - `7367217` `feat(eslint-plugin): add no-positional-locator (E2E004)`: la regla; `.eq()` como refinamiento con índice solo en cadenas `cy` (`syntax/locators.ts`); `INDEXED_REFINEMENT` pasa a `INDEXED_REFINEMENTS`; `TEST_ID_LOCATOR` y `POSITIONAL_LOCATOR_DEFAULTS`; registro, `docs/rules/e2e004.md`, 03-linter.md §11.3/§11.3.1 y README.
    - `6706b30` `test`: 48 casos borde de test-writer (`no-positional-locator.edge.test.ts`).
    - `a992751` `fix`: `unwrap` del índice y de las opciones de `getByRole` (hallazgo importante de /review), con `no-positional-locator.wrappers.test.ts`; cita del diseño en `defaults.ts` y "integer literal" en la página.
    - `0a574c6` `test(eslint-plugin): revise AC-1`: `data.method` "first()"/"last()" en 6 casos de AC-1, aprobado por la persona y confirmado por `spec-tester`.
    - `df568b6` `fix`: el mensaje `firstOrLast` muestra `.first()`/`.last()`; edge tests alineados.
  - **Puertas:**
    - `plan-reviewer`: REQUIERE PERSONA (D1-D3), después CAMBIOS, incorporados.
    - Rojo verificado.
    - `/verify`: PASS, con 740 tests en eslint-plugin.
    - `/review`: 0 bloqueantes; 1 importante y 3 menores, todos corregidos; segunda pasada de `code-reviewer` APROBADO.
    - `delivery-auditor`: RECHAZADO en la primera ronda porque el cambio de AC-1 iba dentro de un commit `fix` (12-ai-workflow.md paso 6 exige `spec-tester` y un commit `test(...): revise AC-n`); se separó el commit en local antes del push. APROBADO en la segunda. Son 648 líneas, con la excepción de tamaño publicada por la persona en #55.
    - Push con `push-branch.mjs` y resumen de entrega comentado en #55.
- **En curso:** PR #145 en borrador. Al crearlo, los 7 checks estaban pendientes. Falta `gh pr ready 145` cuando estén en verde.
- **Decisiones** (de la persona, en 03-linter.md §11.3 y §11.3.1 como "Decidido en #55"):
  - D1: opción `minIndex` (entero ≥ 0, por defecto 1). Un índice negativo literal se trata como `.last()`; un índice no literal o no entero no se reporta.
  - D2: base única = `getByRole` con `name` o `getByTestId`; cualquier otra base reconocida es no única; sin base, `.first()`/`.last()` no se reportan.
  - D3: `.eq(n)` de Cypress cuenta como `.nth(n)`, solo en cadenas `cy`.
  - Sin escribir en el diseño, fijado solo por los tests: `2.0` y `0x2` cuentan como enteros, `-0` como 0; un `name` dentro de un spread no cuenta; el hallazgo va sobre el nombre del refinamiento.
- **Problemas:**
  - `08-git-workflow.md:110` dice "si es más grande, se divide" y no prevé excepciones de tamaño; `delivery-auditor` lo señaló de nuevo. Conviene que la persona decida si se escribe el mecanismo (comentario propio en el issue). Sin issue.
  - `delivery-auditor` no puede demostrar quién escribe un comentario en GitHub, porque el agente usa la misma cuenta que la persona (08-git-workflow.md:33).
  - El intermedio `0a574c6` deja 6 tests de AC-1 en rojo hasta `df568b6`; 12-ai-workflow.md no dice en qué orden van un `revise AC-n` y su `fix`.
  - Siguen: la ruta del worktree eliminado `cranky-kowalevski-258155` en el test de `example-playwright-demo`, la sesión propuesta "Align §14.1 selector levels with E2E002 depth" sin iniciar, y `max-lines` en `packages/core/src/storage/run-file.test.ts`.
- **Siguiente paso:** con la CI de #145 en verde, ejecutar `gh pr ready 145`; después, una persona revisa y mergea. La siguiente tarea de V1 por antigüedad es el issue abierto más antiguo del milestone V1 cuyas dependencias estén cerradas (previsiblemente #56, v1-16).

### 2026-11-13 — #54 v1-14-rule-e2e003-positional-xpath

- **Hecho:**
  - **Antes, en la misma sesión:** PR #143 (#53, E2E002) mergeado.
  - **Rama y PR de #54:**
    - Rama `feat/54-rule-e2e003-positional-xpath`, creada desde `origin/main`.
    - PR #144 en borrador, con `Closes #54` y sin mergear.
    - Plan aprobado por la persona, comentado en el issue bajo "## Plan aprobado", con la etiqueta `plan:approved`.
  - **Commits:**
    - `27be213` `test(eslint-plugin): specify no-positional-xpath`:
      - tests AC en `src/rules/no-positional-xpath.test.ts`;
      - tests de `cy.xpath` en `src/syntax/selectors.cypress-xpath.test.ts`;
      - 18 en rojo;
      - `CYPRESS_XPATH_QUERY` en `defaults.ts`.
    - `79ff273` `feat(eslint-plugin): add no-positional-xpath (E2E003)`:
      - la regla;
      - `locatorOf` reconoce `cy.xpath` en una cadena `cy` (`syntax/locators.ts`);
      - `selectorText` prefija `xpath=` en `cy.xpath` (`syntax/selectors.ts`);
      - el registro de la regla y `docs/rules/e2e003.md`.
    - `7c3f6fc` `docs(docs)`: §11.3.1 de 03-linter.md y el README del plugin.
    - `5330a3f` `test`: casos borde, de test-writer.
    - `05cbf18` `refactor`:
      - `isCypressXPathCommand` compartido;
      - TSDoc;
      - 06-selector-advisor.md §14.1 incluye `cy.xpath`;
      - la fila de E2E003 en §11.3 y la viñeta XPath.
  - **Puertas:**
    - `plan-reviewer`: CAMBIOS, después APROBADO.
    - Rojo verificado.
    - `/verify`: PASS, con 648 tests en eslint-plugin.
    - `/review`: sin bloqueantes; `design-auditor` NO CONFORME solo por documentación, corregido en `05cbf18`; segunda pasada de `code-reviewer` APROBADO.
    - `delivery-auditor`: APROBADO a la primera. Son 382 líneas, sin excepción de tamaño.
    - Push con `push-branch.mjs` y resumen de entrega comentado en #54.
- **En curso:** PR #144 en borrador. Al crearlo, la CI todavía no había reportado ningún check. Falta `gh pr ready 144` cuando estén en verde.
- **Decisiones** (en 03-linter.md §11.3.1 y en 06 §14.1, como "Decidido en #54"; `plan-reviewer` confirmó que no necesitaban persona):
  - `cy.xpath()` del plugin cypress-xpath es un locator de Cypress, también encadenado tras `cy.get()`. Su texto siempre es XPath: se lee como `xpath=` + texto, también para la clasificación de §14.1 y la normalización de E2E007.
  - E2E003 da un hallazgo por selector, con el predicado posicional antes que la ruta absoluta.
  - `cy.get("//tr[2]")` no se reporta, porque `cy.get` lee CSS.
  - Una ruta absoluta se reporta aunque use atributos.
- **Problemas:**
  - Límite documentado en el PR: `cy.xpath("xpath=/html/body")`, con el prefijo doble que cypress-xpath no acepta, no se detecta como absoluta.
  - **Worktree antiguo:** `verifier` vio que el test de `example-playwright-demo` se ejecutó desde `.claude/worktrees/cranky-kowalevski-258155/examples/playwright-demo`, un worktree antiguo. No afectó al resultado, pero conviene limpiar ese worktree o revisar por qué turbo lo recoge. Sin issue.
  - **Sesión propuesta sin iniciar:** "Align §14.1 selector levels with E2E002 depth" (de #53).
  - `08-git-workflow.md:110` sigue sin decir cómo se aprueba una excepción de tamaño.
  - Preexistente: `max-lines` en `packages/core/src/storage/run-file.test.ts` y 2 clones de `vitest.config.ts`.
- **Siguiente paso:** con la CI de #144 en verde, ejecutar `gh pr ready 144`; después, una persona revisa y mergea. La siguiente tarea de V1 por antigüedad es #55 (v1-15, E2E004 uso de `.nth()`), con el umbral "configurable, sin valor por defecto" pendiente según su tarea. Usará los refinamientos de `locatorOf`, que ya pueden tener `cy.xpath` como base.

### 2026-11-13 — #53 v1-13-rule-e2e002-fragile-css

- **Hecho:**
  - **Antes, en la misma sesión:** PR #142 (#52, E2E001) mergeado.
  - **Rama y PR de #53:**
    - Rama `feat/53-rule-e2e002-fragile-css`, creada desde `origin/main`.
    - PR #143 en borrador, con `Closes #53` y sin mergear.
    - Plan aprobado por la persona, comentado en el issue bajo "## Plan aprobado", con la etiqueta `plan:approved`.
  - **Commits:**
    - `911a9b5` `test(eslint-plugin): specify no-fragile-css-selector`:
      - tests AC en `src/rules/no-fragile-css-selector.test.ts` y `src/page-objects.test.ts`, con 34 en rojo;
      - los stubs;
      - `picomatch` 4.0.7 y `@types/picomatch` 4.0.3 en `packages/eslint-plugin/package.json`;
      - la fila de picomatch en `docs/design/17-tech-stack.md`;
      - `FRAGILE_SELECTOR_DEFAULTS = { depth: 3 }` en `defaults.ts`.
    - `3ea2bd4` `feat(eslint-plugin): add no-fragile-css-selector (E2E002)`:
      - la regla en `src/rules/no-fragile-css-selector.ts`;
      - `isPageObjectFile` en `src/page-objects.ts`;
      - el registro de la regla y `docs/rules/e2e002.md`.
    - `9c13ffd` `docs(docs)`: 03-linter.md §11.1 (`pageObjectDirs`), la fila de E2E002 en §11.3 y §11.3.1, y el README del plugin.
    - `d8dbcb0` `test`: tests de borde, de test-writer.
    - `bf121a0` `test`: reproduce los bordes de globs que pidió /review (3 casos en rojo).
    - `68968cd` `fix`:
      - picomatch con `dot: true`;
      - los globs negados se ignoran;
      - `.` y `./` cubren todo el `cwd`;
      - cita, mensaje y `@throws`.
  - **Puertas:**
    - `plan-reviewer`: REQUIERE PERSONA, resuelto.
    - Rojo verificado.
    - `/verify`: PASS, con 602 tests en eslint-plugin.
    - `/review`: sin bloqueantes ni importantes. `code-reviewer` APROBADO en dos pasadas (comprobó el build dual y `pkg:check` con picomatch); `design-auditor` CONFORME.
    - `delivery-auditor`: APROBADO a la primera.
    - Push con `push-branch.mjs` y resumen de entrega comentado en #53.
- **En curso:** PR #143 en borrador. Al crearlo, la CI todavía no había reportado ningún check. Falta `gh pr ready 143` cuando estén en verde.
- **Decisiones** (de la persona, 2026-11-12, en el comentario "Plan aprobado" de #53 y en 03-linter.md):
  - **D1:** opción de la regla `depth`, por defecto 3; se reporta con `depth` o más combinadores. Resuelve el conflicto "≥ 3 combinadores" / "Profundidad 3" de §11.3.
  - **D2:** en un archivo de `pageObjectDirs`, el mismo selector normalizado se reporta solo en su primera aparición.
  - **D3:** picomatch, que ya llegaba como dependencia de tinyglobby. Semántica:
    - ruta POSIX relativa a `context.cwd`;
    - `*` no cruza `/` y se distinguen mayúsculas;
    - `./` se ignora y una ruta sin comodines cubre su contenido;
    - y, añadido en /review: `.` cubre todo, los nombres con punto casan y los globs negados se ignoran.
  - **Tamaño:** excepción de 755 líneas, aprobada por la persona en un comentario de #53 antes de `/deliver`.
  - **Mías, en el diseño y en el PR:**
    - un hallazgo por selector, con el orden de motivos posicional, combinadores, clase generada e id numérico;
    - un nombre `<…>` (`<input>`) no es Page Object.
- **Problemas:**
  - **Divergencia de §14.1:** `classifyLocator` (`syntax/selectors.ts`, v1-10) no cuenta los combinadores y E2E002 sí, así que `[data-testid=x] > a > b > c` sale con nivel 3 y E2E002 lo reporta. Propuesta a la persona como sesión aparte, "Align §14.1 selector levels with E2E002 depth"; no iniciada.
  - `08-git-workflow.md:110` sigue sin decir cómo se aprueba una excepción de tamaño.
  - Para v1-37: `plugin.rules` no expone con tipos el catálogo de `meta.docs`.
  - Preexistente: `max-lines` en `packages/core/src/storage/run-file.test.ts` y 2 clones de `vitest.config.ts`.
- **Siguiente paso:** con la CI de #143 en verde, ejecutar `gh pr ready 143`; después, una persona revisa y mergea. La siguiente tarea de V1 por antigüedad es #54 (v1-14, E2E003 XPath posicional), que usará `analyzeSelector` (`kind: "xpath"`) y probablemente el mismo `pageObjectDirs`.
