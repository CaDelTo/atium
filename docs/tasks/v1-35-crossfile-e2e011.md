# Regla cross-file E2E011: código de test sin usar

- ID: v1-35-crossfile-e2e011
- Fase: V1
- Paquete: packages/analyzers/lint-crossfile
- Depende de: v1-32

## Contexto

- Diseño: docs/design/03-linter.md §11.4 (E2E011) y §11.5
- ADRs: 0004, 0005, 0019, 0020 y 0023
- Estándares: docs/engineering/02-code-design.md, 04-testing.md, 09-documentation.md

## Hacer

- Detectar fixtures, helpers y miembros de Page Objects exportados sin referencias en la suite, con las referencias del índice (v1-30): `exports[].references` para los exports y `calls` para los miembros.
- Tener en cuenta lo que `calls` no ve (§11.4, "Límites"): llamadas sobre un fixture o un parámetro tipado, `p.header.open()` desde un test, miembros usados sin llamarlos y miembros heredados. Un miembro no se puede dar por no usado solo con `calls`.
- Tener en cuenta lo que `references` no ve (§11.4, "Límites"): `import()`, `require`, los archivos que la configuración usa por su ruta y los exports de un `.d.ts`, que nunca tienen referencias. Un `import { ns }` de un barrel con `export * as ns from "./l"` cuenta en `ns`, y en `l.ts` solo queda el `re-export`.
- Severidad, categoría y confianza según el catálogo de 03-linter.md §11.8 (ADR-0023). Fingerprint con `lintFingerprint` (v1-22).
- Mensajes en inglés (ADR-0019) y página de documentación de la regla (ADR-0020).
- Ampliar el índice por archivo de `packages/suite-index` con los fixtures que usa cada test o hook (#69 lo dejó fuera del índice v1), con una nueva versión del esquema.

## Decisiones abiertas en esta tarea

- Qué alcance cuenta como "sin referencias": solo los archivos del índice, o también los usos fuera de la suite (por ejemplo, la configuración de Playwright).
- Cómo se tratan los barrels (`index.ts`) y los exports usados solo por tipos.

## Criterios de aceptación

- Tests: un helper sin usar se reporta; uno usado por un re-export no; un miembro de un Page Object usado solo en otro Page Object no se reporta.
- Test de que la regla es pura: el mismo `SuiteIndex` da los mismos Findings, en el mismo orden.
- La página de documentación de la regla existe.
- `pnpm verify` pasa
- `/review` sin hallazgos bloqueantes

## Fuera de alcance

- Integración en `atium lint` (v1-38).
