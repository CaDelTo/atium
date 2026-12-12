# ADR-0028: Subagentes mecánicos a scripts, puerta de entrega en código y registro de hallazgos

- Estado: Aceptada
- Fecha: 2026-12-12
- Reemplaza parcialmente: [ADR-0015](0015-subagentes-y-revision.md), en qué trabajo mecánico se delega a subagentes ligeros
- Complementa: [ADR-0026](0026-pipeline-contexto-por-tarea.md)
- Diseño relacionado: docs/engineering/12-ai-workflow.md

## Contexto

Revisamos el uso de subagentes con el artículo de Anthropic [Building agents: when to fold subagents into your main agent loop](https://claude.com/resources/articles/building-agents-when-to-fold-subagents-into-your-main-agent-loop). Sus criterios para mantener un subagente: que el contexto crezca hasta degradar el rendimiento de forma medible, que haya trabajo paralelo con contexto descartable, o que haya conflictos entre herramientas o instrucciones. Fuera de esos casos, cada subagente es un ciclo de modelo anidado que añade latencia y coste, y su respuesta es un resumen con pérdida.

Resultado de la revisión:

- **Cumplen los criterios:** `task-runner` (contexto medido en ADR-0026, una tarea por contexto), `delivery-auditor` y `spec-tester` (el aislamiento es el objetivo: no ven cómo se implementó), `plan-reviewer`, `code-reviewer` y `test-writer` (generador y verificador con contexto descartable).
- **No los cumplen:** `verifier`, `perf-benchmarker` y `duplication-auditor` ejecutan herramientas y filtran su salida; es trabajo mecánico que el artículo recomienda dejar en código. `perf-benchmarker` además calculaba porcentajes con un modelo pequeño. `explorer` resumía el diseño en 40 líneas con `haiku` antes de que el runner planificara: un traspaso con pérdida en un proyecto donde los valores exactos del diseño no se pueden inventar, y `docs/design/README.md` ya es un índice para cargar solo lo necesario.
- **Sin datos para decidir:** `security-reviewer` y `design-auditor` dividen la revisión por tipo de problema y se solapan con `code-reviewer` y `plan-reviewer`. Integrarlos sin medir sería cambiar a ciegas.
- **Precondición solo en el prompt:** `/deliver` exigía el `APROBADO` de `delivery-auditor`, pero nada lo comprobaba. El artículo recomienda imponer las precondiciones obligatorias dentro de las herramientas.
- **Sin evaluación de calidad:** ADR-0026 midió tokens, no si cada revisor encuentra problemas reales.

## Decisión

- **Scripts en lugar de subagentes mecánicos** (en `.claude/scripts/`, con tests en `pnpm test:claude`):
  - `verify-summary.mjs` reemplaza a `verifier`. Ejecuta todos los pasos de `pnpm verify` aunque falle uno y resume la salida por herramienta.
  - `quality-scan.mjs` reemplaza a `duplication-auditor`. Ejecuta jscpd, knip y las reglas de smells de ESLint sobre el alcance. Clasificar cada duplicado como conocimiento duplicado o similitud accidental (ADR-0015) pasa a `code-reviewer`, que recibe la salida del script.
  - `bench-compare.mjs` reemplaza a `perf-benchmarker`. Exporta la base con `git archive` a una carpeta temporal (sin worktree), ejecuta los benchmarks y calcula los cambios. Comparar con los presupuestos del diseño lo hace el agente que ejecuta `/review`.
- **`explorer` se elimina.** El runner lee el diseño, los ADR y los estándares directamente, guiado por los índices. Para barrer el código se usa Grep o el agente `Explore` integrado de Claude Code, nunca para resumir el diseño.
- **Puerta de entrega en código:** `/review` ejecuta `delivery-approval.mjs <N>` cuando `delivery-auditor` aprueba; la marca guarda el HEAD aprobado en el git dir del worktree. `open-pr.mjs` no publica si falta la marca, es de otro issue o el commit aprobado no está en HEAD.
- **Registro de hallazgos y evaluación:** `/review` añade una tabla `Agent | Severity | Verdict | Finding` con cada hallazgo verificado (`upheld`, `dismissed`, `unverified`) y una fila `none` por revisor sin hallazgos. `/deliver` la copia en el PR. `review-stats.mjs` agrega los PRs mergeados por agente: ejecuciones, hallazgos sostenidos y precisión. `/audit` la consulta.
- **`security-reviewer` y `design-auditor` se quedan** hasta tener datos. Criterio de integración en docs/engineering/12-ai-workflow.md, "Evaluación de los agentes".

## Consecuencias

- Por tarea, de 4 a 6 ciclos de modelo menos (una invocación de `verifier` por ronda de `/verify`, más `explorer`, `duplication-auditor` y, cuando aplica, `perf-benchmarker`). Menos latencia y menos tokens en los subagentes `haiku`.
- La salida de las herramientas es determinista y está probada; ya no depende de que un modelo pequeño filtre bien o calcule bien un porcentaje.
- El runner lee más documentación en su propio contexto. Es el contexto de una sola tarea (ADR-0026) y el diseño se carga por partes con los índices; si el contexto del runner degrada de forma medible, se vuelve a evaluar.
- `/verify` ejecuta todos los pasos aunque falle uno: una ronda tarda más, pero muestra todos los problemas y debería necesitar menos rondas.
- La marca de aprobación es un freno contra saltarse un paso, no un control de seguridad: el agente podría escribirla sin auditoría. Las garantías siguen siendo el ruleset, el token acotado y la revisión humana (ADR-0025).
- El registro de hallazgos alarga el cuerpo del PR (dentro de un `<details>`). Los PRs anteriores no lo tienen; las estadísticas empiezan desde cero.
- Los cambios en `.claude/` los aplica una persona: el agente no puede editar `.claude/scripts/` ni los permisos.

## Alternativas descartadas

- **Integrar ya `security-reviewer` y `design-auditor` en `code-reviewer`:** el artículo recomienda cambiar una cosa a la vez y medir. Se decide con los datos de `review-stats.mjs`.
- **Mantener `verifier` con `haiku` y solo acortar su prompt:** sigue siendo un ciclo de modelo para un trabajo que hace mejor el código.
- **Que `bench-compare.mjs` cree un worktree, como hacía `perf-benchmarker`:** el loop tiene denegado `git worktree add`, y un script que lo hiciera saltaría ese permiso. `git archive` no toca ramas ni worktrees.
- **Quitar `plan-reviewer` en `/task`, donde ya aprueba una persona:** es barato (`sonnet`) y su veredicto ayuda a la persona; se evalúa con el mismo registro si hace falta.
