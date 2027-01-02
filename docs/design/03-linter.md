# Linter

> Parte del documento de diseño de Atium. Índice: [README](README.md)

## 11. Linter

Implementado como **plugin de ESLint** (`@atium/eslint-plugin`) para reglas por archivo, más un **motor cross-file** en el CLI para reglas que necesitan ver toda la suite.

```
Archivo  → ESLint + typescript-eslint → reglas por archivo ─┐
Suite    → índice de la suite (CLI)   → reglas cross-file  ─┴→ Findings
```

### 11.1 Presets y configuración

- `atium/recommended`: reglas propias de baja tasa de falsos positivos + reglas relevantes de `eslint-plugin-playwright` / `eslint-plugin-cypress`. Para no reportar dos veces, el preset desactiva la regla propia cuando el plugin externo ya cubre el mismo caso (tabla de equivalencias en `docs/rules/presets.md`, §11.9).
- `atium/strict`: todas las reglas propias, más las mismas reglas externas salvo las equivalentes a una propia ([ADR-0029](../adr/0029-preset-strict.md)).
- Cero configuración: instalar y extender el preset en `eslint.config.js`.

Detalle de los presets, decidido en #60:

- **Forma:** `configs.recommended` y `configs.strict` son arrays con un bloque por framework. Se usan con `export default [...atium.configs.recommended]` o con `defineConfig([atium.configs.recommended])`; ESLint 9 no admite un array anidado sin `defineConfig`.
- **Archivos:** los de extensión `js`, `jsx`, `mjs`, `cjs`, `ts`, `tsx`, `mts` y `cts`, con `@typescript-eslint/parser` como parser. El bloque de Cypress cubre `**/*.cy.*` y `**/cypress/**`; el de Playwright, el resto, para incluir Page Objects y helpers. Dos límites conocidos: una suite de Cypress con otra estructura cae en el bloque de Playwright, donde `it.only` no se reporta con `recommended`, y `playwright/missing-playwright-await` da errores falsos en tests unitarios con jest-dom.
- **Equivalencia:** una regla externa es equivalente a una propia solo si reporta lo mismo en las formas que se usan en la práctica. La única es `playwright/no-focused-test`, equivalente a E2E010 en Playwright. Las que se solapan sin ser equivalentes quedan fuera de los dos presets: `playwright/no-wait-for-timeout` y `cypress/no-unnecessary-waiting` (E2E001), `playwright/no-raw-locators` y `cypress/require-data-selectors` (E2E002), `cypress/no-xpath` (E2E003), `playwright/no-nth-methods` (E2E004), `playwright/expect-expect` (E2E006), `playwright/prefer-web-first-assertions` y `playwright/prefer-to-have-count` (E2E009).
- **Desactivar es omitir:** el preset no incluye la regla; no la pone en `"off"`. Por eso no se combinan los dos presets. Tampoco declaran globals.
- **Reglas externas:** una selección del `recommended` de cada plugin, la de la tabla. Quedan fuera las que se solapan con una propia, las de falsos positivos fuera de Playwright (`valid-expect`, `valid-describe-callback`, `no-standalone-expect`) y el resto, sobre todo de estilo u opinión (títulos, tags, hooks, condicionales). Llevan el nivel que les da el `recommended` de su plugin; la equivalente lleva el nivel del catálogo (§11.8) y solo está en `atium/recommended`:

  | Framework | `"error"` | `"warn"` |
  |---|---|---|
  | Playwright | `missing-playwright-await`, `no-networkidle`, `no-unsafe-references`, `no-unused-locators`, `no-wait-for-navigation`, `valid-expect-in-promise`, `no-focused-test` (equivalente) | `no-element-handle`, `no-eval`, `no-force-option`, `no-page-pause`, `no-wait-for-selector` |
  | Cypress | `no-assigning-return-values`, `no-async-tests`, `unsafe-to-chain-command` | — |
- **Dependencias:** los dos plugins son `dependencies` del paquete, con rango (`^`) para compartir la copia del usuario: ESLint falla con `Cannot redefine plugin` si dos copias distintas coinciden en un archivo.

Opciones comunes a varias reglas:

```ts
settings: {
  atium: {
    framework: "playwright",            // o "cypress"; autodetectado por imports
    pageObjectDirs: ["tests/pages/**"], // código donde se permiten selectores
    assertFunctionNames: ["expectToast", "verify*"],  // helpers que cuentan como assertion
    i18n: true,                         // penaliza selectores por texto visible
  },
}
```

Los valores por defecto viven en `packages/eslint-plugin/src/defaults.ts`:

- `framework`: no tiene default. Se detecta por los imports de cada archivo y solo acepta `"playwright"` o `"cypress"`; `undefined` cuenta como ausente.
- `pageObjectDirs`: `[]`, ningún archivo es Page Object si no se configura. Son globs POSIX que se comparan con la ruta del archivo relativa al directorio desde el que corre ESLint (`cwd`), con picomatch: `*` no cruza `/`, se distinguen mayúsculas, un `./` inicial se ignora, una ruta sin comodines (`tests/pages`) cubre todo lo que contiene, `.` cubre todo el `cwd`, los directorios y archivos que empiezan por punto también casan y un glob negado (`!tests/x`) se ignora. Un archivo fuera de ese directorio, o un nombre como `<input>`, no es Page Object. Decidido en #53.
- `assertFunctionNames`: `[]`, solo cuentan las assertions del framework.
- `i18n`: `false`.

`settings.atium` se valida con Zod cuando una regla lo lee. El esquema es estricto: una clave desconocida, un tipo incorrecto o una cadena vacía en las listas detienen ESLint con `CONFIG_INVALID`. El mensaje, en inglés, nombra cada clave con su ruta completa (`settings.atium.i18n`), también las desconocidas, y el hint lista las claves válidas.

### 11.2 Formato de un hallazgo

Cada regla incluye explicación, ejemplo antes/después, autofix o sugerencia cuando es seguro, y página de documentación.

```
login.spec.ts

E2E001 warning Hard wait detected                 login.spec.ts:42

  page.waitForTimeout(5000)

Fixed waits slow down the suite and cause flakiness when the app is slower than expected.

Suggestion:
  await expect(page.getByRole("TODO")).toBeVisible()

Docs: https://github.com/CaDelTo/atium/blob/main/docs/rules/e2e001.md

1 finding: 0 errors, 1 warning, 0 info; 4 more in the baseline.

Skipped lint-crossfile: missing capabilities (history, network)
Skipped selectors: timed out
```

El autofix solo se ofrece cuando la transformación es segura. Para E2E001 no hay autofix automático (no se puede saber qué esperar); se ofrece una sugerencia editable.

Este es el formato de `createConsoleReporter` (`@atium/reporter-console`, `id` `"console"`), decidido en #65:

- **Bloques:** la salida son bloques separados por una línea en blanco, con un salto de línea final. Por archivo, una cabecera con su ruta, o `(no file)` para los hallazgos sin `location`. Por hallazgo, la línea de título, el fragmento, el mensaje, la sugerencia y la documentación. Al final, el resumen y los analizadores omitidos. Un bloque sin datos se omite.
- **Orden y baseline:** los hallazgos van en el orden del reporte (`compareFindings`). Los `unchanged` ([13-score-baseline-reports.md §21.5](13-score-baseline-reports.md#215-reportes)) no se muestran, solo se cuentan en el resumen, y un archivo sin hallazgos `new` no tiene cabecera.
- **Título:** `<código> <severidad> <shortDescription>`; sin descriptor de la regla, solo código y severidad. Después, `archivo:línea`, o `archivo` si no hay línea, a partir de la columna 51 (50 caracteres antes, `LOCATION_COLUMN`) y con al menos dos espacios de separación. El ancho se cuenta en unidades UTF-16 sobre el texto ya escapado y sin códigos de color. Sin `location`, la línea acaba en el título.
- **Fragmento:** el código del nodo no está en el Finding: llega por la opción `readSnippet`. Se redacta (§28.1), `\r\n` pasa a `\n`, se toma la primera línea, se recortan sus extremos y se escapa. Va con sangría de 2 y se omite si queda vacío. E2E012 nunca lleva fragmento, porque su nodo es el propio secreto.
  - En `atium lint` el fragmento es el nodo del hallazgo, así que no incluye, por ejemplo, el `await` que lo precede. Tampoco hay fragmento si alguna línea del nodo coincide con alguna línea de un E2E012 del mismo archivo, sea cual sea la regla y aunque el E2E012 esté en el baseline o silenciado con `eslint-disable`. Lo decide `readSnippet`, en el CLI. Límite: con E2E012 en `"off"`, también si se apaga en un bloque de `files` o con un comentario `/* eslint … */`, no se sabe qué líneas tienen un secreto; en el fragmento y en la sugerencia (§11.10) solo queda la redacción. Decidido en #77.
- **Mensaje:** sin sangría y sin sus saltos de línea finales; si no queda nada, se omite.
- **Sugerencia:** `description` y, si hay, `diff` en las líneas siguientes. Cada línea no vacía lleva sangría de 2; se quitan los saltos de línea finales de ambos textos y, si no queda nada, se omite el bloque.
- **Documentación:** `docsUrl` del Finding o, si falta, la del descriptor.
- **Resumen:** cuenta los hallazgos `new`. Con 1, `finding`, `error` y `warning` van en singular; `info` no cambia.
  - Sin hallazgos: `No findings.`
  - Solo en el baseline: `No new findings; 4 in the baseline.`
  - Con nuevos: `3 findings: 1 error, 2 warnings, 0 info.`; si además hay hallazgos en el baseline, termina en `0 info; 4 more in the baseline.`
- **Omitidos:** una línea `Skipped <analizador>: <motivo>` por cada uno, seguidas. Motivos: `missing capabilities (a, b)`, `duplicate id`, `invalid config`, `timed out`, `failed` y `aborted`.
- **Color:** solo si la salida es una terminal y `NO_COLOR` no está definida o está vacía. La cabecera de archivo va en negrita (`ESC[1m…ESC[22m`) y la ubicación, atenuada (`ESC[2m…ESC[22m`). `<código> <severidad>` es un solo tramo: rojo (`ESC[31m`) para `error`, amarillo (`ESC[33m`) para `warning` y cian (`ESC[36m`) para `info`, cerrado con `ESC[39m`. El resto, relleno incluido, no lleva color.
- **Escape:** `\r\n` pasa a `\n` y después se aplica `terminalText` (18-cli-config.md §26.2). En los campos de una sola línea (código, título, ruta, URL y analizador), `\n` se escapa además como `\u000a`.
- Las líneas largas no se ajustan: lo hace la terminal.

### 11.3 Reglas por archivo: detección exacta

| Código | Regla | Detecta | No detecta (evita falsos positivos) | Umbral por defecto |
|---|---|---|---|---|
| E2E001 | Hard waits | `page.waitForTimeout(n)`, `frame.waitForTimeout(n)`, `cy.wait(<número>)`, `await new Promise(r => setTimeout(r, n))` dentro de tests | `cy.wait("@alias")` (espera una request, es correcto); una promesa con `setTimeout` fuera de un test, sin `await` o devuelta (`return new Promise(...)`) | — |
| E2E002 | Selector CSS frágil | Strings en `locator()`, `$()`, `cy.get()` parseados con un parser CSS: `:nth-child`, `:nth-of-type`, ≥ `depth` combinadores, clases generadas (`css-1a2b3c`, `sc-*`, `jsx-*`), ids con secuencias numéricas | Selectores dentro de `pageObjectDirs` se reportan una sola vez, no por uso; `getBy*`, XPath (E2E003) y selectores desconocidos | Opción `depth`: 3 (se reporta con ≥ 3 combinadores) |
| E2E003 | XPath posicional | XPath en `locator()`, `$()` y `cy.xpath()`: predicados posicionales (`[n]`, `[last()]`, `[position()=n]`) y rutas absolutas `/html/...`, aunque usen atributos | XPath por atributo (`//button[@data-testid='x']`) | — |
| E2E004 | Uso de `.nth()` | `.nth(n)` con n > 0, `.first()` / `.last()` encadenados a locators no únicos | `.nth()` sobre `getByRole` con nombre | Opción `minIndex`: 1 (se reporta `.nth(n)` con n ≥ 1) |
| E2E005 | Test demasiado grande | Acciones (`click`, `fill`, `goto`, `press`, `check`, `selectOption`, comandos `cy.*`) o líneas por test | Acciones en hooks, helpers o fuera de un test | Opciones `maxActions`: 25 y `maxLines`: 150 (se reporta con más de 25 acciones o más de 150 líneas) |
| E2E006 | Assertions insuficientes | Tests con acciones y cero assertions. Cuenta: `expect(...)`, `.should()` / `.and()`, funciones en `assertFunctionNames` y helpers del mismo archivo que contengan assertions (un nivel) | Helpers de otros archivos se resuelven en el motor cross-file: un test que llama a un helper importado no se reporta (§11.3.1) | Opción `minAssertions`: 1 (se reporta con menos de 1 assertion) |
| E2E009 | Assertions no web-first | `expect(await x.isVisible()).toBe(true)`, `expect(await x.textContent())...`, `expect(await locator.count())...` | Un valor guardado antes en una variable, `expect.poll`, `innerText` / `inputValue` / `getAttribute`, la consulta sin `await` y el estilo de Cypress, que no hace `await` sobre comandos | — |
| E2E010 | `.only` olvidado | `test.only`, `describe.only`, `it.only` | Un `.only` cuyo callback no es una función literal (`describe.only("d", suite)`); el resto de modificadores | — |
| E2E012 | Secretos en tests | Literales asignados a identificadores tipo `password`, `token`, `secret`, `apiKey` con entropía alta; patrones conocidos (JWT, claves de nube) | Valores obviamente ficticios (`"password123"`, `"test"`) | Entropía ≥ 3.5 bits/char |

#### 11.3.1 Reconocimiento de sintaxis

Las reglas por archivo, `suite-index` y los analizadores reconocen el código E2E con los helpers de `@atium/eslint-plugin/syntax` ([ADR-0023](../adr/0023-arquitectura-linter.md)). Son funciones puras sobre el AST de typescript-eslint, sin información de tipos: reconocen por nombres. Las listas de nombres viven en `packages/eslint-plugin/src/defaults.ts`.

Los envoltorios de TypeScript (`x!`, `x as T`, `<T>x`, `x satisfies T`, `x<T>`) y el encadenamiento opcional (`a?.b`) son transparentes: `cy.get("a")!.click()` se reconoce igual que `cy.get("a").click()`, y `(test.only<T>)("x", …)` igual que `test.only("x", …)`.

Una propiedad entre corchetes se reconoce por su nombre si es un string literal o una plantilla sin `${}`: `page["click"]()` y ``page[`click`]()`` son `page.click()`. Con cualquier otra clave, como `page[name]()`, no se reconoce.

- **Framework:** el de `settings.atium.framework`. Si no está, el que revelan los imports del archivo, incluidos los `import type`:
  - Playwright: `@playwright/test` o `playwright/test`;
  - Cypress: `cypress`.

  También cuentan los subpaths, como `cypress/react` o `@playwright/test/reporter`. Solo cuentan las declaraciones `import`; no cuentan `export … from`, `require()` ni `/// <reference types="cypress" />`.

  Si el archivo no importa ninguno, o importa los dos, el framework es `undefined`. Es el caso habitual de un spec de Cypress, que no importa nada, o de uno de Playwright que importa `test` desde un archivo de fixtures. Por eso el reconocimiento de la estructura no depende del framework.
- **Estructura:** una declaración es una llamada cuyo callee es uno de estos nombres y cuyo último argumento es una función:

  | Tipo | Playwright | Mocha/Cypress |
  |---|---|---|
  | Test | `test`, `test.only`, `test.skip`, `test.fixme`, `test.fail` | `it`, `it.only`, `it.skip` |
  | Describe | `test.describe` y `.only`, `.skip`, `.fixme`, `.serial`, `.serial.only`, `.parallel`, `.parallel.only` | `describe`, `context` y `.only`, `.skip` |
  | Hook | `test.beforeEach`, `test.afterEach`, `test.beforeAll`, `test.afterAll` | `before`, `after`, `beforeEach`, `afterEach` |
  | Step | `test.step`, `test.step.skip` | — |

  - Las declaraciones que empiezan por `test` siguen la sintaxis de Playwright; el resto, la de Mocha.
  - Los modificadores son las partes del nombre `only`, `skip`, `fixme`, `fail`, `serial` y `parallel`. Qué modificadores reporta E2E010 lo decide la regla: solo `only`.
  - Un test y un step necesitan título: `test.skip()`, `test.skip(isMobile, "reason")` y `test.skip(({ browserName }) => ...)` son anotaciones, no tests.
  - El título es el primer argumento cuando hay más de uno; la función es el último. Por eso `test.step(title, body, { box: true })` no se reconoce como step; sus nodos siguen perteneciendo al test que lo contiene.
  - Quedan fuera `specify`, `xit` y `xdescribe`.
- **`titlePath`:** los títulos de los describes que contienen el test y el suyo, unidos con `" › "` (sección 9.3), como los construye cada runner.
  - Un describe sin título no añade nivel; los steps y los hooks tampoco.
  - Un describe de Playwright titulado `""` no añade nivel, porque Playwright lo descarta de su `titlePath`. En Mocha/Cypress sí lo añade, como hace Mocha. Un test titulado `""` siempre añade su nivel.
  - Un nodo pertenece al test cuyo callback lo contiene, también dentro de un `test.step`. Un nodo en un hook, un helper o el nivel de módulo no tiene test.
  - **Títulos no estáticos:** un string literal o una plantilla sin `${}` son estáticos. Cualquier otro título se marca como no estático y su texto se reconstruye desde el AST, así que no depende de espacios, saltos de línea, comillas ni envoltorios de TypeScript:
    - Las partes de texto se escriben tal cual y el resto como `${código}`: `` `logs in as ${user.name}` `` da `logs in as ${user.name}`, y `"cart " + item` da `cart ${item}`.
    - Un `+` une texto solo si uno de sus lados es texto, como en JavaScript: `"Item " + (count + 1)` da `Item ${count + 1}`.
    - El código se reconstruye para identificadores, `this`, identificadores privados, literales (los números en su forma decimal: `1_000` da `1000`), miembros (también `?.`), llamadas, plantillas, operadores binarios y lógicos y spread. Cualquier otra expresión se escribe `…`, también dentro de otra: `${a ? b : c}` da `${…}`.
    - No se normaliza el contenido de los literales (sección 9.3).
- **Acciones (E2E005):** en Playwright, una llamada a `click`, `fill`, `goto`, `press`, `check` o `selectOption` sobre cualquier objeto que no sea una cadena de `cy`. En Cypress, cada llamada de una cadena que empieza en `cy`, salvo `.should()` y `.and()`: `cy.get("a").click()` son dos acciones. Sin información de tipos, `$el.click()` dentro de un `.then()` de Cypress cuenta como acción de la lista de Playwright.
- **Assertions (E2E006):**
  - `expect(...)`, `expect.soft(...)` y `expect.poll(...)` cuentan una vez, sin importar los matchers que sigan;
  - cada `.should()` y `.and()` encadenado;
  - una llamada cuyo nombre (el identificador, o la propiedad en `loginPage.verifyLoggedIn()`) encaja con `assertFunctionNames`. El patrón encaja con el nombre completo y distingue mayúsculas; `*` encaja con cualquier secuencia, también vacía, y es el único comodín.

  Los helpers que contienen assertions no se siguen aquí: los del mismo archivo los resuelve E2E006 y los de otros archivos, E2E006b.
- **Locators:** `locator()` y `$()` sobre cualquier objeto, `getBy*` (el prefijo seguido de una mayúscula), y `cy.get()` y `cy.xpath()` (del plugin cypress-xpath, decidido en #54) en una cadena de `cy`. `.nth()`, `.first()` y `.last()` son refinamientos, y `.eq()` también en una cadena de `cy` (decidido en #55); `.nth()` y `.eq()` llevan índice; su locator base es la consulta más cercana de la misma cadena, aunque haya otras llamadas o propiedades en medio, como `.filter()`. Un `getByRole` con la opción `name` se marca como tal, para E2E004.
- **Selectores (E2E002, E2E003, E2E007 y nivel de §14.1):** solo se analiza el texto de un selector que es un string literal o una plantilla sin `${}`; cualquier otro argumento es desconocido. El texto se recorta y sus espacios fuera de comillas se colapsan antes de analizarlo. Un selector de más de 2048 caracteres (`SELECTOR_MAX_LENGTH`), medido tras colapsar sus espacios, también es desconocido: el tokenizador de parsel-js crece más rápido que lineal con muchas cadenas o paréntesis, y un selector real no pasa de unos cientos de caracteres.
  - **XPath:** el texto que empieza por `xpath=`, `/`, `(` o `..`, como lo lee Playwright, y siempre el de `cy.xpath()` (ver E2E003 más abajo). Un predicado es posicional si su contenido es un entero (`[2]`) o empieza por `last()` o `position()`; el texto entre comillas no cuenta, así que `//a[@title='[2]']` no es posicional. La ruta es absoluta si empieza por `/` sin `//` (`/html/body/div`). `//button[@data-testid='x']` no es posicional. Un `@` sin nombre (`@*`) no cuenta como atributo, y los atributos de test id se reconocen sin distinguir mayúsculas. Una cadena de Playwright con `>>` fuera de comillas (`//a >> nth=1`) es desconocida.
  - **CSS:** el resto, con un prefijo `css=` opcional, analizado con el tokenizador de parsel-js. No se usa su `parse`, que anida el árbol con un coste cuadrático en el número de combinadores. Es desconocido lo que no tokeniza o no forma una lista de selectores: otros motores de Playwright (`text=`, `role=`, `internal:`), cadenas con `>>`, alias de Cypress (`@user`) y el texto vacío.
  - De cada selector complejo de una lista se reconocen las pseudoclases `:nth-child` y `:nth-of-type`, los combinadores (en una lista cuenta el selector con más), los tipos, los atributos, los ids y las clases. No se analizan los argumentos de las pseudoclases, como el `li` de `:has(li)`.
  - **Ids con secuencias numéricas:** 3 o más dígitos seguidos (`#ember123`, `#react-select-456-input`; no `#step2`).
  - **Clases generadas:** `css-` seguido de un hash con al menos un dígito (`css-1a2b3c`, no `css-grid`), `sc-` con cualquier sufijo y `jsx-` seguido de dígitos (`jsx-123456`, no `jsx-wrapper`).
  - **Normalización (E2E007):** el CSS se vuelve a escribir desde sus tokens, sin el prefijo `css=` (`css=a` y `a` son el mismo selector), con un espacio a cada lado de los combinadores y tras cada coma, los valores de atributo entre comillas dobles y los nombres de tipo y de atributo en minúsculas. Clases, ids y valores conservan sus mayúsculas y nada se reordena: `.a.b` y `.b.a` siguen siendo distintos. El XPath y los selectores desconocidos solo se recortan y colapsan. La normalización es idempotente. Se dejan como están escritos los atributos con namespace o con escapes (`[a\:b=x]`), los valores entre comillas simples que contienen una comilla doble, los tipos con namespace y las pseudoclases con sus argumentos. Los tipos pasan a minúsculas aunque en SVG distingan mayúsculas (`linearGradient`). El XPath pierde su prefijo `xpath=`, como el CSS el suyo, si lo que queda sigue leyéndose como XPath (`xpath= //a` da `//a`; `xpath=A` se queda igual). Las comillas no reconocen escapes con `\`, así que en `[a="x\"  y"]` los espacios tras la comilla escapada se colapsan.
  - El análisis y la normalización nunca lanzan y, con el tope de longitud, tardan un tiempo lineal en la longitud del texto.
  - Los patrones viven en `defaults.ts`. Las formas de los ids, las clases, la normalización y el tope de longitud se decidieron en #50.
  - **E2E002:** un hallazgo por selector, con el primer motivo en este orden: pseudoclase posicional, combinadores (≥ `depth`), clase generada, id numérico. En un archivo de `pageObjectDirs`, el mismo selector normalizado se reporta solo en su primera aparición del archivo; fuera, en cada una. Un `eslint-disable` sobre la primera aparición oculta también las siguientes de ese archivo. Decidido en #53.
  - **E2E003:** el texto de `cy.xpath()` siempre es XPath, aunque no empiece por `/`, `(` o `..`: se lee como `xpath=` + texto, también para la clasificación de §14.1 y la normalización. Un hallazgo por selector, con el primer motivo en el orden de §11.3: predicado posicional y después ruta absoluta. `cy.get("//tr[2]")` no se reporta, porque `cy.get()` lee CSS, aunque la clasificación de §14.1 le dé nivel 1. Decidido en #54.
  - **E2E004:** `.nth(n)` y `.eq(n)` se reportan cuando `n` es un literal numérico entero ≥ `minIndex` (por defecto 1), tenga o no locator base reconocido (`items.nth(2)` se reporta), salvo si la base es un `getByRole` con `name`. Un índice no literal o no entero (`.nth(i)`, `.nth(1.5)`) no se reporta. Un índice negativo (`.nth(-1)`, `.eq(-2)`) cuenta desde el final y se trata como `.last()`, sin depender de `minIndex`. `.first()`, `.last()` y el índice negativo se reportan cuando la base existe y no es única: solo son únicas un `getByRole` con `name` y un `getByTestId`; cualquier `locator()`, `$()`, otro `getBy*`, `cy.get()` o `cy.xpath()` no lo es, y sin base reconocida (`items.first()`) no se reporta. Decidido en #55.
- **Esperas fijas (E2E001):** `waitForTimeout(n)` sobre cualquier objeto, `.wait` con un número literal en una cadena de `cy` (`cy.wait(500)`, también `cy.get("a").wait(500)`), y `new Promise(r => setTimeout(r, n))` cuando la llamada a `setTimeout` es todo el cuerpo del executor y recibe su primer parámetro. No cuentan `cy.wait("@alias")`, `cy.wait(delay)` (el tipo de `delay` no se conoce sin información de tipos), `window.setTimeout`, `return setTimeout(...)` ni `setTimeout(() => r(), n)`. E2E001 reporta `waitForTimeout` y `cy.wait(n)` en cualquier sitio (también hooks, helpers y Page Objects) y la promesa solo cuando está esperada con `await`, a través de `as`, `!`, `satisfies` y `?.`, dentro de un test. Su sugerencia editable reemplaza `X.waitForTimeout(n)` por `expect(X.getByRole("TODO")).toBeVisible()`, con el receptor sin sus `as` ni paréntesis (sin sugerencia si no es un nombre, `this` o una cadena de miembros), `cy.wait(n)` por `cy.get("TODO").should("be.visible")` y un `.wait(n)` encadenado por `.should("be.visible")`; la promesa no tiene sugerencia, porque no se conoce su receptor. Decidido en #52.
- **E2E005:** cuenta las acciones de cada test (las de sus `test.step` incluidas) y las líneas físicas de su callback, de la primera a la última, con líneas en blanco y comentarios (`test("t", async () => {` en la línea 1 y `});` en la 151 son 151 líneas). Se reporta con más de `maxActions` acciones (entero ≥ 0, por defecto 25) o más de `maxLines` líneas (entero ≥ 1, por defecto 150): 25 acciones y 150 líneas no se reportan. Un solo hallazgo por test aunque supere los dos límites, sin autofix ni sugerencia, sobre la cabecera del callback (del inicio del callback al inicio de su cuerpo): es un nodo dentro del test, así que el `titlePath` del fingerprint (§11.5) incluye el título del test. Los helpers no se siguen, pero se cuenta lo escrito en el callback: las acciones de una función local definida dentro del test cuentan para él. En un test anidado en otro, el más interno se queda sus acciones y las líneas del externo incluyen las del interno. Un hook o un describe declarado dentro del callback de un test (código que los runners no admiten) no tiene test propio: sus acciones suman al test exterior. Toda llamada de una cadena `cy` salvo `.should()` y `.and()` es una acción, también `cy.then`, `cy.wrap`, `cy.log`, `cy.its` y `cy.wait("@alias")`, por la lectura literal de "Acciones (E2E005)". Si la cabecera del callback empieza en otra línea que `test(`, las líneas del título no cuentan. Decidido en #57.
- **E2E006:** se reporta un test con al menos una acción y menos de `minAssertions` assertions (entero ≥ 1, por defecto 1). Un solo hallazgo por test, sin autofix ni sugerencia, sobre la cabecera del callback, como E2E005. Decidido en #58.
  - **Qué cuenta:** solo las acciones y assertions escritas en el test, como en E2E005: las de sus `test.step` y sus funciones locales cuentan, las de hooks, helpers y el nivel de módulo no. En un test anidado, el más interno se queda las suyas. Una llamada que es acción y assertion a la vez (`cy.contains()` con `assertFunctionNames: ["contains"]`) cuenta en los dos. `cy.contains()` y `cy.get()` son acciones, no assertions, aunque Cypress espere a que el elemento exista: es un falso positivo conocido, que se evita con `assertFunctionNames`.
  - **Helpers del mismo archivo:** una llamada cuyo callee es un identificador que el scope de ESLint resuelve a una `function f` o a una variable (`Identifier`, en cualquier scope) cuyo `init`, sin envoltorios de TypeScript, es una función. Solo cuenta el `init`; las reasignaciones se ignoran. Un nombre con varias definiciones (`var f` redeclarada) no se resuelve, salvo las firmas de sobrecarga de TypeScript, que no tienen cuerpo: cuenta la implementación. Una función declarada dentro del test es código del test: sus assertions ya cuentan y llamarla no suma otra. Si el cuerpo del helper contiene una assertion (también dentro de una función anidada en él), cada llamada cuenta como una assertion, tenga las que tenga. Un helper que solo llama a otro helper con assertions no cuenta: es el segundo nivel. Los métodos de clases y objetos del archivo no se resuelven.
  - **Helpers importados:** un test que llama a un helper importado no se reporta; lo decide E2E006b, que usa esta misma definición. Una llamada que no es acción, assertion ni declaración llama a un helper importado si la raíz de su cadena (el callee sin sus miembros ni llamadas, sin envoltorios) es:
    - un identificador ligado a un `import` de cualquier módulo, también paquetes y `node:`, salvo los de §11.3.1 "Framework" (exactos o subpath);
    - una variable (`Identifier`, en cualquier scope) cuyo `init`, sin envoltorios, es `new X(...)` con `X`, o la raíz de su cadena, ligado a un import así (un Page Object); solo cuenta el `init`;
    - directamente `new X(...)` con el mismo criterio (`new LoginPage(page).open()`).

    No son helpers importados: una raíz que es un nombre de declaración (`test`, `it`, `describe`, `context`, los hooks) o `expect`, aunque venga de un archivo de fixtures (`test.slow()`, `expect.configure()`); una variable declarada sin `init` y asignada en un hook; una variable cuyo `init` no es `new X(...)`, como `const login = await LoginPage.create(page)` declarada fuera del test (dentro del test, la propia llamada `LoginPage.create()` ya es una llamada a un helper importado); una desestructuración (`const { a } = new X()`), y los métodos de un fixture recibido por parámetro (`async ({ loginPage })`). Esos tests se reportan si no tienen assertions; `assertFunctionNames` es la salida.
- **E2E009:** se reporta un `expect(…)` o `expect.soft(…)` cuyo primer argumento es `await x.isVisible()`, `await x.textContent()` o `await x.count()`, con o sin argumentos en la consulta y con cualquier matcher o ninguno. No cuentan `expect.poll`, la consulta sin `await` (`expect(x.isVisible())`), otros métodos (`innerText`, `inputValue`, `getAttribute`) ni un valor guardado antes en una variable; en Cypress no hay `await` sobre comandos y `.should()` ya reintenta. Reemplazos, que conservan `.not`, `expect.soft` y el segundo argumento de `expect`, y añaden `await` si la llamada no lo tiene:

  | Consulta | Matcher | Reemplazo |
  | --- | --- | --- |
  | `x.isVisible()` | `toBe(true)`, `toEqual(true)`, `toBeTruthy()` | `toBeVisible()` |
  | `x.isVisible()` | `toBe(false)`, `toEqual(false)`, `toBeFalsy()` | `toBeHidden()` |
  | `x.count()` | `toBe(n)`, `toEqual(n)` | `toHaveCount(n)` |
  | `x.textContent()` | `toBe(s)`, `toEqual(s)` | `toHaveText(s)` |
  | `x.textContent()` | `toContain(s)` | `toContainText(s)` |
  | `x.textContent()` | `toMatch(re)` | `toHaveText(re)` |

  - **Autofix:** solo en las filas de `isVisible` y `count`, y solo si el receptor `x`, sin envoltorios, es una consulta de Playwright distinta de `$()` (que da un ElementHandle), es decir `locator()` o `getBy*`, o un refinamiento (`.nth()`, `.first()`, `.last()`) cuyo locator base es una consulta así.
  - **Sugerencia:** en las filas de `textContent`, porque `toHaveText` normaliza los espacios y `textContent()` puede ser `null`, y en las de `isVisible` y `count` con cualquier otro receptor (un identificador, `page.$("a")`, `items.first()`, `cy.get("a").first()`, `page.locator("a").filter(…)`).
  - **Solo el hallazgo:** con otro matcher o ninguno, con argumentos en la consulta (`page.isVisible("#a")`), con un número de argumentos del matcher distinto del de su fila, con un argumento que no es el literal de la fila (`toBe(1)` o `toBe(shown)` sobre `isVisible()`), con un literal que no es un número en la fila de `count` (`toBe("3")`, `toBe(null)`, `toEqual({})`) o con comentarios en el código que se reemplaza.
  - Decidido en #56.
- **E2E012:** se analiza cada string literal y cada plantilla sin `${}` del archivo, esté o no dentro de un test y sea cual sea el framework. Cada literal da como mucho un hallazgo, sin autofix ni sugerencia, sobre el propio literal. Se evalúa en este orden:
  1. **Valores ficticios:** un literal que contiene, sin distinguir mayúsculas, `test`, `example`, `dummy`, `fake`, `mock`, `sample`, `placeholder` o `changeme` no se reporta nunca, tampoco por patrón: así la clave de ejemplo de la documentación de AWS, que acaba en `EXAMPLE`, no se reporta. El otro criterio es la entropía: `"password123"` (3.28 bits/char) y `"test"` (1.5) no llegan al umbral. Un texto de n caracteres tiene como mucho log2(n) bits/char, así que un valor de menos de 12 caracteres nunca llega a 3.5 (log2(11) = 3.46).
  2. **Patrones:** `jwt`, `aws-key`, `gcp-key` y `azure-key` de la redacción (20-security-privacy.md §28.1), en cualquier literal, tenga nombre o no. No se usa `bearer`, que encaja con "bearer" seguido de cualquier palabra, como en el título `"rejects bearer tokens"`. El mensaje nombra el tipo de patrón.
  3. **Por nombre:** un literal con entropía de Shannon ≥ 3.5 bits/char (sobre los code points distintos del texto) cuyo nombre encaja con un fragmento, comparado como en la redacción (§28.1: minúsculas y sin nada que no sea letra o número). Los fragmentos son los `bodyFields` por defecto de la redacción sin `cardnumber` ni `cvv` (solo dígitos: log2(10) = 3.32), más `authorization`: `password`, `passwd`, `secret`, `token`, `apikey`, `credential`, `privatekey`, `sessionid` y `authorization`. El mensaje nombra el identificador.
  - **El nombre de un literal**, pasando por encima de los envoltorios de TypeScript, es: el identificador de una declaración de variable (`const token = "…"`); el lado izquierdo de una asignación, sea un identificador o la propiedad de un miembro (`this.apiKey = "…"`); la clave de una propiedad de objeto o de clase que no sea abreviada (`{ password: "…" }`, `private secret = "…"`; identificador, identificador privado o string literal); el parámetro de un valor por defecto (`function login(password = "…")`, `const { token = "…" } = …`). En un argumento de una llamada, el nombre es el argumento anterior si es un string literal que no encaja con ningún patrón y tiene entropía < 3.5 (`localStorage.setItem("token", "…")`, `page.fill("#password", "…")`); si no lo hay, el nombre de la función llamada (`setApiKey("…")`). Si el argumento anterior parece un secreto, el literal se queda sin nombre, para que el mensaje no lo copie. En cualquier otro sitio, el literal no tiene nombre y solo cuentan los patrones. Detalles: cuenta cualquier operador de asignación (`token += "…"`); una clave calculada cuenta si es un string (`{ ["token"]: "…" }`, `o["token"] = "…"`); con un alias, el nombre es el del alias (`const { apiKey: k = "…" }` da `k`); un argumento anterior que no es un string literal no impide usar el nombre de la función (`setToken(user, "…")` da `setToken`); los argumentos de `new X(…)` no tienen nombre; si un literal encaja con varios patrones, el mensaje nombra el primero en el orden de §28.1.
  - Ni el mensaje ni sus datos contienen el valor.
  - Falsos positivos aceptados (confianza `medium`): URLs en nombres como `tokenUrl` o `authorizationUrl`. Falsos negativos aceptados: plantillas con `${}` y valores escritos en un campo localizado por selector, como `cy.get("#password").type("…")` o `getByLabel("Password").fill("…")`.
  - Decidido en #59.

### 11.4 Reglas cross-file

ESLint analiza archivo por archivo. El CLI construye un **índice de la suite** (tests, locators normalizados, helpers, fixtures, imports) usando el parser de typescript-eslint, y resuelve las referencias entre archivos con la resolución de módulos de TypeScript (ADR-0030).

| Código | Regla | Detección | Umbral por defecto |
|---|---|---|---|
| E2E006b | Assertions insuficientes (resolución completa) | Igual que E2E006, resolviendo helpers importados hasta 2 niveles | — |
| E2E007 | Selector repetido | Mismo selector normalizado en ≥ N archivos fuera de `pageObjectDirs` | 3 archivos |
| E2E008 | Dependencia entre tests | `describe.serial` / `mode: "serial"`; variables de módulo asignadas en un test y leídas en otro; archivos escritos por un test y leídos por otro | — |
| E2E011 | Código de test sin usar | Fixtures, helpers o miembros de Page Objects exportados sin referencias | — |
| E2E013 | Tests casi duplicados | Secuencia de acciones normalizada (acción + tipo de selector) comparada con shingles de 3 y similitud de Jaccard | ≥ 0.9 |

**E2E007, selector repetido.** Decidido en #72:

- Hay un hallazgo por cada uso del selector fuera de `pageObjectDirs`, en la consulta que lo usa. Para el umbral cuentan archivos distintos, no usos: dos usos en un archivo son un archivo. Los de `pageObjectDirs` ni cuentan ni se reportan.
- Cuentan los selectores de `locator()`, `$()`, `cy.get()` y `cy.xpath()`, ya normalizados (§11.3.1); el mismo texto con métodos distintos es el mismo selector. No cuentan los `getBy*`, cuyo argumento no es un selector, ni un selector que no es literal.
- Un alias de Cypress (`cy.get("@user")`) no cuenta, aunque §11.3.1 lo lea como selector desconocido: nombra un valor del test, no un elemento de la página. Los demás desconocidos (`text=Pay`) y los genéricos (`body`) sí cuentan.
- El umbral es `minFiles`, un entero con mínimo 2: con 1, todo selector sería repetido.
- El mensaje es `This selector is repeated in <n> files outside Page Objects (<minFiles> or more are reported), so a change to the page means editing all of them. Move it to a Page Object or a shared helper.` No lleva el texto del selector, que no tiene tope de longitud y podría contener un secreto: el analizador no conoce el `redact` de la config.

**Índice por archivo (`FileIndex`):** `extractFileIndex(ast, source, options)` de `@atium/suite-index` extrae de cada archivo lo que necesitan las reglas cross-file. Es pura: recibe el AST de typescript-eslint con el `parent` de cada nodo (como lo deja ESLint), no lo modifica, no lanza y da el mismo índice para la misma fuente y opciones. Usa los helpers de §11.3.1, así que reconoce por nombres, sin información de tipos. Las opciones son los `settings.atium` del archivo que cambian el índice: `framework`, `assertFunctionNames` e `i18n`; `pageObjectDirs` depende de la ruta y lo aplica quien construye el índice. El esquema Zod `FileIndexSchema` es interno y lleva `schemaVersion`, que cambia con cada cambio de forma porque el índice se cachea; la versión 1 es la forma al cerrar #69 y la 2 añade `helperCalls` (#70); el versionado empieza con la caché. Posiciones con línea y columna desde 1, como `Finding.location`.

- `framework`: el configurado o el que revelan los imports; `null` si no se conoce.
- `tests`, en orden de fuente:
  - `titlePath`, `fullTitle`, `isStatic` y el rango de la llamada que lo declara;
  - `actions`: la secuencia normalizada de E2E013, cada acción con su nombre y el nivel de §14.1 de la consulta de locator más cercana de su cadena, incluida ella misma (`cy.get("a")` es acción y locator). El nivel es `null` si la cadena no tiene consulta, como en `page.goto()` o en una acción sobre una variable (`submit.click()`);
  - `assertions`, con su tipo, su nombre y su posición;
  - `calls`: el nombre con puntos (`login`, `loginPage.open`) de las demás llamadas, sin acciones, assertions, locators ni declaraciones, una vez cada uno en orden de primera aparición. Las de un `test.step` cuentan para su test.
  - `moduleReads` y `moduleWrites`: los nombres de las variables de módulo declaradas con `let` o `var` que el test lee o asigna (E2E008), ordenados y sin repetir. Las referencias se resuelven con el análisis de ámbitos de typescript-eslint, así que una variable local con el mismo nombre no cuenta. Asignar una propiedad (`state.id = 1`) es una lectura de la variable, no una escritura, y un `const` no cuenta;
  - `fileReads` y `fileWrites`: las rutas de los archivos que el test lee o escribe (E2E008), ordenadas y sin repetir. Cuentan las llamadas a `writeFile`, `writeFileSync`, `appendFile` y `appendFileSync` (escritura) y a `readFile` y `readFileSync` (lectura), sobre cualquier objeto o sin él, cuyo primer argumento es un string literal o una plantilla sin `${}`. La lista vive en `defaults.ts` de `suite-index`; v1-34 la amplía (por ejemplo, `storageState` o `screenshot`).
- `locators`: cada consulta del archivo, también fuera de los tests (hooks, helpers, Page Objects), con su método, framework, selector (`null` si el argumento no es literal), nivel de §14.1, posición, texto de la llamada (`code`, para el fingerprint de §11.5) y el `titlePath` del test que la contiene (`null` fuera de los tests). El selector de `locator()`, `$()`, `cy.get()` y `cy.xpath()` se normaliza como en E2E007 (§11.3.1); el argumento de un `getBy*` es un rol, un texto o un test id, no un selector, y queda como está escrito (normalizarlo como CSS pondría en minúsculas `getByText("Welcome")`).

- `describes`: cada describe del archivo, en orden de fuente, con su `titlePath` (con las reglas de §11.3.1: un describe sin título o un describe de Playwright titulado `""` no añade nivel, así que lleva el de su padre) y su rango. El `titlePath` del fingerprint (§11.5) de una posición del archivo es el del test más interno que la contiene; si no hay ninguno, el del describe más interno que la contiene, y si tampoco, `[]`. Así lo calculan las reglas cross-file, con `titlePathAt` de `@atium/suite-index`, y `atium lint` con los mensajes de ESLint (v1-37). Decidido en #62 (D2).
- `helpers`: las funciones de nivel de módulo (`function f() {}` y `const f = () => {}` o `function` como valor) y los miembros de las clases de nivel de módulo, como los Page Objects (métodos y propiedades cuyo valor es una función; no el constructor, los getters, los setters ni los miembros con nombre calculado o privado), con su nombre, la clase (`null` para una función), si se exporta (con la declaración, `export { … }` o `export default`; un miembro, si se exporta su clase), su rango, el número de assertions de su cuerpo y sus `calls`, con las mismas reglas que en los tests.
- `fixtures`: las claves del objeto literal de `X.extend({ … })` sobre cualquier objeto (`base.extend` de Playwright), con su nombre y su posición.
- `imports`: cada declaración `import`, con el módulo, si es solo de tipos y sus enlaces: el nombre importado (`default` para el import por defecto y `*` para el de espacio de nombres), el nombre local, que difiere con un alias (`import { a as b }`), y si es solo de tipos.
- `exports`: el nombre exportado, el local (`null` en `export * from`), el módulo de origen (`null` si no es un re-export) y si es solo de tipos, para cada declaración exportada, cada `export { a as b }`, `export default` (nombre `default`) y cada `export * from` (nombre `*`, o el del espacio de nombres en `export * as ns from`). De una variable exportada solo cuentan los identificadores simples, no los patrones de desestructuración.

- `helperCalls` (versión 2, #70): las llamadas a helpers de todo el archivo, también de hooks y fixtures, en orden de fuente (en una cadena, primero la interior) y sin quitar las repetidas. Usan la clasificación de E2E006 (§11.3.1, `helperTargetOf` de `@atium/eslint-plugin/syntax`), con los nombres resueltos por ámbitos, y guardan el nombre de nivel de módulo al que van (`target`) y lo que se llama sobre él (`member`):

  | Forma | `target` | `member` |
  | --- | --- | --- |
  | `login()`, con `login` importado o función de nivel de módulo | `login` | `null` |
  | `ns.login()`, `LoginPage.create()`, con la raíz importada o una clase de nivel de módulo | `ns`, `LoginPage` | `login`, `create` |
  | `p.open()`, con `p` una variable de cualquier ámbito cuyo `init` es `new X(...)`, y `X` importada (también `pages.X`) o clase de nivel de módulo | `X` | `open` |
  | `new X(...).open()`, con el mismo criterio | `X` | `open` |
  | `this.open()` en un miembro de una clase de nivel de módulo; una función flecha no cambia `this` | la clase | `open` |
  | `this.header.open()`, con `header = new X(...)` como propiedad de la clase o `this.header = new X(...)` en una sentencia directa de su constructor; cuenta el primer `new X(...)` | `X` | `open` |
  | Un miembro calculado (`helpers[name]()`) o una llamada encadenada (`f().g()`) sobre una de las raíces anteriores | `null` | `null` |
  | `f()`, con `f` una función declarada fuera de un test, helper o hook pero no a nivel de módulo, como en un describe | `null` | `null` |

  - `target: null` es un helper que los nombres no permiten identificar. Las propiedades encadenadas se unen con puntos: `p.header.open()` da `member: "header.open"`. Los miembros privados conservan su `#`: `this.#close()` da `#close`.
  - `kind` es `action` o `assertion` si la llamada lo es según §11.3.1 (`loginPage.goto()`, `cart.verifyTotal()` con `assertFunctionNames: ["verify*"]`), y solo entra si tiene `target`; E2E011 la necesita como referencia. En los demás casos, también en los locators (`login.locator("#a")`), es `helper`. E2E006b solo sigue las `helper`.
  - `test` y `helper` son las posiciones en `tests` y `helpers` del test más interno cuyo callback contiene la llamada y del helper cuyo cuerpo la contiene, o `null`. `titleFor` en `test(titleFor("x"), …)` no está en el callback, así que no es del test.
  - No entran las declaraciones, lo que §11.3.1 excluye de los helpers importados (raíces como `test` o `expect`, módulos de los frameworks, fixtures y parámetros, variables sin `init` o con otro valor, desestructuraciones), un nombre con varias definiciones (salvo las sobrecargas, §11.3.1), `this.page.goto()` si `page` no es un `new X(...)`, ni la llamada a una función declarada dentro de un test, un helper, un hook o un fixture, que es código suyo. Un callback sin nombre, como el de `forEach` en un describe, no es un helper.
  - Los métodos de las clases del propio archivo son una ampliación del índice: E2E006 no los sigue.

Quedan fuera del índice, y los añade la tarea que los necesite con una nueva versión: el modo `serial` de los describes, los fixtures que usa cada test, las lecturas y escrituras en los hooks, `require()` e `import()` dinámico. Decidido en #69.

**Índice de la suite (`SuiteIndex`):** `buildSuiteIndex({ root, include, exclude, settingsOf, logger, signal })` de `@atium/suite-index` busca los archivos, los lee, los parsea y reúne sus `FileIndex`, ordenados por ruta. La ruta es POSIX y relativa a la raíz. El resultado no depende del orden en que aparecen los archivos en disco. Decidido en #70:

- **Archivos:** los de `include` menos los de `exclude`, rutas o globs relativos a la raíz; un directorio cubre todo su contenido, también los nombres que empiezan por punto. Solo cuentan las extensiones que TypeScript reconoce como código (`.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs` y `.cjs`). Siempre se excluyen `**/node_modules/**` y `.git/**`, los `ignores` por defecto de ESLint, para analizar los mismos archivos que las reglas (§11.10).
- **Ajustes:** `settingsOf(ruta)` da los `settings.atium` de cada archivo, también de forma asíncrona. Con `undefined`, el archivo queda fuera del índice sin leerlo y sin aviso: es lo que responde ESLint para un archivo ignorado. Con `pageObjectDirs`, el archivo lleva `isPageObject`, con las reglas de §11.1 y los globs relativos a la raíz; si `settingsOf` no los da, ningún archivo es Page Object. No forma parte del `FileIndex`, porque depende de la ruta (#72).
- **Raíz y symlinks:** nunca se lee un archivo cuya ruta real quede fuera de la raíz, llegue por un glob (`../x`) o a través de un symlink; un solo aviso da cuántos son y un ejemplo. Un archivo al que se llega por dos rutas cuenta una vez, con su ruta real. Los symlinks que aparecen al recorrer un directorio se omiten sin aviso. Límites conocidos, que v1-38 debe tener en cuenta: un `include` que nombra directamente un symlink (`tests`, si es un enlace) no aporta archivos, aunque apunte dentro de la raíz; ESLint sí entra en él. Un glob que entra por un symlink (`link/**/*.ts`) se compara con `exclude` por la ruta del enlace, no por la real. Los patrones son POSIX: `\` escapa, así que una ruta de Windows o con `[`, `(` o `{` literales hay que escaparla antes. Un directorio sin permiso de lectura se omite sin aviso.
- **Tamaño:** un archivo de más de **1 MiB** (`MAX_INDEXED_FILE_BYTES`, 1.048.576 bytes) se omite con un aviso, sin leerlo: es código generado o un bundle, no un test. Límite decidido por la persona en #70.
- **Errores:** un archivo que no se puede leer o parsear se omite con un aviso que lleva su ruta y el error, y no detiene el índice. La construcción solo falla si la raíz no existe, si se cancela con `signal` o si `settingsOf` lanza.
- **Sin `tsconfig`:** el índice se construye igual, porque cada `FileIndex` sale solo de la sintaxis. Solo faltan los alias de rutas.

**Resolución entre archivos (`resolveSuite`):** `buildSuiteIndex` completa cada archivo del `SuiteIndex` con lo que solo se sabe mirando los demás. Es pura: sale de los `FileIndex`, sin el checker de TypeScript, y no depende del orden de los archivos. Decidido en #70:

- **Módulos:** un import relativo se resuelve con `ts.resolveModuleName` y la resolución `Bundler` (extensiones omitidas, `./login.js` → `login.ts`, directorios con `index`). Un `.d.ts` nunca es el destino, porque no tiene código: en `login.js` con `login.d.ts` al lado, cuenta el `.js`. Un alias (`paths` o `baseUrl`) se resuelve con las opciones del `tsconfig.json` que cubre al archivo que importa. Solo cuentan los archivos del índice: un import a un paquete, a un archivo de fuera de la raíz o a uno excluido queda sin resolver. Los módulos se buscan en el índice y no en el disco, así que un import que pasa por un symlink tampoco se resuelve.
- **De un nombre a su definición:** se siguen los imports (con nombre, por defecto, con alias y `import * as ns`) y los re-exports (`export { a as b } from`, `export * from`, que no incluye `default`, `export * as ns from`, y un import que se exporta después) hasta la función o la clase. Un ciclo de re-exports queda sin resolver. Si dos `export *` dan el mismo nombre, cuenta el primero.
- **Opciones del `tsconfig`:** salen de la API de configuración de TypeScript, que lee los archivos de configuración y no el código (ADR-0030).
  - Un `tsconfig` cubre los archivos que TypeScript obtiene de sus `files`, `include` y `exclude`, no los que solo se alcanzan por un import. Cada archivo usa el `tsconfig.json` más cercano, en su directorio o por encima, aunque esté fuera de la raíz. Si ese no lo cubre, no se sigue subiendo: se buscan sus `references` en el orden escrito y en profundidad: cada una antes que la siguiente, con las suyas incluidas. Una referencia circular o a un archivo que no existe se ignora sin aviso. Un `jsconfig.json` solo no basta.
  - Un archivo que ninguno cubre, como un `.js` sin `allowJs`, solo resuelve rutas relativas, sin aviso.
  - De un `tsconfig` con errores (JSON inválido, un `extends` circular o que no existe, un patrón de `paths` que no es una lista de textos) se usa lo que se entiende, sin ese patrón, con un aviso por cada `tsconfig` que cubre algún archivo. Uno que existe y no se puede leer o procesar no cubre nada y da un aviso; una configuración de más de 1 MiB o que no es un archivo normal no se lee, y si es la base de un `extends`, solo faltan sus opciones. El aviso lleva la ruta relativa a la raíz.
  - Las demás opciones que cambian la resolución, como `rootDirs`, también cuentan, salvo `moduleResolution`: siempre es `Bundler`.
- **`calls`:** cada entrada de `helperCalls` con el helper de `helpers` al que llega, o `null` si no se pudo resolver. Son desconocidos: un `target` nulo, un paquete externo, un miembro que no está en `helpers` (privado, heredado o de una propiedad: `p.header.open()` llamado desde un test) y un export que no es una función ni una clase con nombre, como una instancia (`export default new LoginPage()`).
- **`tests`:** cada test con los helpers a los que llega siguiendo solo las llamadas `helper`, hasta **2 niveles** (`HELPER_LEVELS`). Un helper que llama el test es de nivel 1, sea del mismo archivo o importado (§11.3.1); uno que llama ese helper, de nivel 2. Un re-export no suma. Cada helper aparece una vez, con su nivel menor. `hasUnknownCalls` indica que el test o uno de sus helpers de nivel 1 hace una llamada `helper` desconocida: separa "sin assertions" de "no se sabe".
- **`exports`:** cada export del archivo con sus referencias desde otros archivos. Un import cuenta (`import`) en cada export por el que pasa hasta la definición, y `import * as ns`, en todos los del módulo y los que hay detrás. Un re-export cuenta (`re-export`) solo en el export que reexporta, salvo que otro con el mismo nombre lo tape; `export * as ns from`, en todos los del módulo, con `default`. Importar y exportar después solo es un import. Cada import o re-export es una referencia, aunque el archivo repita. Los exports de un archivo con el mismo nombre (sobrecargas, o un valor y un tipo) comparten sus referencias. `typeOnly` dice si ese import o re-export es de tipos. Cómo tratar los barrels y los tipos lo decide E2E011.
- **Límites:** el índice no ve las llamadas sobre un fixture o un parámetro tipado, `p.header.open()` desde un test, un miembro usado sin llamarlo (`test.step("x", login.open)`) ni los miembros heredados, y no distingue un miembro estático de uno de instancia con el mismo nombre en la misma clase. Tampoco ve `import("./x")`, `require("./x")`, `import x = require("./x")` ni un archivo que la configuración usa por su ruta (`globalSetup`). Tampoco sigue un alias en un archivo que su `tsconfig` no cubre, o solo cubre a través de un directorio enlazado, ni los imports `#x` del campo `imports` de `package.json`. Por eso E2E011 no puede dar un miembro por no usado solo con `calls`, ni un export solo porque no tenga referencias.

**Caché:** resultados por archivo indexados por hash de contenido + hash de configuración de reglas, en `.atium/cache/`. Las reglas cross-file se recalculan solo para archivos afectados por un cambio en el índice.

### 11.5 Fingerprint de un hallazgo de lint

Para que el baseline sobreviva a cambios de líneas, el fingerprint no usa el número de línea:

```
sha1(ruleId | file | titlePath del test, o de los describes, que lo contiene | código del nodo normalizado | índice de ocurrencia)
```

El índice de ocurrencia distingue dos hallazgos idénticos dentro del mismo test.

Las partes se combinan con `fingerprintOf` (sección 22.3): se codifican con `JSON.stringify`, no se unen con un `|` literal, y el índice de ocurrencia se pasa como texto (`String(n)`). El `titlePath` se une con `" › "`, como en el `testId` (sección 9.3).

En el código: `lintFingerprint` y `lintFingerprints` (`packages/core/src/findings/lint-fingerprint.ts`), que reciben el `titlePath` y el código del nodo ya extraídos; extraerlos es de `atium lint` ([18-cli-config.md](18-cli-config.md) §26.1). Decidido en #62:

- **Código normalizado** (`normalizeNodeCode`): se quita todo el espacio en blanco (`\s`, incluido `\r\n`) y cada `'` pasa a `"`, para sobrevivir a la reindentación y al formato de Prettier. Los comentarios, los backticks y Unicode quedan como están. Dos literales que solo difieren en espacios o comillas (`".a .b"` y `".a.b"`) normalizan igual; la ocurrencia los separa.
- **`titlePath` fuera de un test** (hook, Page Object, helper): los títulos de los describes que contienen el nodo, con las reglas de la sección 11.3.1, y la lista vacía a nivel de módulo. Así, un hallazgo nuevo solo renumera las ocurrencias de su describe. Solo afecta al fingerprint: el nodo sigue sin pertenecer a ningún test (sección 11.3.1).
- **Ocurrencia** (`lintFingerprints`): los hallazgos con las mismas partes se numeran 0, 1, … por posición (línea y columna); en la misma posición, por orden de entrada.

### 11.6 Salidas

Consola, JSON, **SARIF 2.1.0** (anotaciones inline en PRs de GitHub) y Findings para el resto de la plataforma.

#### Reporter SARIF

`createSarifReporter` (`@atium/reporter-sarif`, `id` `"sarif"`) convierte el reporte ([13-score-baseline-reports.md](13-score-baseline-reports.md) §21.5) en SARIF 2.1.0, como texto JSON con sangría de 2 espacios y un salto de línea final. Decidido en #67:

- **Raíz:** `$schema` (`https://docs.oasis-open.org/sarif/sarif/v2.1.0/errata01/os/schemas/sarif-schema-2.1.0.json`), `version` `"2.1.0"` y `runs`, con un solo elemento: `tool`, `columnKind` `"utf16CodeUnits"` y `results`. Las claves van siempre en el orden en que aparecen en esta sección. Sin fechas ni GUID: el mismo reporte da los mismos bytes.
- **`tool.driver`:** `name` `"Atium"`, `version` (el `toolVersion` del reporte) y `rules`, con todos los descriptores en el orden del reporte: `id`, `name`, `shortDescription` (`{ text }`) y `helpUri` (`docsUrl`), que se omite si no hay `docsUrl`.
- **`results`**, en el orden del reporte: `ruleId`, `level`, `message` (`{ text }`), `locations`, `partialFingerprints` y `baselineState`, copiado sin convertir ([ADR-0027](../adr/0027-modelo-reporte-json.md)). Un `ruleId` sin descriptor es válido.
- **Severidad a `level`:**

  | Severidad | `level` |
  |---|---|
  | `error` | `error` |
  | `warning` | `warning` |
  | `info` | `note` |

- **`partialFingerprints`:** solo `findingFingerprint/v1`, con el `fingerprint` del Finding. No se escribe `primaryLocationLineHash`, el que usa GitHub.
- **Ubicación:** `locations` tiene un elemento, `{ physicalLocation }`, con `artifactLocation` (`uri` y `uriBaseId` `"%SRCROOT%"`, la raíz del repo) y `region`. `uri` es la ruta POSIX relativa con cada segmento codificado (`encodeURIComponent`); un sustituto UTF-16 suelto pasa antes a U+FFFD. `region` lleva `startLine` y, si el Finding tiene `column`, `startColumn`.
- **Sin `line`:** no hay `region`, así que el resultado apunta al archivo completo. `column` sin `line` se ignora.
- **Sin `location`:** el Finding se omite, porque GitHub exige una ubicación en cada resultado. El reporter JSON sí lo incluye.
- **Llaves:** `{` y `}` se duplican en `message.text` y en `shortDescription.text`, porque SARIF reserva `{0}` para los argumentos.
- **No salen en el SARIF:** `suggestion`, `evidence`, `owner`, `testId` y `skippedAnalyzers`.

### 11.7 Calidad de las reglas

- Cada reporte de falso positivo se registra con una etiqueta en el repositorio.
- Una regla con más de 10% de falsos positivos reportados sale de `recommended` hasta corregirse.

### 11.8 Catálogo de reglas

Nombres, severidades y presets decididos en [ADR-0023](../adr/0023-arquitectura-linter.md).

- **Identificadores:** el código (`E2E001`) es el identificador estable de la regla: va en `Finding.ruleId`, en SARIF, en el baseline, en el fingerprint (§11.5), en la URL de la documentación y en la constante `RULE_*` del código. El nombre de ESLint (`atium/no-hard-wait`) solo sirve para configurar la regla y desactivarla con `eslint-disable`. Las reglas cross-file no tienen nombre en ESLint.
- **Severidad:** la del Finding es la de esta tabla, sea cual sea el nivel que el usuario dé a la regla en ESLint. Los presets activan las reglas `error` como `"error"` en ESLint y las `warning` e `info` como `"warn"`. Una regla en `"off"` no produce Findings.
- **Título** (`shortDescription` del reporte), decidido en #77: E2E001 `Hard wait detected`, E2E002 `Fragile CSS selector`, E2E003 `Positional XPath`, E2E004 `Positional locator`, E2E005 `Test too large`, E2E006 `Insufficient assertions`, E2E009 `Assertion that is not web-first`, E2E010 `Forgotten .only` y E2E012 `Secrets in tests`. El nombre de la regla en el reporte es el de ESLint sin el prefijo `atium/`. Las reglas cross-file tienen título y nombre propios, decididos en la tarea de cada una: E2E007, `Repeated selector` y `repeated-selector` (#72).
- **Preset:** las reglas por archivo marcadas `recommended` entran en `atium/recommended`; todas entran en `atium/strict` (§11.1). Las reglas cross-file no son de ESLint: "activa" significa que `atium lint` la ejecuta salvo que `analyzers["lint-crossfile"].rules` la ponga en `"off"`, y "desactivada", que solo se ejecuta si la pone en `"on"` (§11.10). E2E011 y E2E013 vienen desactivadas porque son `info`, de confianza `medium` y las de más falsos positivos.
- **Categoría de E2E012:** `Finding.category` no tiene `security`; los secretos van en `maintainability` (§22.3).
- **En el código:** esta tabla fija los valores (ADR-0023 §3). Cada regla por archivo copia su fila en su `meta.docs` (`AtiumCatalogDocs`: `code`, `severity`, `category`, `confidence`, `source` y `recommended`, más `equivalents`, la regla externa equivalente por framework, si la hay: es la tabla de equivalencias de §11.1 en código, decidida en #60), y un test del plugin comprueba que cada regla registrada coincide con su fila. Decidido en #51.

| Código | Nombre en ESLint | Severidad | Categoría | Confianza | Fuente | Preset |
|---|---|---|---|---|---|---|
| E2E001 | `atium/no-hard-wait` | warning | reliability | high | rule | recommended |
| E2E002 | `atium/no-fragile-css-selector` | warning | selectors | medium | rule | recommended |
| E2E003 | `atium/no-positional-xpath` | warning | selectors | high | rule | recommended |
| E2E004 | `atium/no-positional-locator` | warning | selectors | medium | rule | strict |
| E2E005 | `atium/max-test-size` | info | maintainability | high | rule | strict |
| E2E006 | `atium/require-assertion` | warning | assertions | medium | rule | recommended |
| E2E009 | `atium/prefer-web-first-assertion` | warning | assertions | high | rule | recommended |
| E2E010 | `atium/no-focused-test` | error | reliability | high | rule | recommended |
| E2E012 | `atium/no-hardcoded-secret` | error | maintainability | medium | rule | recommended |
| E2E006b | — (cross-file) | warning | assertions | high | rule | activa |
| E2E007 | — (cross-file) | warning | selectors | high | rule | activa |
| E2E008 | — (cross-file) | warning | reliability | medium | rule | activa |
| E2E011 | — (cross-file) | info | maintainability | medium | rule | desactivada |
| E2E013 | — (cross-file) | info | maintainability | medium | heuristic | desactivada |

Una regla que sale de `recommended` por falsos positivos (§11.7) se actualiza en esta tabla.

### 11.9 Páginas de documentación

- Cada regla, por archivo o cross-file, tiene una página en inglés ([ADR-0020](../adr/0020-idioma-documentacion-publica.md)) en `docs/rules/<código en minúsculas>.md`, por ejemplo `docs/rules/e2e001.md`, con las 5 secciones de [09-documentation.md](../engineering/09-documentation.md#reglas).
- La tabla de equivalencias de los presets (§11.1) es la página `docs/rules/presets.md`.
- `meta.docs.url` de ESLint y `Finding.docsUrl` los construye `ruleDocsUrl(code)` (`core/findings`). Mientras no exista el sitio de documentación, apunta al archivo en GitHub: `https://github.com/CaDelTo/atium/blob/main/docs/rules/e2e001.md`. El enlace da 404 mientras el repositorio sea privado.

### 11.10 `atium lint`

- **Config de ESLint:** si ESLint encuentra un `eslint.config.*` en el directorio de trabajo o en uno de sus padres, se usa el más cercano, con sus `settings.atium` (§11.1), sus `files`, sus `ignores` y los comentarios `eslint-disable`. Si no hay ninguno, se usa el preset `atium/recommended`, y se avisa por stderr. De la config solo se ejecutan las reglas `atium/*` y las externas equivalentes. Si la config del usuario no activa ninguna regla de Atium, también se avisa.
- **Archivos:** los de `lint.include` (por defecto `["."]`) menos los de `lint.exclude` (por defecto `[]`), en `atium.config` (18-cli-config.md §26.3). Los argumentos `atium lint [paths...]` reemplazan a `lint.include`. El índice de la suite (§11.4) usa los mismos archivos, con los `settings.atium` que ESLint resuelve para cada uno, o los defaults con el preset interno. Como en el índice, un archivo al que un symlink lleva fuera del directorio de trabajo no da Findings, aunque ESLint lo lea; un solo aviso da cuántos son y un ejemplo.
- **Mensajes de ESLint:**
  - Los de las reglas `atium/*` se convierten en Findings con el código de la regla y los valores del catálogo (§11.8).
  - Los de una regla externa que la tabla de equivalencias de los presets (§11.1) declara equivalente a una propia (§11.9) se convierten en Findings con el código de la regla propia.
  - Si una regla propia y su equivalente reportan la misma posición, queda el Finding de la propia. Un Finding que solo viene de la equivalente lleva el mensaje de la regla externa.
  - Los de las demás reglas se ignoran.
  - Un error de parseo se avisa por stderr con el archivo y no es un Finding.
- **Findings de las reglas por archivo** (decidido en #77): `analyzer` es `"lint"`, `message` y `suggestion` se redactan con el `redact` de la config (§28.1), que es lo único que protege `message`, y el fingerprint usa el código sin redactar. El `titlePath` del fingerprint (§11.5) sale de `extractFileIndex` sobre el AST de ESLint o, si no lo generó el parser de typescript-eslint, sobre el archivo parseado de nuevo; si tampoco así se puede, como en un `.vue`, es `[]`. `suggestion.description` es el código ya corregido: la primera sugerencia de ESLint o, si no hay, el autofix, aplicado al archivo, del que se toman las líneas que toca sin su sangría común. No hay `suggestion` si no queda texto o si alguna de esas líneas coincide con la de un E2E012.
- **Reglas cross-file:** sus umbrales y cuáles se ejecutan se configuran en `analyzers["lint-crossfile"]`, validado por el `configSchema` del analizador. `rules` es un objeto de código a `"on"` u `"off"` (por ejemplo, `{ E2E007: "off" }`); los códigos que no aparecen toman el valor por defecto del catálogo (§11.8). `options` es un objeto de código a las opciones de esa regla; por ahora, `{ E2E007: { minFiles: 3 } }`, con su valor por defecto (§11.4). Una clave desconocida es un error, también el código de una regla que aún no existe (decidido en #72). El CLI construye el índice y crea el analizador con él (14-architecture.md §22.2).
- **Código de salida:** 1 si hay algún Finding nuevo (fuera del baseline, [13-score-baseline-reports.md §21.3](13-score-baseline-reports.md#213-baseline-clean-as-you-code)) con severidad `error`; 0 si solo hay `warning` o `info` (18-cli-config.md §26.2).
