import { ipcMain, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import type { OfficePreviewRequest } from '../shared/office-preview'
import { officePreviews } from './office-preview'
import { loadSettings, saveSettings } from './settings'

export function registerOfficePreviewPreferences(broadcast: (channel: string, enabled: boolean) => void, previews = officePreviews): void {
  previews.setEnabled(loadSettings().officePreviewEnabled)
  ipcMain.handle('app:officePreviewEnabled', () => loadSettings().officePreviewEnabled)
  ipcMain.handle('app:setOfficePreviewEnabled', (_event, enabled: unknown) => {
    if (typeof enabled !== 'boolean') throw new TypeError('Invalid Office preview setting')
    saveSettings({ ...loadSettings(), officePreviewEnabled: enabled })
    previews.setEnabled(enabled)
    broadcast('app:officePreviewEnabledChanged', enabled)
    return enabled
  })
}

export function installOfficePreviewWiring(window: BrowserWindow, previews = officePreviews): void {
  const contents = window.webContents
  const owner = contents.id
  const fromShell = (event: IpcMainEvent | IpcMainInvokeEvent) =>
    !contents.isDestroyed() && event.senderFrame === contents.mainFrame
  contents.ipc.handle('files:officePreview', (event, request: OfficePreviewRequest) =>
    fromShell(event) ? previews.prepare(owner, request) : { error: 'invalid' })
  contents.ipc.handle('files:officePdfRange', (event, id: string, begin: number, end: number) => {
    if (!fromShell(event)) throw new Error('Invalid Office PDF request')
    return previews.range(owner, id, begin, end)
  })
  contents.ipc.on('files:releaseOfficePreview', (event, id: string) => {
    if (fromShell(event)) previews.release(owner, id)
  })

  const closePreviews = () => previews.releaseOwner(owner)
  contents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
    if (isMainFrame && !isSameDocument) closePreviews()
  })
  contents.on('render-process-gone', closePreviews)
  contents.once('destroyed', closePreviews)
}
