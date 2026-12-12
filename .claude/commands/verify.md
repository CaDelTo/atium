---
description: Ejecuta la verificación con verify-summary.mjs y muestra el resumen
argument-hint: "[paquete opcional]"
---

Ejecuta `node .claude/scripts/verify-summary.mjs`. Si recibes `$ARGUMENTS`, limita la verificación a ese paquete con `--filter $ARGUMENTS` (formato y lint siguen siendo de todo el repo). No uses un subagente: el script ya devuelve el resumen compacto por herramienta (ADR-0028).

El script ejecuta todos los pasos aunque falle uno, así que una ronda muestra todos los problemas. Muestra su resumen tal cual. Si falla, propone el orden en que conviene arreglar los problemas (primero tipos, luego lint, luego tests). Este comando no arregla nada: en el pipeline de entrega (puerta 1), quien implementa corrige y vuelve a ejecutar `/verify`, como máximo 3 rondas.

Antes de `/review` y de `/deliver` vale solo la verificación completa, sin `--filter`.
