/** Ignore old built-in calls, including ones interrupted before a receipt arrived. */
export function isRetiredTool(name: string): boolean {
  return name === 'jev_decide' || name === 'pith_semantic_search'
}
