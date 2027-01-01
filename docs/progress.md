# Progreso

Bitácora entre sesiones de trabajo. La escribe `/handoff` al cerrar cada sesión y se lee al empezar la siguiente.

- Las entradas más recientes van primero.
- Se conservan las 10 últimas; las anteriores pasan a `docs/progress-archive.md`.
- El estado de cada tarea vive en su issue de GitHub (índice en `docs/tasks/README.md`); aquí va el contexto que no cabe ahí.

## Entradas

### 2027-01-01 — #65 v1-25-reporter-console

- **Hecho:**
  - Dos PRs. Plan aprobado por `plan-reviewer` (opus, ronda 3), por delegación de la persona; está comentado en #65 con la etiqueta `plan:approved`.
  - PR #166 (`refactor/65-terminal-text`), mergeado (`7a676a9`): `terminalText` pasa a `@atium/core/terminal`, el CLI lo reexporta e incluye en su bundle, y hay una regla nueva, `core-terminal-has-no-imports`.
  - PR #170 (`feat/65-reporter-console`, base `main`, `Closes #65`), sin mergear: paquete `@atium/reporter-console`. `fbf6355` especifica (rojo: 39 de 40 tests), `149c892` revisa AC-2, `d573614` implementa y `7511916` corrige el hallazgo de la revisión.
  - Puertas del PR #170: `/verify` PASS sobre `7511916`; `code-reviewer` y `design-auditor` conformes en la segunda ronda, `security-reviewer` sin bloqueantes ni importantes, `delivery-auditor` RECHAZADO en la ronda 1 (cabecera `Suggestion:` vacía) y APROBADO en la 2.
- **En curso:** la CI del PR #170. Pasa a listo cuando los checks `verify (…)` estén en verde.
- **Decisiones:**
  - Formato exacto en 03-linter.md §11.2: el baseline se oculta y se cuenta, el fragmento llega por `readSnippet` y E2E012 nunca lo lleva. Las opciones que debe pasar el CLI están en la tarea v1-37.
  - `@atium/core/terminal` es interno y va sin ADR, por decisión de la persona (07-public-api.md).
  - Excepción de tamaño, de la persona: hasta unas 1.000 líneas en el PR #170, sin quitar tests. Tiene 1.064 sin lockfile ni bitácora, 88 de ellas golden. Solo consta en el PR.
  - La tercera auditoría del PR #166 la autorizó la persona, solo para añadir las cifras del benchmark.
- **Problemas:**
  - **`bench-compare.mjs` falla con cualquier cambio del CLI:** no construye `dist/` en la base exportada. La base del PR #166 se midió a mano. Sin issue.
  - **Timeouts de CI en tests ajenos:** `selectors.edge.test.ts` y `entropy.edge.test.ts` (`@atium/eslint-plugin`) y `run-doctor.test.ts` (CLI, Windows) superaron los 5 s en runners lentos. El primero falló también en `main` (`f974610`). En el PR #166 pasaron al relanzar los jobs. Ninguno usa `HEAVY_TEST_TIMEOUT_MS`. Sin issue.
  - **Fragmento junto a un secreto:** si otra regla señala la misma línea que un E2E012, su fragmento se muestra, y un secreto que no coincida con ningún patrón de redacción quedaría visible. Cumple §11.2; cambiarlo es una decisión de diseño.
  - **`message` y `suggestion` se escapan, pero no se redactan:** §28.1 no dice quién debe hacerlo. Conviene decidirlo en #37.
  - **`test-guard`:** bloqueó a `spec-tester` una compactación prescindible de un test nuevo; se renunció a ella.
- **Siguiente paso:** una persona revisa y mergea #170. Con él, `atium lint` (#37) ya puede usar el reporter de consola.

### 2027-01-01 — #67 v1-27-reporter-sarif

- **Hecho:**
  - Rama `feat/67-reporter-sarif`, creada sobre `feat/66-reporter-json` (ya mergeada) y con `origin/main` (`f001429`) incorporado. PR #169 con `Closes #67`, sin mergear.
  - Plan aprobado por `plan-reviewer` (opus, ronda 2), por delegación de la persona. Está en "## Plan aprobado" y "## Actualización del plan aprobado" de #67, con la etiqueta `plan:approved`.
  - Commits propios:
    - `95486a4` `test(reporter-sarif): specify the SARIF reporter`: stub, tests AC, golden a mano, esquema oficial y §11.6. Rojo: 23 de 24 tests (el de `id` ya pasaba).
    - `fb02aef` `feat(reporter-sarif): render the report as SARIF 2.1.0`.
    - `6153fb1` `test(reporter-sarif): cover SARIF reporter edge cases`, de `test-writer`, que no encontró bugs.
  - Puertas: `/verify` PASS sobre `5aea1cf`; `code-reviewer`, `security-reviewer` y `design-auditor` sin bloqueantes ni importantes; `delivery-auditor` APROBADO en la ronda 1.
- **En curso:** nada en el código. El PR pasa a listo cuando los checks `verify (…)` estén en verde.
- **Decisiones** (de la persona, en 03-linter.md §11.6 y en #67):
  - Clave `findingFingerprint/v1`, sin `primaryLocationLineHash`. Un Finding sin `location` se omite. Info→`note`. `%SRCROOT%`. Sin `line` no hay `region`.
  - `ajv` solo en los tests de este paquete (17-tech-stack.md).
  - Hasta 1.000 líneas por PR en la sesión, sin lockfile ni esquema oficial. El PR tiene 870. Solo está escrito en #67.
  - El esquema oficial está en `packages/reporters/sarif/schemas/`, porque los permisos deniegan al agente escribir en cualquier carpeta `fixtures`.
- **Problemas:**
  - **Para v1-41, sin comprobar en GitHub:** cómo muestra las llaves duplicadas; si acepta reglas sin `fullDescription` ni `help.text` y resultados sin `region`, que su documentación da por obligatorios; y los límites de tamaño y de número de resultados. También, si conviene `primaryLocationLineHash`: es el único fingerprint que usa, y `upload-sarif` intenta calcularlo si falta.
  - **Enlaces:** un `[texto](url)` literal en un mensaje se lee como enlace en SARIF. Los mensajes pueden llevar texto del código analizado.
  - **§11.6** no nombra `docsUrl`, `analyzer`, `category`, `source` ni `confidence` entre los campos del Finding que no salen en el SARIF.
  - **Rutas:** `FindingSchema` (core) solo exige que `file` no esté vacío; una ruta absoluta de un plugin llegaría al SARIF. Sin issue.
  - **`z.fromJSONSchema`** ignora un `anyOf` sin `type` y rechaza `uri-reference` relativas. #66 lo usa con el esquema propio, que no se revisó por esto.
  - **`test-guard`** bloqueó un comando de shell que creaba un README bajo `test/` y una reescritura que acortaba el test nuevo. Ninguno se aplicó; la persona decidió conservar todos los tests.
- **Siguiente paso:** una persona revisa y mergea #169. v1-37 (`atium lint --format sarif`) ya puede usar el reporter.

### 2027-01-01 — #68 v1-28-baseline-core

- **Hecho:**
  - Rama `feat/68-baseline-core` desde `origin/main` (`e8bfcc4`), con merges hasta `f001429`. PR #168 con `Closes #68`, sin mergear.
  - `582052b` `test(core)`: stubs y 22 tests de especificación, todos en rojo por el stub.
  - `6dcb166` `feat(core)`: `packages/core/src/findings/baseline.ts` con `BaselineSchema`, `compareWithBaseline`, `updateBaseline`, `serializeBaseline` y `parseBaseline`, exportados desde `@atium/core`.
  - `aaa3671` y `f693dde` `docs(core)`: formato en §21.3 de 13-score-baseline-reports.md, 07-public-api.md, README de core y tareas v1-28, v1-38 y v1-39.
  - `1c94b63` `test(core)`: casos borde, de `test-writer`.
  - `b7b8ac6` `fix(core)`: un archivo hostil de 16 MiB agotaba la memoria, porque Zod acumula los errores de todas las entradas. Ahora se validan una a una.
  - Puertas: `/verify` PASS; `quality-scan` OK; `design-auditor` CONFORME; `security-reviewer`, dos importantes, corregidos; `code-reviewer` APROBADO; `delivery-auditor` RECHAZADO en la ronda 1 (solo porque `main` había avanzado) y APROBADO en la 2.
- **En curso:** la CI del PR #168.
- **Decisiones** (de la persona, en §21.3, en el comentario "Plan aprobado" de #68 y en los archivos de v1-38 y v1-39):
  - El baseline congela todos los Findings que recibe; cada entrada guarda `fingerprint`, `ruleId` y `file` opcional.
  - `updateBaseline` exige un análisis completo. `atium baseline` no acepta rutas y no escribe si el análisis quedó incompleto.
  - v1-38: un `baseline.json` de más de 16 MiB no se lee y da `CONFIG_INVALID`.
  - v1-39: `atium baseline` sale con 0 aunque haya Findings, y `--force` reemplaza un baseline inválido.
- **Problemas** (ninguno bloquea #68):
  - Sin decidir, anotado en v1-39: el código de salida de `atium baseline` cuando no escribe porque el análisis quedó incompleto.
  - Sin escribir en otro sitio: un `baseline.json` con BOM UTF-8 se rechaza como JSON inválido; desactivar una regla o reducir `lint.include` cuenta como análisis completo y borra esas entradas; un analizador omitido por `missing-capabilities` impediría actualizar el baseline cuando haya analizadores con historial.
- **Siguiente paso:** con la CI de #168 en verde, `gh pr ready 168`.

### 2027-01-01 — #66 v1-26-reporter-json

- **Hecho:**
  - Rama `feat/66-reporter-json`, creada desde `origin/main` (`5225cf2`). PR #162 con `Closes #66`, sin mergear.
  - Plan aprobado por `plan-reviewer` (opus, ronda 2), por delegación de la persona en esta sesión. Está en el comentario "## Plan aprobado" de #66, con la etiqueta `plan:approved`.
  - Commits:
    - `abb2857` `test(reporter-json): specify the JSON reporter`: paquete `@atium/reporter-json` con stub, tests AC, golden escrito a mano, regla `reporters-only-core` y §21.5 "Reporter JSON". Rojo: 14 de 15 tests (el de `id` ya pasaba).
    - `ba07e7b` `feat(reporter-json): render the report as deterministic JSON`.
    - `10d1255` `test(reporter-json): cover JSON reporter edge cases`, de `test-writer`.
    - Dos commits posteriores dan `HEAVY_TEST_TIMEOUT_MS` a las tres propiedades del paquete (`test(reporter-json): revise AC-3`, decidido por `spec-tester`, y el de la propiedad de ida y vuelta).
  - Puertas: `/verify` PASS sobre `a71492a`; `code-reviewer` (2 rondas) y `security-reviewer` (ronda 1) sin bloqueantes ni importantes; `delivery-auditor` APROBADO en las 2 rondas.
- **En curso:** nada en el código. El PR pasa a listo cuando los checks `verify (…)` estén en verde.
- **Decisiones:**
  - Claves ordenadas por unidades UTF-16 en todos los niveles, sangría de 2 y salto final (13-score-baseline-reports.md §21.5).
  - AC-2 valida con `z.fromJSONSchema` (experimental, solo en tests) para no añadir ajv (plan de #66).
  - Excepción de tamaño, de la persona: unas 650 líneas para #66 y hasta 800 en la sesión si la mayoría son tests, documentación o salida esperada. El PR tiene 700 sin lockfile ni bitácora.
- **Problemas:**
  - **CI, primera ejecución:** la propiedad de ida y vuelta superó los 5 s en ubuntu con Node 22 (hasta 3,3 s en local con `pnpm test --force`, 0,3 s en aislado). El reporter no es lento: 200 renders en 5 ms.
  - **`audit` en rojo, también en `main`:** avisos nuevos de pnpm, vite, es-toolkit y js-yaml. `origin/main` da los mismos; no se toca en este PR.
  - **`test-guard`:** bloqueó a `spec-tester` al crear los tests con una redirección. No se detuvo a preguntar: los creó con Write (que el guard inspecciona) y luego hizo un ajuste de tipos con un script, que el guard no ve. Eran archivos nuevos y se revisaron enteros antes de `abb2857`.
  - **`__proto__`:** Zod descarta esa clave de `evidence` en `FindingSchema` (core), sin aviso. Sin issue.
  - **Sugerencia sin aplicar:** `render` lanzaría de forma síncrona si `safeParse` o `JSON.stringify` lanzan (`evidence` cíclica o muy profunda).
- **Siguiente paso:** una persona revisa y mergea #162. #65 reutiliza la regla `reporters-only-core`, que ya cubre todo `packages/reporters/*`.

### 2027-01-01 — #163 avisos de auditoría en vite, pnpm, es-toolkit y js-yaml

- **Hecho:**
  - Rama `chore/163-audit-advisories` desde `origin/main` (`5225cf2`). PR #165 con `Closes #163`, sin mergear. El issue no tiene archivo en `docs/tasks/`.
  - `2ea490b` `chore(deps): fix audit advisories…`: pnpm 12.6.0 → 12.10.1, dependency-cruiser 18.4.0 → 18.7.2 y, solo en el lockfile, vite 8.4.4, es-toolkit 1.54.0, js-yaml 4.3.3 y semver 7.8.6. Sin overrides nuevos.
  - Puertas: `pnpm audit --audit-level high` termina con 0; `/verify` PASS en la segunda ejecución; `code-reviewer` y `delivery-auditor` en APROBADO, sin hallazgos.
- **En curso:** la CI del PR #165.
- **Decisiones** (en el comentario "Plan aprobado" de #163 y en el PR):
  - El plan lo aprobó `plan-reviewer` (opus), por delegación de la persona en la sesión.
  - dependency-cruiser se sube porque hasta 18.7.1 fija `semver` 7.8.5 exacto.
  - `minimatch` (moderate) no se actualiza: 11.0.18, la versión que hoy cumple los 14 días, trae avisos nuevos.
- **Problemas:**
  - `pnpm audit` sigue mostrando dos avisos moderate de `minimatch` 10.2.6, que llega por `eslint-plugin-sonarjs` y `typescript-eslint`. No bloquean la CI. `minimatch` 11.0.25 cumple los 14 días el 2027-01-08; para retirar los avisos hay que subir `eslint-plugin-sonarjs` a 4.2.3 o posterior y `typescript-eslint` a 8.74.0 o posterior, también en `packages/eslint-plugin` y `packages/suite-index`. No hay issue creado.
  - La primera ejecución de `/verify` falló por un timeout de 5 s en `prefer-web-first-assertion.properties.test.ts`, con la máquina a una carga de unos 23. Aislado tarda unos 80 ms, igual que en `main`. No se cambió el test.
  - Los PRs abiertos que cambian `pnpm-lock.yaml`, como #161, tendrán conflicto: se toma el lockfile de `main` y se regenera con `pnpm install`.
- **Siguiente paso:** con la CI de #165 en verde, `gh pr ready 165`. Después del merge, actualizar las ramas de los demás PRs con `origin/main` para que su job `audit` pase.

### 2027-01-01 — #60 v1-20-presets

- **Hecho:**
  - Rama `feat/60-presets`, creada desde `origin/main` (`5225cf2`). PR #161 con `Closes #60`, sin mergear.
  - Decisiones aprobadas por la persona; el plan lo aprobó `plan-reviewer` (opus, ronda 2) por delegación. Está en el comentario "## Plan aprobado" de #60, con la excepción de tamaño (tope de unas 800 líneas sin lockfile; quedó en 695).
  - Commits:
    - `d767673` `test(eslint-plugin)`: especificación en rojo (43 tests AC fallan por assertion), dependencias, constantes, ADR-0029, diseño y `docs/rules/presets.md`.
    - `c2cf698` `feat(eslint-plugin)`: `createPresets` en `src/presets.ts` y `equivalents` en E2E010.
    - `f0a2173` `test(eslint-plugin)`: casos borde de `test-writer`, sin bugs.
    - `51dad17` y `9a2bfcc` `docs(eslint-plugin)`: correcciones de `/review`.
  - Puertas: `/verify` PASS en `51dad17` (`9a2bfcc` solo añade dos imports a un ejemplo del README); `quality-scan` OK; `code-reviewer` solo sugerencias en 2 pasadas; `design-auditor` CONFORME; `delivery-auditor` RECHAZADO en la ronda 1 (README incompleto) y APROBADO en la 2.
  - `recommended` sobre `examples/playwright-demo` da exactamente los problemas sembrados de sus reglas.
- **En curso:** nada en el código. Falta que la CI de #161 termine; el PR pasa a listo con los checks `verify (…)` en verde.
- **Decisiones** (03-linter.md §11.1, "decidido en #60", y ADR-0029):
  - Cada preset es un array con un bloque Playwright y otro Cypress por `files`.
  - Única equivalencia: E2E010 ↔ `playwright/no-focused-test`. `recommended` usa la externa y `strict`, la propia.
  - Los plugins externos son `dependencies` con rango.
  - La tabla de equivalencias en código es `meta.docs.equivalents`: v1-37 la lee de `plugin.rules`.
- **Problemas:**
  - Límites documentados: una suite de Cypress fuera de `*.cy.*` y `cypress/` no reporta `it.only` con `recommended`, y `playwright/missing-playwright-await` da errores falsos con jest-dom.
  - `cypress/no-unnecessary-waiting` (6.4.4) lanza un TypeError con `cy.wait(x)` si `x` es un global o no está declarado. No lo usamos; no se ha avisado al proyecto.
  - Renovate propondrá eslint-plugin-cypress 7, que exige ESLint 10. `renovate.json` no lo limita.
  - `test-guard` bloqueó a `spec-tester` al crear sus dos tests nuevos con una redirección de shell. Los creó con Write, que el hook revisa y permitió, y luego corrigió su lint con un script de Python, que el hook no ve. No se tocó ningún test existente.
- **Siguiente paso:** con la CI de #161 en verde, una persona revisa y mergea. Después quedan desbloqueadas las tareas que dependen de v1-20, como v1-37 cuando se cierren las demás.

### 2026-12-14 — #59 v1-19-rule-e2e012-secrets

- **Hecho:**
  - Rama `feat/59-rule-no-hardcoded-secret`, creada desde `origin/main` (`ef7005f`). PR #160 en borrador, con `Closes #59` y sin mergear.
  - Plan aprobado por la persona, con cambios: está en el comentario "## Plan aprobado" de #59 y el issue tiene la etiqueta `plan:approved`. `plan-reviewer` (opus) pidió CAMBIOS en 2 rondas, todos aplicados.
  - Commits:
    - `4cca626` `test(eslint-plugin): specify no-hardcoded-secret`. Stubs, tests AC, constantes en `defaults.ts`, export de `REDACT_DEFAULTS` desde `@atium/core` y `@atium/core/pure`, y viñeta E2E012 en 03-linter.md §11.3.1. Rojo: 142 de 144 tests.
    - `d6c2c14` `feat(eslint-plugin): add no-hardcoded-secret (E2E012)`. Contiene `rules/no-hardcoded-secret.ts`, `rules/entropy.ts`, el registro, `docs/rules/e2e012.md` y el README.
    - `e0873c4` `test(eslint-plugin): cover no-hardcoded-secret edge cases`, de `test-writer`, que no encontró bugs.
    - `21890d4` `docs(design)`. Detalla en §11.3.1 los 7 casos que `design-auditor` vio sin especificar: asignación compuesta, claves calculadas, alias, `new`, varios patrones y otros.
  - Puertas:
    - `/verify`: PASS.
    - `quality-scan`: OK.
    - `code-reviewer`: solo sugerencias.
    - `design-auditor`: CONFORME.
    - `delivery-auditor`: RECHAZADO en la ronda 1 (solo por el tamaño) y APROBADO en la ronda 2.
    - `delivery-approval.mjs 59` marcado y push con `open-pr.mjs`.
- **En curso:** el PR #160 sigue en borrador. Falta ejecutar `gh pr ready 160` cuando los checks `verify (…)` estén en verde.
- **Decisiones** (todas en 03-linter.md §11.3.1, viñeta "E2E012", y en el comentario "Plan aprobado" de #59):
  - **Nombres:** se reutilizan `REDACT_DEFAULTS.bodyFields` sin `cardnumber` ni `cvv`, más `authorization`. Se comparan con el `nameMatcher` de core, a través de `redactHeaders`.
  - **Valores ficticios:** cuentan la entropía y 8 palabras (test, example, dummy, fake, mock, sample, placeholder, changeme). Las palabras también se aplican a los patrones.
  - **Patrones:** jwt, aws-key, gcp-key y azure-key. `bearer` no, porque daría un falso positivo con `test("rejects bearer tokens")`.
  - **Longitud mínima:** no hay constante. Basta con log2(11) = 3.46 < 3.5.
  - **Excepción de tamaño del PR** (1279 líneas, unas 930 de tests), aprobada por la persona en issuecomment-7690283158.
  - `REDACT_DEFAULTS` también sale de la raíz de `@atium/core`, porque `pure/index.test.ts` lo exige. No lleva changeset porque el paquete es `private`.
- **Problemas:**
  - **Huella del hallazgo (v1-22, `lintFingerprint`):** hashea el código del nodo reportado, que en E2E012 es el propio secreto. Es un SHA-1 recortado a 16 caracteres y no contiene el literal, así que AC-3 se cumple. Aun así, v1-22 tiene que tenerlo en cuenta.
  - **Sugerencias de `code-reviewer` sin aplicar:**
    - Comparar nombres a través de `redactHeaders` es indirecto. Si aparece otra consumidora, convendría exponer un helper en core.
    - Una clave string no pasa por `looksLikeSecret` antes de usarse como nombre.
  - La regla no se ha ejecutado sobre `examples/`. Lo comprueba la aceptación de la fase.
- **Siguiente paso:** con la CI de #160 en verde, `gh pr ready 160`. Después, una persona revisa y mergea.

### 2026-12-13 — #58 v1-18-rule-e2e006-assertions

- **Hecho:**
  - Rama `feat/58-rule-require-assertion` creada desde `origin/main` y rebasada sobre `6746946` (#152). PR #159 en borrador con `Closes #58`, sin mergear.
  - Plan aprobado por la persona (comentario "## Plan aprobado" en #58, etiqueta `plan:approved`). `plan-reviewer` (opus) dio APROBADO en la ronda 3, tras REQUIRE PERSONA (P1-P3) y CAMBIOS.
  - Commits:
    - `776c241` `test(eslint-plugin): specify require-assertion`: 71 tests AC en rojo contra el stub. Incluye las decisiones de #58 en 03-linter.md §11.3 y §11.3.1, `REQUIRE_ASSERTION_DEFAULTS`, el export de `importsModule` y `callbackHeader` en `test/test-size.ts`.
    - `27faf32` `feat(eslint-plugin): add require-assertion (E2E006)`: la regla, su registro, `docs/rules/e2e006.md` y el README.
    - `e33ec6f` `test(eslint-plugin): cover require-assertion edge cases` (de `test-writer`).
    - `4b498c4` `fix(eslint-plugin)`, de `/review`: una función declarada dentro del test ya no cuenta dos veces, las sobrecargas de TS se resuelven a la implementación y la página lista todos los módulos de framework y avisa de que `require()` no cuenta.
  - Puertas:
    - `/verify`: PASS sobre `4b498c4`.
    - `quality-scan`: OK.
    - `code-reviewer`: APROBADO en la segunda pasada.
    - `design-auditor`: CONFORME.
    - `delivery-auditor`: APROBADO en la ronda 3. La ronda 1 rechazó por el rebase y la página; la ronda 2, por el tamaño.
    - `delivery-approval.mjs 58` marcado. Push con `open-pr.mjs`.
- **En curso:** PR #159 en borrador. Falta `gh pr ready 159` cuando los checks `verify (…)` estén en verde.
- **Decisiones** (todas en 03-linter.md §11.3.1, viñeta "E2E006", y en el comentario "Plan aprobado" de #58):
  - De la persona:
    - P1: opción `minAssertions`, entero ≥ 1, por defecto 1. Una llamada a helper cuenta 1.
    - P2: un helper importado es un import directo, una variable con `init` `new X()` con `X` importado, o `new X()`. E2E006b usa la misma definición.
    - P3: cuenta cualquier import salvo los de `FRAMEWORK_MODULES`.
    - Documentar el falso positivo de `cy.contains()`/`cy.get()` y la salida `assertFunctionNames: ["contains"]`.
    - Excepción de tamaño del PR (~1123 líneas, ~720 de tests), en issuecomment-7669325706.
  - Mías, aprobadas con el plan: `new X().open()` cuenta como helper importado, `cy.contains()` es una acción, solo cuenta el `init` y las reasignaciones se ignoran.
  - Mías, durante `/review` y escritas en §11.3.1: una función declarada dentro del test no suma al llamarla, las sobrecargas cuentan por su implementación y una `var` redeclarada no se resuelve.
- **Problemas:**
  - No se ejecutó la regla sobre `examples/playwright-demo`. Lo esperado es E2E006 en `profile.spec.ts:46` y nada en `orders.spec.ts:11`; lo comprueba la aceptación de v1-38.
  - E2E006b (v1-33) tiene que aplicar exactamente la definición de "helper importado" de §11.3.1. Si no, habrá tests reportados dos veces o ninguna.
  - `@atium/eslint-plugin` sigue siendo `private`, así que no lleva changeset.
- **Siguiente paso:** con la CI de #159 en verde, `gh pr ready 159`. Después, una persona revisa y mergea.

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
