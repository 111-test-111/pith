import { lstat, realpath } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import type { GitRepository } from '../../shared/git'
import { GitFailure } from './errors'
import { parseStatus } from './parse'
import { MAX_FILES, trimLine } from './repository'
import type { GitRunner } from './runner'
import type { GitStatistics } from './statistics'

/** A gitfile also occurs in submodules. Only linked worktrees redirect
 * their common metadata via a commondir file. */
async function isLinkedWorktree(runner: GitRunner, root: string): Promise<boolean> {
  if (!(await lstat(join(root, '.git'))).isFile()) return false
  const dir = await runner.run(root, ['rev-parse', '--absolute-git-dir'])
  return lstat(join(trimLine(dir.stdout), 'commondir')).then(stat => stat.isFile(), () => false)
}

/** Both automatic reads disable external helpers. The session summary covers
 * the whole checkout like the Git pane, the file tree only its own folder. */
export async function readTreeStatus(runner: GitRunner, statistics: GitStatistics, cwd: string, scope: 'folder' | 'repository'): Promise<Pick<GitRepository, 'branch' | 'head' | 'files'> & { linked: boolean }> {
  const top = await runner.run(cwd, ['rev-parse', '--show-toplevel'], { accept: [128] })
  if (top.code !== 0) throw new GitFailure('not-repository')
  const root = await realpath(trimLine(top.stdout))
  const linked = scope === 'repository' && await isLinkedWorktree(runner, root)
  const folder = scope === 'folder' ? relative(root, cwd).split(sep).join('/') : ''
  const prefix = folder ? `${folder}/` : ''
  const paths = folder ? [folder] : []
  // Disable repository-configured clean filters and fsmonitor for automatic reads.
  const filterKeys = await runner.run(root, ['config', '--null', '--name-only', '--get-regexp', '^filter\\..*\\.(clean|process|required)$'], { accept: [1], strictUtf8: true })
  const config = ['-c', 'core.fsmonitor=false', '-c', 'diff.autoRefreshIndex=false', '-c', 'diff.ignoreSubmodules=dirty']
  for (const key of new Set(filterKeys.stdout.split('\0').filter(Boolean))) {
    config.push('-c', `${key}=${key.endsWith('.required') ? 'false' : ''}`)
  }
  const options = scope === 'folder' ? ['--no-renames'] : ['--branch', '--no-ahead-behind']
  const status = await runner.run(root, [...config, 'status', '--porcelain=v2', '--untracked-files=all', ...options, '--ignore-submodules=dirty', '-z', '--', ...paths], { strictUtf8: true })
  const { branch, head, files } = parseStatus(status.stdout)
  if (files.length > MAX_FILES) throw new GitFailure('output-limit')
  const visible = scope === 'repository' ? files : files.filter(file => file.path.startsWith(prefix) && !file.path.slice(prefix.length).split('/').some(name => name === '.git' || name === '.DS_Store'))
  if (!visible.length) return { branch, head, linked, files: [] }
  // Counts are optional. A changing checkout or an oversized numstat result
  // can still report the status from the completed porcelain read.
  const counted = await statistics.files({ root, files: visible }, { config, paths }).catch(() => visible)
  return { branch, head, linked, files: prefix ? counted.map(file => ({ ...file, path: file.path.slice(prefix.length) })) : counted }
}
