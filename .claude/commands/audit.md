---
description: Auditoría periódica de todo el repositorio (duplicación, código muerto, smells, conformidad con el diseño)
---

Auditoría completa del repositorio, no solo del diff.

1. Ejecuta `node .claude/scripts/quality-scan.mjs` (sin `--base`: todo `packages/`). Clasifica tú cada bloque duplicado como **conocimiento duplicado** (debe unificarse) o **similitud accidental** (puede quedarse), según la sección "Simplicidad" de docs/engineering/02-code-design.md.
2. Lanza en paralelo:
   - `design-auditor` sobre todos los `defaults.ts` y los paquetes de packages/analyzers
   - `docs-checker` sobre todos los exports públicos
3. Ejecuta `node .claude/scripts/review-stats.mjs` y anota, por agente revisor, ejecuciones y precisión (sección "Evaluación de los agentes" de docs/engineering/12-ai-workflow.md).
4. Consolida los hallazgos por paquete, ordenados por severidad.
5. Agrupa los que conviene resolver juntos y propone tareas concretas (una por grupo), en el formato de docs/tasks/. Si un revisor cumple el criterio de integración de "Evaluación de los agentes", propón también esa tarea.
6. No cambies código.
