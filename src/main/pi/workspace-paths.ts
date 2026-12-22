import { dirname, relative, resolve } from 'node:path'

/** The search worker receives these paths from main, without loading Pi or Electron. */
export interface WorkspacePaths { root: string; legacy: string }

export function isWorkspacePath(cwd: string, paths: WorkspacePaths): boolean {
  return !relative(paths.legacy, cwd) || !relative(paths.root, cwd) || !relative(paths.root, dirname(resolve(cwd)))
}
