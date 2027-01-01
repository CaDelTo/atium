/**
 * Sorts names or paths and drops the repeated ones.
 *
 * @param names - The names, in any order.
 * @returns The names, once each, in code-unit order.
 */
export function sortedNames(names: readonly string[]): string[] {
  // Code-unit order, the same on every machine, unlike `localeCompare`.
  return [...new Set(names)].sort((a, b) => (a < b ? -1 : Number(a > b)));
}
