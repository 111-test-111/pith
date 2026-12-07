import type { BrowserWindow, IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import type { TexPreviewRequest, TexPreviewUpdate } from '../shared/tex-preview'
import { texPreviews } from './tex-preview'

export function installTexPreviewWiring(window: BrowserWindow, previews = texPreviews): void {
  const contents = window.webContents
  const owner = contents.id
  const fromShell = (event: IpcMainEvent | IpcMainInvokeEvent) =>
    !contents.isDestroyed() && event.senderFrame === contents.mainFrame
  const publish = (update: TexPreviewUpdate) => {
    if (!contents.isDestroyed()) contents.send('files:texPreviewState', update)
  }
  contents.ipc.on('files:openTexPreview', (event, request: TexPreviewRequest) => {
    if (!fromShell(event)) return
    const failure = previews.open(owner, request, publish)
    if (failure && typeof request?.id === 'string') publish({ id: request.id, preview: { state: 'error', ...failure } })
  })
  contents.ipc.on('files:setTexPreviewActive', (event, id: string, active: boolean) => {
    if (fromShell(event)) previews.setActive(owner, id, active)
  })
  contents.ipc.on('files:recompileTexPreview', (event, id: string) => {
    if (fromShell(event)) previews.recompile(owner, id)
  })
  contents.ipc.on('files:releaseTexPreview', (event, id: string) => {
    if (fromShell(event)) previews.release(owner, id)
  })
  contents.ipc.handle('files:texPdfRange', (event, id: string, begin: number, end: number) => {
    if (!fromShell(event)) throw new Error('Invalid TeX PDF request')
    return previews.range(owner, id, begin, end)
  })

  const release = () => previews.releaseOwner(owner)
  contents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
    if (isMainFrame && !isSameDocument) release()
  })
  contents.on('render-process-gone', release)
  contents.once('destroyed', release)
}
