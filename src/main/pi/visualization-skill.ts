import { installBundledSkill } from './bundled-skill'

/** The shipped reference set. Installation and the offline consistency check
 * read this one list so a new reference cannot be documented but never
 * installed. */
export const VISUALIZATION_SKILL_REFERENCES = [
  'references/charts.md', 'references/advanced-charts.md', 'references/diagrams.md',
  'references/diagnostics.md', 'references/maps.md', 'references/examples.md',
  'references/office-templates.md', 'references/development-templates.md', 'references/math-templates.md',
  'references/writing-templates.md', 'references/function-plots.md', 'references/geometry.md'
] as const

export function installVisualizationSkill(sourceDirectory: string, directory: string): string {
  return installBundledSkill(sourceDirectory, directory, VISUALIZATION_SKILL_REFERENCES)
}
