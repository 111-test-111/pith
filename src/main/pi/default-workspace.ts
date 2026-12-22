import { getAgentDir, SessionManager } from '@earendil-works/pi-coding-agent'
import { app } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { isWorkspacePath, type WorkspacePaths } from './workspace-paths'
import { readDiskSubagentRuns } from './subagents/protocol'

export function workspacePaths(): WorkspacePaths {
  return { root: resolve(getAgentDir(), 'workspaces'), legacy: join(app.getPath('userData'), 'workspace') }
}

export function isDefaultWorkspace(cwd: string): boolean {
  return isWorkspacePath(cwd, workspacePaths())
}

function stableKey(id: string): string {
  return createHash('sha256').update(id).digest('hex').slice(0, 32)
}

export async function createTaskWorkspace(): Promise<string> {
  const { root } = workspacePaths()
  await mkdir(root, { recursive: true })
  const cwd = join(root, randomUUID())
  await mkdir(cwd)
  return cwd
}

export async function roomWorkspace(roomId: string): Promise<string> {
  const cwd = join(workspacePaths().root, 'room-' + stableKey(roomId))
  await mkdir(cwd, { recursive: true })
  return cwd
}

/** Preserve the original JSONL, its ID, and parent references. Legacy files
 * have no reliable owner, so never copy shared contents into a new task. */
export function sessionWorkspace(manager: SessionManager): string {
  const cwd = manager.getCwd()
  const { root, legacy } = workspacePaths()
  if (relative(legacy, cwd) && relative(root, cwd)) return cwd
  const child = readDiskSubagentRuns(manager.getEntries()).at(-1)
  const owner = child?.start.parentSessionId ?? manager.getSessionId()
  return join(root, 'legacy-' + stableKey(owner))
}

export async function prepareSessionWorkspace(manager: SessionManager): Promise<SessionManager> {
  const target = sessionWorkspace(manager)
  if (!isDefaultWorkspace(target)) return manager
  await mkdir(target, { recursive: true })
  return target === manager.getCwd() ? manager : SessionManager.open(manager.getSessionFile()!, undefined, target)
}
