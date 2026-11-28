import { useEffect, useMemo, useState } from 'react'
import type { FileSearchOptions } from '../../../../shared/file-search'
import type { FileTreeSearchDTO } from '../../../../shared/types'

export function useFileTreeSearch(root: string, query: string, options: FileSearchOptions | undefined, refresh: number, active: boolean) {
  const request = useMemo(() => query && options ? { cwd: root, query, options } : undefined, [root, query, options, refresh])
  const [value, setValue] = useState<{ request: NonNullable<typeof request>; result: FileTreeSearchDTO }>()
  useEffect(() => {
    if (!active || !request) return
    let cancelled = false
    let id: string | undefined
    const publish = (result: FileTreeSearchDTO) => {
      if (!cancelled) setValue({ request, result })
    }
    const timer = setTimeout(() => {
      id = crypto.randomUUID()
      void window.pi.searchFileTree({ ...request, id }).then(publish, () => publish({ paths: [], truncated: false, error: 'unavailable' }))
    }, 150)
    return () => {
      cancelled = true
      clearTimeout(timer)
      if (id) window.pi.cancelFileTreeSearch(id)
    }
  }, [active, request])
  return value?.request === request ? value?.result : undefined
}
