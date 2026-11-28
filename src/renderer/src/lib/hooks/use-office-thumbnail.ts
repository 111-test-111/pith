import { useEffect, useState } from 'react'
import type { FileBrowserRequest } from '../../../../shared/types'

export function useOfficeThumbnail(request: FileBrowserRequest | undefined, visible: boolean) {
  const cwd = request?.cwd
  const path = request?.path
  const [cover, setCover] = useState<{ key: string; src?: string }>()
  const key = `${cwd}\0${path}`
  const current = cover?.key === key ? cover : undefined

  useEffect(() => {
    if (!visible || !cwd || !path || current) return
    const id = crypto.randomUUID()
    let active = true
    const finish = (src?: string) => { if (active) setCover({ key, src }) }
    void window.pi.prepareOfficePreview({ cwd, path, id, purpose: 'cover' })
      .then(result => finish(result.thumbnail), () => finish())
    return () => { active = false; window.pi.releaseOfficePreview(id) }
  }, [cwd, path, key, visible, current])

  return current?.src
}
