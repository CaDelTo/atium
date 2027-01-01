# ADR-0029: `strict` activa todas las reglas propias y desactiva la externa equivalente

- Estado: Aceptada
- Fecha: 2027-01-01
- Reemplaza parcialmente: [ADR-0005](0005-linter-eslint-plugin.md), en qué regla desactiva el preset `strict` cuando una propia y una externa se solapan
- Diseño relacionado: 03-linter.md §11.1 y §11.8

## Contexto

ADR-0005 dice que los presets `recommended` y `strict` desactivan las reglas propias que se solapan con las de los plugins externos. 03-linter.md §11.8 y los criterios de aceptación de v1-20 (#60) piden que `strict` active todas las reglas propias. Las dos cosas no se pueden cumplir a la vez.

## Decisión

- `strict` activa todas las reglas propias por archivo, en los dos frameworks, y deja desactivada la regla externa equivalente.
- `recommended` no cambia: activa la externa equivalente y desactiva la propia, como decía ADR-0005.

## Consecuencias

- Ningún preset reporta dos veces el mismo caso.
- "`strict`: todas las reglas" se cumple de forma literal para las propias.
- Pasar de `recommended` a `strict` cambia el nombre de la regla que reporta un caso con equivalente, así que un `eslint-disable` con el nombre anterior deja de tener efecto. El Finding de `atium lint` no cambia: usa el código de la regla propia en los dos casos (ADR-0023 §5).

## Alternativas descartadas

- **Desactivar la propia también en `strict`, como decía ADR-0005:** `strict` no tendría todas las reglas propias.
- **Activar las dos en `strict`:** cada caso se reportaría dos veces.
