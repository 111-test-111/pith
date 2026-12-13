import { installBundledSkill } from './bundled-skill'

export function installImageSkill(sourceDirectory: string, directory: string): string {
  return installBundledSkill(sourceDirectory, directory, ['references/models.md', 'references/parameters.md'])
}
