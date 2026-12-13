---
description: Revisión completa de los cambios actuales con subagentes en paralelo
argument-hint: "[ref base, por defecto origin/main]"
---

Revisa los cambios actuales contra el ref `$ARGUMENTS`. Si está vacío, ejecuta `git fetch origin` y usa `origin/main`: el `main` local puede estar desactualizado, sobre todo dentro de un worktree.

En una rama de tarea, lo pendiente debe estar commiteado antes de empezar (Conventional Commits, nunca `--no-verify`): `delivery-auditor` exige el árbol limpio.

1. **Datos mecánicos, sin subagentes** (ADR-0028):
   - Archivos cambiados: `git diff --name-only <ref>...HEAD`.
   - `node .claude/scripts/quality-scan.mjs --base <ref>`: duplicación, código sin usar y smells de los archivos cambiados.
   - Solo si cambian archivos en packages/adapters, packages/storage, packages/suite-index, packages/cli o carpetas `bench/`: `node .claude/scripts/bench-compare.mjs --base <ref>`. Compara tú cada benchmark con su presupuesto en docs/design/01-requirements.md (sección 7) y docs/engineering/05-performance.md; uno sin presupuesto queda `SIN PRESUPUESTO` y no cambia el estado. Una `REGRESSION` o un `FUERA DE PRESUPUESTO` es un hallazgo importante.
2. **Revisores en paralelo**, pasando a cada uno el ref y la lista de archivos:
   - `code-reviewer`, con además la salida de `quality-scan.mjs`.
   - `delivery-auditor`, si la rama es de una tarea (`<tipo>/<n>-<nombre>`), con además el issue `N` y el primer commit de especificación si hubo TDD (`git log --format=%H --reverse --grep='^test(.*): specify' <ref>..HEAD`).
   - `security-reviewer`, solo si cambian archivos en packages/storage, packages/adapters, packages/cli, packages/reporters, packages/core/src/redact, packages/github-action o .github/.
   - `design-auditor`, solo si cambian archivos `defaults.ts`, packages/core/src/scoring, packages/core/src/fingerprint o packages/analyzers.
3. Consolida un solo reporte, con el veredicto de `delivery-auditor` y su tabla `criterio → evidencia` al principio, con el formato de docs/engineering/11-code-review.md, sin duplicar hallazgos que reporten varios agentes.
4. **Verifica tú mismo cada hallazgo bloqueante e importante** abriendo el código antes de incluirlo; descarta los que no se sostengan.
5. **Registro de hallazgos** al final del reporte, para la evaluación de los agentes (docs/engineering/12-ai-workflow.md, "Evaluación de los agentes"). Una fila por hallazgo, y una fila con veredicto `none` por cada revisor que corrió sin hallazgos:

   ```markdown
   | Agent | Severity | Verdict | Finding |
   |---|---|---|---|
   | code-reviewer | blocking | upheld | packages/core/src/a.ts:42 — broken se evalúa después de flaky |
   | security-reviewer | — | none | — |
   ```

   - `Severity`: `blocking`, `important` o `suggestion`.
   - `Verdict`: `upheld` (se sostuvo al verificarlo), `dismissed` (no se sostuvo) o `unverified` (sugerencias que no verificaste).
   - Los hallazgos mecánicos de `quality-scan.mjs` y `bench-compare.mjs` no van al registro: no son de un agente.
   - En una segunda ronda, la tabla acumula las filas de ambas rondas.
6. **Aprobación de la entrega:** si `delivery-auditor` respondió `APROBADO`, ejecuta `node .claude/scripts/delivery-approval.mjs <N>`. Sin esa marca, `open-pr.mjs` no publica la rama.
7. No corrijas nada dentro de este comando. Fuera de él, en el pipeline de entrega (docs/engineering/12-ai-workflow.md, puerta 2), los bloqueantes, los importantes y los motivos de un `RECHAZADO` se corrigen o se justifican por escrito; las correcciones pasan `/verify` y una segunda pasada de `code-reviewer`, y también de `delivery-auditor` si había rechazado (con el reporte de esta ronda). Si hay una persona en la sesión, termina preguntando qué hallazgos corregir.
