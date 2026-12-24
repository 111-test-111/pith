import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

const statuses = {
  M: { color: 'text-warn-text', key: 'modified' },
  A: { color: 'text-git-tree-added', key: 'added' },
  '?': { color: 'text-git-tree-added', key: 'untracked' },
  D: { color: 'text-git-tree-removed', key: 'deleted' },
  R: { color: 'text-info-text', key: 'renamed' },
  C: { color: 'text-info-text', key: 'copied' },
  T: { color: 'text-git-tree-type', key: 'typeChanged' },
  U: { color: 'text-git-tree-conflict', key: 'conflicted' },
} as const
export function GitStatus({ status, conflict = false }: { status: string; conflict?: boolean }) {
  const { t } = useI18n(), item = statuses[(conflict ? 'U' : status[0]) as keyof typeof statuses]
  return <span data-git-status={status} className={cn('shrink-0 font-mono text-xs', item?.color ?? 'text-muted-foreground')} title={item ? t(`git.status.${item.key}`) : status}>{status}</span>
}
