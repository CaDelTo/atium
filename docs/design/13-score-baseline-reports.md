# Score, baseline y reportes

> Parte del documento de diseño de Atium. Índice: [README](README.md)

## 21. Score, baseline y reportes

### 21.1 Score por categoría

Cada Finding tiene un peso según su severidad: $w(\text{info}) = 0.25$, $w(\text{warning}) = 1$, $w(\text{error}) = 3$. Para una categoría $c$ con hallazgos $F_c$ y $N$ tests:

$$
D_c = \frac{\sum_{f \in F_c} w(f)}{N}
\qquad
S_c = 100 \cdot e^{-\lambda_c D_c}
$$

Con $\lambda_c = 3.5$ por defecto, una densidad de 0.1 (un hallazgo de tipo warning por cada 10 tests) da $S_c \approx 70$.

**Confiabilidad** usa una densidad propia, porque cada test flaky o roto pesa mucho más que un hallazgo de estilo:

$$
D_{\text{rel}} = \frac{\#\text{flaky} + 2 \cdot \#\text{broken}}{N}, \qquad \lambda_{\text{rel}} = 10
$$

### 21.2 Score global

$$
S = \frac{\sum_c \alpha_c S_c}{\sum_c \alpha_c}
$$

- $\alpha_c$ son pesos configurables por categoría.
- Las categorías sin datos (por ejemplo, red con ingesta JUnit) se muestran como `N/A` y se excluyen de la suma; los pesos se renormalizan.
- Hallazgos con `source: "llm"` nunca entran al cálculo.

```
Test Health Score
────────────────────
Reliability          82
Maintainability      74
Selector Quality     68
Assertions           91
Network Stability    77
Coverage Gaps        70
Test Architecture    84

Overall              79/100   (▼ 3 vs main)
```

Lo importante es la **tendencia y el delta por PR**, no el número absoluto.

### 21.3 Baseline ("clean as you code")

- `atium baseline` guarda los fingerprints de los Findings actuales en `.atium/baseline.json` (versionado en el repo).
- El gate evalúa solo Findings **nuevos**.
- Los Findings del baseline que desaparecen se eliminan del archivo en la siguiente actualización, para que no vuelvan a entrar sin aviso.

#### Formato de `.atium/baseline.json`

Su esquema Zod es `BaselineSchema` (`packages/core/src/findings/baseline.ts`). Es un esquema persistido, público y versionado (07-public-api.md). Decidido en #68.

```json
{
  "schemaVersion": 1,
  "findings": [
    {
      "fingerprint": "0123456789abcdef",
      "ruleId": "E2E001",
      "file": "tests/cart.spec.ts"
    }
  ]
}
```

- **Entradas:** `fingerprint`, `ruleId` y `file` (`Finding.location.file`), que se omite si el Finding no tiene `location`. Los dos últimos solo sirven para que el diff en Git sea legible. Sin fechas, líneas ni mensajes: el archivo no cambia si no cambian los Findings. Se rechazan los campos desconocidos.
- **Orden:** por `file` (sin `file`, al final), `ruleId` y `fingerprint`, por unidades de código UTF-16, como `compareFindings` sin la posición. El texto es JSON con sangría de 2 y un salto de línea final (`serializeBaseline`).
- **Alcance:** todos los Findings que recibe, de cualquier analizador. En V1 solo hay de lint.
- **Comparación** (`compareWithBaseline`): solo por `fingerprint`. Da los Findings con su `baselineState` (§21.5), `new` o `unchanged`, y las entradas desaparecidas, `absent`.
- **Actualización** (`updateBaseline`): conserva las entradas que siguen teniendo un Finding, añade una por cada Finding nuevo y elimina las desaparecidas. Queda una entrada por fingerprint; si varias lo comparten (por ejemplo, tras un merge en Git), gana la primera en el orden anterior.
- **Análisis completo:** `updateBaseline` exige todos los Findings de un análisis completo. Si falta un analizador o un archivo, sus entradas se borrarían como si estuvieran corregidas y volverían como nuevas. Por eso `atium baseline` no acepta rutas y, si el análisis quedó incompleto, no escribe y avisa.
- **Lectura** (`parseBaseline`): JSON inválido, un `schemaVersion` desconocido o un contenido que no cumple el esquema dan `CONFIG_INVALID` con `hint`. El CLI no lee un archivo de más de 16 MiB: da el mismo error. Las entradas se validan una a una y el error describe solo la primera inválida: el archivo puede venir de un PR de terceros.
- **Comando:** `atium baseline` sale con 0 aunque haya Findings. No reemplaza un baseline inválido sin `--force`.
- **Confianza:** un PR puede editar el archivo, y añadir una entrada hace que su Finding deje de contar como nuevo. `ruleId` y `file` no se comprueban contra el `fingerprint`. Por eso sus cambios se revisan como los del código.
- **Git:** el archivo tiene que estar versionado. Si el proyecto ignora `.atium/`, donde también hay runs y caché, necesita una excepción: `.atium/*` y `!.atium/baseline.json`.

### 21.4 Ownership

Con `CODEOWNERS`, cada Finding se asigna al equipo dueño del archivo del test.

### 21.5 Reportes

| Reporter | Uso |
|---|---|
| Consola | Desarrollo local |
| JSON | Integraciones; esquema publicado y versionado |
| HTML | Un solo archivo estático; datos embebidos comprimidos y tablas virtualizadas para suites grandes |
| SARIF 2.1.0 | Anotaciones en PRs de GitHub |
| JUnit | Compatibilidad con CI existente |
| PR comment | Un solo comentario por PR, identificado con un marcador HTML y actualizado en cada push |

#### Modelo del reporte

Todos los reporters reciben el mismo reporte ([ADR-0027](../adr/0027-modelo-reporte-json.md)). Su esquema Zod es `ReportSchema` (`packages/core/src/model/report.ts`) y su JSON Schema se publica en `packages/core/schemas/report.v1.json`. Es API pública y versionada (07-public-api.md).

```ts
interface Report {
  schemaVersion: 1;
  toolVersion: string;                 // versión de Atium que generó el reporte
  findings: ReportFinding[];
  summary: {
    overall: Count;
    bySeverity: { error: Count; warning: Count; info: Count };
    byRule: { ruleId: string; total: number; new: number }[];
  };
  rules: RuleDescriptor[];
  skippedAnalyzers: SkippedAnalyzerEntry[];
}

type ReportFinding = Finding & { baselineState: "new" | "unchanged" }; // §22.3 + estado
interface Count { total: number; new: number }                       // enteros ≥ 0
interface RuleDescriptor {
  id: string;                          // código, como Finding.ruleId: "E2E001"
  name: string;                        // nombre legible, obligatorio para toda regla
  shortDescription: string;            // título de §11.2 ("Hard wait detected"); shortDescription de SARIF
  docsUrl?: string;                    // http o https
}
type SkippedAnalyzerEntry =
  | { analyzer: string; reason: "missing-capabilities"; missing: Capability[] }
  | { analyzer: string; reason: "duplicate-id" | "invalid-config" | "timeout" | "failed" | "aborted" };
```

- Todos los objetos rechazan campos desconocidos; un opcional ausente se omite. Los textos no pueden estar vacíos.
- `baselineState` usa los valores de `result.baselineState` de SARIF: `"new"` si el fingerprint no está en el baseline (§21.3), `"unchanged"` si está. Sin baseline, todos los Findings son `"new"`.
- El reporte no lleva fecha: la misma entrada produce los mismos bytes (02-code-design.md, "Salida determinista").
- Un analizador omitido lleva solo el tipo de motivo (`SkipReason.kind`, §22.2) y, con `missing-capabilities`, las capacidades que faltan (al menos una). El texto del error no entra; `runAnalyzers` lo registra en stderr.
- `createReport` (`packages/core/src/report/create-report.ts`) es la única función que construye reportes. Recibe la versión, los Findings ya clasificados con `baselineState`, los descriptores y los omitidos de `runAnalyzers`, y garantiza lo que el esquema no comprueba:
  - `findings` en el orden de `compareFindings` (§22.3);
  - `summary.overall` y `bySeverity` cuentan todos los Findings (`total`) y los `"new"` (`new`); `bySeverity` tiene siempre las tres severidades, con cero si no hay Findings;
  - `byRule` tiene una entrada por cada `ruleId` con Findings, ordenadas por `ruleId`;
  - `rules` ordenadas por `id`; un `id` repetido es un error de programación y lanza;
  - `skippedAnalyzers` ordenados por `analyzer` y después por `reason` (como texto), y `missing` en el orden de `CAPABILITIES`;
  - los textos se comparan por unidades de código UTF-16, sin locale, como en `compareFindings`.
- `rules` puede describir reglas sin Findings (por ejemplo, todas las activas, para `tool.driver.rules` de SARIF); `createReport` no exige un descriptor por cada `ruleId`.
- El JSON Schema no puede expresar la restricción de `docsUrl` a `http` o `https` (solo `format: "uri"`) ni las garantías de orden y resumen.

#### Reporter de consola

`createConsoleReporter` (`@atium/reporter-console`, `id` `"console"`) muestra los Findings nuevos como texto. El formato está en [03-linter.md §11.2](03-linter.md#112-formato-de-un-hallazgo).

#### Reporter JSON

`createJsonReporter` (`@atium/reporter-json`, `id` `"json"`) devuelve el reporte como texto JSON:

- Valida el reporte con `ReportSchema` antes de escribirlo. Si no es válido, la promesa se rechaza con `MODEL_INVALID` y no hay salida.
- Sangría de 2 espacios y un salto de línea final, como `atium doctor --format json`.
- Las claves de cada objeto, también dentro de `evidence`, van ordenadas por unidades de código UTF-16. Las claves que son índices enteros (`"0"`, `"12"`) van antes que las demás, en orden numérico, porque así las ordena JavaScript. Los arrays conservan su orden.
- Los bytes no dependen del orden en que `createReport` recibe los Findings, salvo entre Findings con la misma ubicación, `ruleId` y `fingerprint`: `compareFindings` los considera iguales y conservan su orden de entrada.
