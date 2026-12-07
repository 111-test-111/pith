import { useEffect, useRef, useState } from 'react'
import { useI18n } from '@/i18n'
import type { FileTab } from '@/state/file-browser-store'
import type { TexEngine, TexPreviewState } from '../../../../shared/tex-preview'
import { FilePdf } from './FilePdf'
import { FilePreviewNotice } from './FilePreviewNotice'

const LOADING: TexPreviewState = { state: 'loading' }
const ENGINE: Record<TexEngine, string> = { pdflatex: 'pdfLaTeX', xelatex: 'XeLaTeX', lualatex: 'LuaLaTeX' }

export function useTexPreview(tab: FileTab | undefined, active: boolean, refresh: number) {
  const { cwd, path } = tab ?? {}
  const key = cwd && path ? `${cwd}\0${path}` : undefined
  const viewer = useRef<string | undefined>(undefined)
  const [update, setUpdate] = useState<{ key: string; preview: TexPreviewState }>()

  useEffect(() => {
    setUpdate(undefined)
    if (!key || !cwd || !path) return
    const id = crypto.randomUUID()
    viewer.current = id
    const unsubscribe = window.pi.onTexPreviewState(next => {
      if (next.id === id) setUpdate({ key, preview: next.preview })
    })
    window.pi.openTexPreview({ cwd, path, id })
    return () => {
      unsubscribe()
      window.pi.releaseTexPreview(id)
      viewer.current = undefined
    }
  }, [key, cwd, path])

  useEffect(() => {
    if (viewer.current) window.pi.setTexPreviewActive(viewer.current, active)
  }, [cwd, path, active, refresh])

  const recompile = () => {
    const id = viewer.current
    if (!key || !id) return
    setUpdate({ key, preview: LOADING })
    window.pi.recompileTexPreview(id)
  }
  return { preview: update && update.key === key ? update.preview : LOADING, recompile }
}

export function FileTex({ tab, preview, onOpenFile }: { tab: FileTab; preview: TexPreviewState; onOpenFile?: (path: string) => void }) {
  const { t } = useI18n()
  let content
  if (preview.state === 'ready') content = <FilePdf tab={tab} source={preview.pdf} onOpenFile={onOpenFile} />
  else if (preview.state === 'loading') content = <FilePreviewNotice loading message={t('files.tex.preparing')} />
  else {
    switch (preview.error) {
      case 'engineMissing':
        content = <FilePreviewNotice message={preview.engine
          ? t('files.tex.engineMissingNamed', { engine: ENGINE[preview.engine] }) : t('files.tex.engineMissing')} />
        break
      case 'dependencyMissing':
        content = <FilePreviewNotice message={t('files.tex.dependencyMissing', { name: preview.name })} />
        break
      case 'sandboxUnavailable':
        content = <FilePreviewNotice message={t('files.tex.sandboxUnavailable')} />
        break
      case 'timeout':
        content = <FilePreviewNotice message={t('files.tex.timeout')} />
        break
      case 'compilationFailed':
        content = <FilePreviewNotice message={preview.detail
          ? preview.line ? t('files.tex.errorLine', { line: preview.line, detail: preview.detail })
            : t('files.tex.errorDetail', { detail: preview.detail })
          : t('files.tex.failed')} />
        break
      default:
        content = <FilePreviewNotice error={preview.error} />
    }
  }
  return <div data-tex-preview={preview.state} className="flex min-h-0 flex-1 flex-col">{content}</div>
}
