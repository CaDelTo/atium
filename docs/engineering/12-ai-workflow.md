# Trabajo con Claude Code

Cómo se usan los agentes de IA en este repositorio. La configuración está en `.claude/` (agentes, comandos, hooks y permisos).

> La sintaxis de agentes, comandos, hooks y permisos sigue la documentación de Claude Code. Antes de cambiarla, verifica la versión vigente en https://docs.claude.com/en/docs/claude-code/overview.

## Principio

El agente principal planifica, decide e implementa. Un subagente solo existe si cumple uno de estos criterios ([ADR-0028](../adr/0028-subagentes-mecanicos-a-scripts.md)):

- **Contexto que se degrada de forma medible:** por eso cada tarea corre en su `task-runner` ([ADR-0026](../adr/0026-pipeline-contexto-por-tarea.md)).
- **Trabajo independiente con contexto descartable:** verificación de caja negra (`delivery-auditor`, `plan-reviewer`, `code-reviewer`) o aislamiento deliberado (`spec-tester` no ve la implementación).
- **Conflicto de herramientas o instrucciones** que un solo agente no resuelve bien.

El trabajo mecánico (ejecutar una herramienta y filtrar su salida, calcular, comparar) va en scripts de `.claude/scripts/`, no en subagentes: un subagente es un ciclo de modelo anidado que añade latencia y devuelve un resumen con pérdida. Las precondiciones obligatorias también van en scripts (`open-pr.mjs` no publica sin la aprobación de `delivery-auditor`). Un subagente nuevo, o uno que se quita, se decide con los datos de "Evaluación de los agentes".

## Política de modelos

| Nivel | Modelo | Para qué | Ejemplos |
|---|---|---|---|
| Ligero | `haiku` | Comprobaciones con poco criterio que no caben en un script | `docs-checker`, `issue-writer` |
| Intermedio | `sonnet` | Juicio sobre código con criterios claros | `code-reviewer`, `security-reviewer`, `test-writer`, `plan-reviewer` en `/task` |
| Principal | `inherit` (el modelo de la sesión) | Precisión crítica, decisiones, diseño | `design-auditor`, `spec-tester`, `delivery-auditor`, `plan-reviewer` en `/dev-loop` o con fórmulas, estados, esquemas o `defaults.ts` (`model: "opus"`), planificación, implementación de fórmulas, ADRs |

Reglas:
- Si la tarea consiste en ejecutar algo y resumir, o en calcular, va a un script de `.claude/scripts/`, no a un subagente.
- Buscar en el código lo hace el propio agente con Grep y Glob; el agente `Explore` integrado, solo para barridos amplios. Nunca se delega resumir el diseño: el plan necesita sus valores exactos.
- Si requiere aplicar un checklist con criterio, va a un agente intermedio.
- Si un error tendría consecuencias en la corrección del producto (fórmulas, estados, esquemas, decisiones de arquitectura), la hace el modelo principal.
- Las decisiones nunca se delegan: los subagentes reportan y el agente principal (o una persona) decide.

## Subagentes

| Agente | Modelo | Edita | Uso |
|---|---|---|---|
| `docs-checker` | haiku | No | TSDoc, docs de reglas, changesets, diseño actualizado, en `/audit` (en cada tarea lo comprueba `delivery-auditor`) |
| `issue-writer` | haiku | No (solo issues en GitHub) | Milestone, etiquetas e issues de una fase con el formato de [08-git-workflow.md](08-git-workflow.md#issues) |
| `code-reviewer` | sonnet | No | Revisión contra [11-code-review.md](11-code-review.md); clasifica los duplicados que reporta `quality-scan.mjs` |
| `security-reviewer` | sonnet | No | Revisión contra [06-security.md](06-security.md) |
| `test-writer` | sonnet | Solo tests | Endurecimiento después del verde: casos borde, contratos, property-based |
| `design-auditor` | inherit | No | Conformidad exacta con `docs/design/` |
| `plan-reviewer` | sonnet; opus en `/dev-loop` o con fórmulas, estados, esquemas o `defaults.ts` | No | Revisión del plan antes de implementar (puerta 0) |
| `spec-tester` | inherit | Solo tests | Tests de especificación `AC-n` antes de la implementación (fase roja del TDD) |
| `task-runner` | inherit | Sí | Ejecuta una tarea completa con el pipeline, en su worktree y con contexto limpio; lo lanzan `/task` y `/dev-loop` ([ADR-0026](../adr/0026-pipeline-contexto-por-tarea.md)) |
| `delivery-auditor` | inherit | No | Auditoría estricta de la entrega dentro de `/review` (puerta 2), veredicto binario |

Los subagentes no ven la conversación principal: cada invocación debe incluir el alcance (archivos o ref) y la pregunta concreta. `task-runner` lanza a su vez los subagentes del pipeline: es el único con dos niveles.

## Scripts

Trabajo mecánico y precondiciones, en `.claude/scripts/`, con tests en `pnpm test:claude` ([ADR-0028](../adr/0028-subagentes-mecanicos-a-scripts.md)). Los edita una persona.

| Script | Uso | Reemplaza a |
|---|---|---|
| `verify-summary.mjs [--filter <paquete>]` | `/verify`: todos los pasos de `pnpm verify`, aunque falle uno, resumidos por herramienta | `verifier` |
| `quality-scan.mjs [--base <ref>]` | `/review` y `/audit`: duplicación (jscpd), código sin usar (knip) y smells (sonarjs, complejidad, tamaño) del alcance | `duplication-auditor` |
| `bench-compare.mjs [--base <ref>] [<paquete> …]` | `/review`: benchmarks de la base (exportada con `git archive`) y de la rama, con el cambio en % | `perf-benchmarker` |
| `delivery-approval.mjs <issue>` | `/review`: marca el HEAD que aprobó `delivery-auditor`; `open-pr.mjs` la exige | — |
| `review-stats.mjs [--limit <n>]` | `/audit`: agrega los registros de hallazgos de los PRs mergeados por agente | — |
| `push-branch.mjs`, `open-pr.mjs` | `/deliver`: único camino de push y de PR ([ADR-0025](../adr/0025-pipeline-entrega-loop-autonomo.md), [ADR-0026](../adr/0026-pipeline-contexto-por-tarea.md)) | — |

## Comandos

| Comando | Qué hace |
|---|---|
| `/task [n …\|archivo]` | Orquestador: lanza un `task-runner` por tarea (hasta 3 a la vez; sin argumentos, modo continuo: elige Pendientes independientes y sigue lanzando hasta que le digas que pare, con un máximo de 4 PRs sin mergear). Cada runner prepara el plan con `plan-reviewer`; el orquestador te lo presenta, te reenvía la aprobación y el runner sigue el [pipeline de entrega](#pipeline-de-entrega) |
| `/deliver` | Puerta final: comprueba que `/review` terminó con `delivery-auditor` en `APROBADO`; push de la rama y PR en borrador con `Closes #N` mediante `.claude/scripts/open-pr.mjs`; PR listo con la CI en verde |
| `/dev-loop [fase] [opciones]` | Loop autónomo: mantiene sus PRs y entrega issues Pendientes con el pipeline de entrega, hasta 3 a la vez en runners, aprobando planes con `plan-reviewer`. Se lanza con `/loop /dev-loop` (ver [Loop de desarrollo](#loop-de-desarrollo)) |
| `/verify [paquete]` | Ejecuta la verificación con `verify-summary.mjs` |
| `/review [ref]` | `quality-scan.mjs` (y `bench-compare.mjs` si aplica), luego revisión en paralelo con los agentes de revisión, incluido `delivery-auditor` en una rama de tarea, contra `ref` (por defecto `origin/main`); consolida un solo reporte con el registro de hallazgos y marca la aprobación |
| `/audit` | Auditoría de todo el repo y propuesta de tareas |
| `/adr <título>` | ADR nuevo desde la plantilla |
| `/plan-phase <fase>` | Divide una fase del roadmap en tareas; propone la lista y espera aprobación; después crea los archivos y, con `issue-writer`, el milestone y los issues |
| `/handoff` | Cierra la tarea (lo ejecuta el runner): escribe una entrada en `docs/progress.md` y la comenta en el issue si la tarea no tiene PR |
| `/parallel [n …]` | Alternativa manual a `/task` con varias tareas: propone tareas Pendientes que se pueden hacer a la vez; tras la aprobación crea un worktree por tarea e imprime el comando para abrir una sesión en cada uno. `--cleanup` retira los worktrees de PRs mergeados |

## Flujo de una tarea

```
inicio de sesión → leer la última entrada de docs/progress.md
   ▼
siguiente tarea → issue abierto más antiguo del milestone actual
                  con las dependencias cerradas o Hechas y sin rama, PR, worktree ni loop:blocked
   ▼
/task 25 26 27   (orquestador: un task-runner por tarea, hasta 3, cada uno en su worktree)
   │  runner: gh issue view → diseño y ADR (índices) → plan → plan-reviewer → PLAN
   │  orquestador: presenta el plan → aprobación (una persona) → SendMessage al runner
   ▼
pipeline de entrega (ver abajo)
   │  rama → [TDD: stubs → spec-tester → rojo → commit] → implementación → test-writer
   │  /verify → /review (con delivery-auditor y su marca) → /deliver (open-pr.mjs → push → PR en borrador)
   ▼
/handoff → entrada en docs/progress.md → informe ENTREGADA al orquestador
   ▼
CI en verde → PR listo para revisión → revisión humana → merge (una persona) → el issue se cierra
```

Al cerrar una fase: `/audit` y luego `/plan-phase <siguiente fase>`.

## Pipeline de entrega

Cada tarea pasa por estos pasos ([ADR-0025](../adr/0025-pipeline-entrega-loop-autonomo.md)). Esta sección es la única fuente; los comandos remiten aquí.

1. **Plan:** archivos, enfoque, riesgos, la decisión `TDD: sí/no` ([04-testing.md](04-testing.md#tdd)) y el mapa `AC-n → archivo → test previsto` para cada criterio de aceptación del issue.
2. **Puerta 0, `plan-reviewer`:** con `sonnet` en `/task` y con `opus` en `/dev-loop` o si el plan toca fórmulas, estados, esquemas o `defaults.ts` ([ADR-0026](../adr/0026-pipeline-contexto-por-tarea.md)). `CAMBIOS` → se corrige el plan y se vuelve a pasar (máx. 2 rondas). `REQUIERE PERSONA` → la tarea se detiene.
3. **Aprobación:** en `/task`, una persona, después de ver el plan y el veredicto; en `/dev-loop`, el `APROBADO` de `plan-reviewer`. El plan se comenta en el issue bajo `## Plan aprobado`, indicando quién lo aprobó, y el issue recibe la etiqueta `plan:approved`.
4. **Rama** `<tipo>/<n>-<nombre>` desde `origin/main`.
5. **Especificación (solo con TDD):**
   1. Stubs de las firmas públicas del plan, con TSDoc, que lanzan `new Error("not implemented")`.
   2. `spec-tester` escribe los tests `AC-n`.
   3. Rojo verificado: el agente principal ejecuta los tests y comprueba que cada `AC-n` falla por una assertion o por el stub.
   4. Commit `test(<scope>): specify <tarea>` con los stubs y los tests. Es el único commit que puede tener tests en rojo ([08-git-workflow.md](08-git-workflow.md#commits)). Nunca `--no-verify`: si un hook rechaza el commit, se corrige la causa.
6. **Implementación** mínima hasta verde y refactor con los tests en verde. Los tests `AC-n` no se tocan: si el implementador cree que uno está mal, lo devuelve a `spec-tester` con la justificación (máx. 1 ronda). Si `spec-tester` lo corrige, el cambio va en un commit `test(<scope>): revise AC-n` con el motivo en el cuerpo; si siguen en desacuerdo, la tarea se detiene. Sin TDD, los tests se escriben junto al código.
7. **Endurecimiento:** `test-writer`. Un bug que encuentre se arregla empezando por su test.
8. **Puerta 1, `/verify`:** máx. 3 rondas de corrección.
9. **Puerta 2, `/review`:** con todo commiteado. Primero `quality-scan.mjs` (y `bench-compare.mjs` si aplica); después los revisores, `delivery-auditor` incluido, en paralelo. Con su `APROBADO`, `delivery-approval.mjs` deja la marca que exige `open-pr.mjs`. El reporte termina con el registro de hallazgos (ver "Evaluación de los agentes"). Bloqueantes, importantes y motivos de un `RECHAZADO` corregidos o justificados por escrito; las correcciones pasan `/verify` y una segunda pasada de `code-reviewer`, y de `delivery-auditor` si había rechazado (máx. 2 rondas).
10. **Puerta 3, `/deliver`:** con `delivery-auditor` en `APROBADO`, `.claude/scripts/open-pr.mjs` comprueba la marca de aprobación, busca secretos, hace push y abre el PR en borrador, con el registro de hallazgos en el cuerpo. Con la CI en verde, el PR pasa a listo para revisión. No se comenta el resumen en el issue: el PR lo enlaza con `Closes #N`. Después, `/handoff` añade al PR la entrada de `docs/progress.md` en un commit que solo toca ese archivo (y el archivo histórico); no se vuelve a auditar.

La tarea se detiene, sin entregar nada a medias, cuando se agota un límite o hace falta una decisión humana: un valor que el diseño no define, un ADR, un cambio de API pública o de esquema, una dependencia fuera de `17-tech-stack.md`, una decisión abierta de `CLAUDE.md`, un bloqueo de `test-guard`, un test existente que parece incorrecto o un desacuerdo sobre un test `AC-n`. En `/task` el agente pregunta; en `/dev-loop` el issue recibe `loop:blocked` con la pregunta concreta y el trabajo queda en su rama local, sin push.

## Loop de desarrollo

`/dev-loop` entrega tareas sin intervención humana, una tras otra, con el pipeline de entrega ([ADR-0025](../adr/0025-pipeline-entrega-loop-autonomo.md)). La persona revisa y mergea los PRs. El detalle de cada vuelta está en `.claude/commands/dev-loop.md`.

**Preparación (una vez, la hace la persona):**

1. Un worktree dedicado, para no tocar el checkout de la persona ni sus sesiones: `git worktree add --detach ../atium-loop origin/main` y `pnpm -C ../atium-loop install`.
2. Un token fine-grained solo para el loop, limitado a este repositorio, con **Contents**, **Issues** y **Pull requests** en lectura y escritura, y **sin** Administration, Workflows ni Secrets. Así el loop no puede modificar el ruleset, la CI ni los secretos aunque lo intente. Guárdalo en el llavero de macOS: `security add-generic-password -s atium-loop -a "$USER" -w`.
3. Lanzamiento desde el worktree, con los permisos propios del loop (`.claude/loop-settings.json`, que se suman a los del proyecto):

   ```bash
   cd ../atium-loop && ATIUM_LOOP=1 GH_TOKEN="$(security find-generic-password -s atium-loop -w)" claude --settings .claude/loop-settings.json "/loop /dev-loop V1"
   ```

   El loop es un orquestador: cada tarea y cada mantenimiento de PR lo hace un `task-runner` con contexto limpio, en un worktree dentro de `.claude/worktrees/` y con los mismos permisos y variables de entorno ([ADR-0026](../adr/0026-pipeline-contexto-por-tarea.md)). Un runner no puede confirmar permisos: lo que `loop-settings.json` no permite se rechaza y detiene esa tarea. `gh` y los scripts de push y PR usan `GH_TOKEN`; con `ATIUM_LOOP=1`, el script se niega a empujar sin él. `loop-settings.json` permite los comandos del pipeline (para que el loop no se quede esperando una confirmación), activa `acceptEdits` y deniega `gh api`, los comandos de git que destruyen trabajo o cambian la configuración, y la edición de `.claude/`, `CLAUDE.md`, `.github/` y los archivos de dependencias y hooks de la raíz.

**Funcionamiento:**

- Prioridades en cada vuelta: mantener sus PRs (comentarios de la persona, checks rojos, rama desactualizada, pasar a listo), retomar issues desbloqueados y, por último, empezar el siguiente issue Pendiente.
- No toma issues con `loop:blocked`, la tarea de aceptación de la fase ni tareas que cambien `.claude/`, `.github/`, `CLAUDE.md` o dependencias (`plan-reviewer` las marca como `REQUIERE PERSONA`).
- **Límites:** `--max-tasks` (tareas entregadas por ejecución, 3), `--max-parallel` (runners a la vez, 3), `--max-open-prs` (PRs del loop sin mergear, 4), `--max-failures` (tareas seguidas que agotan sus intentos, 2; una pregunta a la persona no cuenta), `--max-idle` (vueltas seguidas sin cambios, 8), más los límites de cada puerta del pipeline y de intentos por PR. No hay límite de hora.
- **Solo atiende a la persona dueña del repositorio:** los comentarios de cualquier otro autor se ignoran. Los suyos empiezan por `🤖 dev-loop:`, porque usa la misma cuenta. Las peticiones de cambio se dejan como comentarios del PR; los comentarios en línea de una revisión no los lee.
- **Desbloquear un issue:** responder la pregunta en un comentario del issue y quitar la etiqueta `loop:blocked`.
- **Estado:** vive en GitHub (etiquetas, ramas, PRs, comentarios) y en el registro `.atium-loop/` del worktree, así que sobrevive a la compactación del contexto y a reinicios. Los runners no comparten memoria: el orquestador les pasa lo que necesitan. Los contadores del registro son un freno, no un control de seguridad.
- **Al terminar** abre un PR con la entrada de `docs/progress.md` que resume la ejecución.
- `--dry-run` describe lo que haría sin escribir nada.

**Garantías:** el ruleset de `main`, el token acotado y el script de push son las barreras técnicas. Los permisos por prefijo, los prompts y los agentes revisores son ayudas: reducen errores, pero no sustituyen la revisión humana de cada PR, sobre todo en un repositorio público.

**Riesgos aceptados:**

- El loop escribe código y ejecuta tests, así que puede ejecutar código arbitrario en la máquina (por ejemplo, con `pnpm --filter <paquete> exec`). Ningún permiso lo impide. Lo que limita el daño es el token acotado: lo que el loop puede leer o tocar en GitHub es lo que ese token permite. Para aislarlo de verdad, hay que ejecutarlo en una máquina virtual o con un usuario del sistema aparte.
- Los permisos por prefijo no ven las opciones que van al final de un comando: `git commit -m x --no-verify` o `gh issue edit N --remove-label loop:blocked` no se pueden denegar. Los hooks locales son una ayuda; la CI y el ruleset son la verificación real.
- `gh` acepta `--body-file` con cualquier ruta y `--repo`. La regla de secretos de `/deliver` es un control del prompt, no técnico.
- El loop y la persona usan la misma cuenta de GitHub: la marca `🤖 dev-loop:` y el autor del issue distinguen los mensajes, pero no lo que haga el token.

## Trabajo en paralelo

Varias tareas de una fase se pueden hacer a la vez si están Pendientes (ver la tabla de estados en [08-git-workflow.md](08-git-workflow.md#estado)). Cada una va en su propio worktree de Git y sigue el [pipeline de entrega](#pipeline-de-entrega) completo. Esta sección es la única fuente de las reglas; `/task`, `/dev-loop` y `/parallel` remiten a ella.

La forma habitual es `/task` con varios issues (o sin argumentos): un `task-runner` por tarea, en `.claude/worktrees/`, todo desde una conversación. `/parallel` es la alternativa manual, con una sesión de terminal por tarea:

```
/parallel   (en el repo principal)
   │  candidatos → propuesta → aprobación
   │  git worktree add --detach <padre>/atium-<n> origin/main + pnpm install
   ▼
un comando por tarea, cada uno en su pestaña de terminal:
   cd <padre>/atium-10 && claude "/task 10 en paralelo con #11"
   cd <padre>/atium-11 && claude "/task 11 en paralelo con #10"
   ▼
flujo normal en cada sesión → PRs → merge de uno en uno (una persona)
   ▼
/parallel --cleanup → retira los worktrees de PRs mergeados
```

`<padre>` es el directorio que contiene el repo principal. Los worktrees se crean desde `origin/main`, así que usan los comandos de `.claude/` que haya en `main`; `.claude/settings.local.json` no se copia.

### Cuándo conviene

- Dos tareas a la vez; tres como máximo. Con más, el límite es la revisión humana, no los agentes. También sirve con una sola tarea, para trabajarla en un worktree sin tocar el repo principal.
- Si hay una tarea de la cadena principal (la que más issues abiertos desbloquea, directa o indirectamente), entra en el conjunto y se mergea primero.
- Se evitan dos tareas que trabajen en el mismo módulo.

### Archivos compartidos

Archivos que varias tareas suelen tocar a la vez:

- `index.ts` del paquete, `defaults.ts`, el registro de códigos de error y `package.json`.
- `pnpm-lock.yaml`, si la tarea agrega dependencias.
- `docs/progress.md` (siempre) y `docs/progress-archive.md` (cuando `/handoff` archiva entradas).

### Reglas para cada sesión

Las aplica `/task <n> en paralelo con #M`:

- No toca el alcance de las otras tareas.
- En los archivos compartidos solo añade líneas: exports en su posición alfabética y constantes en un bloque propio al final. No reordena ni reformatea lo existente. Aun así, dos bloques añadidos al final chocan: es un conflicto esperado y se resuelve conservando ambos.
- Crea su rama desde `origin/main`: dentro de un worktree no se puede usar `main`, que está activa en el repo principal.
- Revisa contra `origin/main` (`/review` lo usa por defecto).

### Cuando otra tarea se mergea antes

Actualiza la rama con `git fetch origin && git merge origin/main`. Merge, no rebase: el PR se mergea con squash ([08-git-workflow.md](08-git-workflow.md#pull-requests)), así que el historial de la rama da igual y no hace falta force push. Al resolver conflictos:

- `docs/progress.md` y `docs/progress-archive.md`: conserva las entradas de ambos lados, ordenadas de la más reciente a la más antigua, y deja las 10 más recientes en `progress.md`.
- `pnpm-lock.yaml`: toma la versión de `origin/main` y regenera con `pnpm install`.
- Bloques añadidos en ambos lados (exports, constantes, códigos de error): conserva ambos.
- Cualquier conflicto que toque lógica existente: no lo resuelvas por tu cuenta. Detente, explica el conflicto y pregunta.
- Después, vuelve a la puerta 1 del pipeline: `/verify`, `/review` y `/deliver`, que hace el push.

## Hooks

| Evento | Acción | Notas |
|---|---|---|
| Antes de editar, escribir o ejecutar un comando | `test-guard` (`.claude/hooks/test-guard.mjs`): bloquea cambios que quitan assertions o casos de test, agregan `.skip` / `.only` / `.todo` / `.fixme` / `xit`, o borran, mueven, revierten o vacían archivos de test | Excluye `examples/` y `fixtures/`. Si el hook falla internamente, permite el cambio (fail-open). Se desactiva para una sesión con `ATIUM_TEST_GUARD=off` |
| Después de editar o escribir un archivo | Prettier sobre ese archivo (`.claude/hooks/format.mjs`) | Nunca bloquea: si falla, lo omite con un aviso |

### Cuando `test-guard` bloquea

El agente se detiene, explica por qué quería hacer el cambio y pide aprobación. Si el cambio es legítimo (por ejemplo, mover assertions a un helper o reemplazar un test por uno mejor):

- Haz el cambio tú mismo, o
- Inicia la sesión con `ATIUM_TEST_GUARD=off` solo para esa tarea.

Cómo cuenta: solo el código. Antes de contar, un escáner lineal quita los comentarios y el contenido de strings, template literals (los `${…}` siguen siendo código) y regex, así que los casos de `RuleTester` como `'test.only("t", () => {})'` no cuentan como marcadores, y `/re/.test(x)` no cuenta como caso de test. Edit y MultiEdit comparan el archivo completo antes y después del reemplazo; si el archivo no existe o no contiene `old_string`, comparan los fragmentos. Comentar un test cuenta como quitarlo. En los comandos ignora el texto entre comillas y el cuerpo de los heredocs (salvo los que lee un shell: `bash <<EOF`, `cat <<EOF | sh`), une las líneas que terminan en `\`, parte el comando en segmentos (`;`, `&`, `|`, `(`, `` ` `` y salto de línea) y bloquea un segmento que borra, mueve o revierte (`rm`, `unlink`, `mv`, `git restore`, `git checkout` sin `-b`, `find … -delete`, en cualquier posición: `do rm`, `/bin/rm`, `xargs rm`, `git -C . rm`) y nombra un test, o que redirige con `>` a un test. Revisa también el argumento de `sh -c` y `eval`.

Limitaciones conocidas, que revisa `code-reviewer`:

- No detecta una tabla de `it.each` que pierde filas ni una assertion que se relaja (`toBe` → `toBeDefined`).
- El escáner no es un parser: lee como división una `/` justo después de `)`, `]` o `}` (`if (x) /re/.test(y)`), y strings y regex terminan en el fin de línea.
- No ve borrados indirectos, en los que el test no aparece en el mismo segmento que el comando (`find … | xargs rm`, un script que borra), ni los que no usan esos comandos (`truncate -s0`, `tee`, `cp /dev/null`).
- Un comando sin comillas que solo menciona un borrado (`echo rm a.test.ts`) se bloquea.

No se ejecuta `pnpm verify` en un hook: es lento y se ejecuta explícitamente con `/verify`.

## Permisos

`.claude/settings.json` define:
- **Permitido sin preguntar:** comandos de verificación, lectura de git y gh, y los scripts de push (`node .claude/scripts/push-branch.mjs`) y de PR (`node .claude/scripts/open-pr.mjs`).
- **Prohibido:** `git push` (el agente solo empuja con el script), publicar paquetes, leer `.env`, editar `fixtures/` (se generan con `pnpm fixtures:generate`), cerrar issues, mergear o cerrar PRs, y editar `.claude/settings.json`, `.claude/hooks/` o `.claude/scripts/` (para que el agente no pueda desactivar sus propios controles; esos archivos los cambia una persona).

Todo lo demás pide confirmación. Los permisos se comparan por prefijo del comando y no cubren todas las variantes de un comando: por eso el push pasa por un script que valida la rama y construye el refspec, y la garantía final es el ruleset de `main` en GitHub ([08-git-workflow.md](08-git-workflow.md#ramas)).

## GitHub (`gh`)

El agente usa `gh` para leer y escribir issues y PRs del repo. El formato de los issues está en [08-git-workflow.md](08-git-workflow.md#issues).

- **Lectura:** `gh issue view`, `gh issue list`, `gh label list`, `gh pr view`, `gh pr list`, `gh pr checks`.
- **Escritura (pide confirmación):** `gh issue create`, `gh issue edit`, `gh issue comment`, `gh label create`, `gh pr create`, `gh pr ready`, `gh pr edit`, `gh pr comment`.
- **`gh api`:** solo para crear el milestone de una fase (`/plan-phase`, `issue-writer`). No se deniega en los permisos porque `/plan-phase` lo necesita; el límite lo imponen los prompts.
- **Nunca:** cerrar, borrar o transferir issues, mergear o cerrar PRs, ni hacer push fuera de `.claude/scripts/push-branch.mjs`. Mergear y cerrar lo hace una persona.
- `/dev-loop` no usa `gh api` y lo tiene denegado en `.claude/loop-settings.json`.
- Los cuerpos largos se pasan con `--body-file` desde un directorio temporal fuera del repo.

## Evaluación de los agentes

Un subagente se mantiene, se integra en otro o se quita con datos, no por intuición ([ADR-0028](../adr/0028-subagentes-mecanicos-a-scripts.md)).

**Registro de hallazgos.** `/review` termina con una tabla `Agent | Severity | Verdict | Finding`: una fila por hallazgo de un agente, con `upheld` (se sostuvo al verificarlo en el código), `dismissed` (no se sostuvo) o `unverified` (sugerencia sin verificar), y una fila `none` por cada revisor que corrió sin hallazgos. `/deliver` la copia en el PR dentro de `<details><summary>Review ledger</summary>`. `node .claude/scripts/review-stats.mjs` la agrega por agente: ejecuciones, sostenidos, descartados y precisión.

**Criterio.** Con al menos 20 ejecuciones de un revisor:
- Si casi nunca tiene hallazgos sostenidos que no haya reportado ya otro revisor, es candidato a integrarse en `code-reviewer` como sección condicional (`security-reviewer`, `design-auditor`) o a quitarse.
- Si su precisión es baja (muchos `dismissed`), su prompt necesita trabajo antes que su existencia.

**Cómo cambiar un agente** (el método del artículo de ADR-0028):
1. Un set de referencia: unos 10 PRs mergeados con hallazgos conocidos (en el registro o en la revisión humana), en `docs/evals/` cuando exista. Se reproduce `/review` sobre la rama de cada PR.
2. Cambia una sola cosa: integra un agente, o cambia su prompt o su modelo.
3. Ejecuta cada caso al menos dos veces con y sin el cambio: una regresión puede aparecer en una sola ejecución.
4. Compara caso por caso, no solo el total: qué hallazgos se perdieron y cuáles aparecieron.
5. Quédate con el cambio solo si no empeora; deja el resultado en un ADR.

## Auditorías periódicas

`/audit` al cerrar cada fase del roadmap, y cada vez que `jscpd` o `knip` muestren una tendencia creciente. Incluye `review-stats.mjs`. Los hallazgos se convierten en tareas en `docs/tasks/`, no en arreglos directos.

## Memoria entre sesiones

Claude Code no recuerda sesiones anteriores. La continuidad vive en el repositorio:

| Archivo | Qué guarda |
|---|---|
| `docs/tasks/` | Especificación de cada tarea |
| GitHub Issues | Estado de cada tarea (abierto, en curso, cerrado) y comentarios de cada sesión |
| `docs/progress.md` | Contexto de las últimas sesiones: qué quedó a medias, decisiones, problemas y siguiente paso |
| `docs/adr/` | Decisiones permanentes |

Cada sesión empieza leyendo la última entrada de `docs/progress.md`; cada tarea termina con `/handoff`. Cada tarea corre en su propio `task-runner` ([ADR-0026](../adr/0026-pipeline-contexto-por-tarea.md)): encadenar tareas en un mismo contexto hace que cada turno vuelva a leer las anteriores, y la misma clase de tarea llegó a costar cinco veces más. Una decisión que solo quedó en una conversación se considera perdida.

## Límites

- Los resúmenes de subagentes pueden omitir detalles: el agente principal verifica en el código cada hallazgo bloqueante antes de actuar.
- Los subagentes de revisión no reemplazan la revisión humana de fórmulas, esquemas públicos y decisiones de diseño. `delivery-auditor`, y `plan-reviewer` en `/dev-loop`, usan el mismo modelo que el agente: son controles de calidad, no una revisión independiente ni una barrera de seguridad.
- `test-guard` es heurístico y fail-open: ayuda, pero no garantiza que ningún test se debilite; por eso `delivery-auditor` compara los tests `AC-n` con su commit de especificación.
- El agente ejecuta código del repositorio (tests, scripts de `package.json`, hooks) con las credenciales de la persona; no hay aislamiento.
