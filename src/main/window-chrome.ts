import { app, ipcMain, nativeTheme, screen, type BrowserWindow, type BrowserWindowConstructorOptions } from 'electron'
import { PANEL_SNAP_DISTANCE, WINDOW_MIN_WIDTH, resizeEdge, windowResizeStop, type PanelLayout, type WindowResizeDTO } from '../shared/workspace-layout'
import type { DockUnreadCountDTO, WindowFocusDTO, WindowTheme } from '../shared/types'

/** Keep the real OS controls; the renderer paints the entire 52px title row. */
export function windowChromeOptions(): BrowserWindowConstructorOptions {
  return {
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin'
      ? {
          trafficLightPosition: { x: 16, y: 19 },
          // Real under-window transparency for the glass title row/sidebar:
          // the whole window is a vibrancy surface, and content regions paint
          // their own opaque backgrounds. The material shows through the two
          // translucent chrome regions (styles.css gates the page
          // background on data-platform='darwin'). 'active' keeps the effect
          // from dimming when the window loses focus.
          vibrancy: 'under-window',
          visualEffectState: 'active'
        }
      : { titleBarOverlay: { color: '#00000000', symbolColor: symbolColor(), height: 52 } }),
    autoHideMenuBar: true
  }
}

function symbolColor(): string {
  return nativeTheme.shouldUseDarkColors ? '#eeeeef' : '#24262b'
}

export function setWindowTheme(win: BrowserWindow, theme: WindowTheme): void {
  if (theme !== 'light' && theme !== 'dark' && theme !== 'system') return
  nativeTheme.themeSource = theme
  if (process.platform !== 'darwin') win.setTitleBarOverlay({ symbolColor: symbolColor() })
}

/** Only manual macOS/Windows resizes can be held at the physical window edge.
 * Tiling, programmatic bounds and other platforms still fit in the renderer. */
export function installWindowResizeWiring(win: BrowserWindow): void {
  const frame = Math.max(0, win.getBounds().width - win.getContentBounds().width)
  if (frame) win.setMinimumSize(WINDOW_MIN_WIDTH + frame, win.getMinimumSize()[1])
  const contents = win.webContents
  // Chromium can publish the new inner width before screenX updates. Read
  // position and size atomically here, also refreshing the anchor on moves.
  let previous = win.getContentBounds()
  const publish = (force = false) => {
    if (win.isDestroyed() || contents.isDestroyed()) return
    const bounds = win.getContentBounds()
    if (force || bounds.width !== previous.width) {
      contents.send('window:resizeState', {
        width: bounds.width, edge: resizeEdge(previous, bounds)
      } satisfies WindowResizeDTO)
    }
    previous = bounds
  }
  win.on('resize', () => publish())
  win.on('move', () => publish())
  contents.ipc.on('window:requestResizeState', (event) => {
    if (event.senderFrame === contents.mainFrame) publish(true)
  })
  let panels: PanelLayout | null = null
  contents.ipc.on('window:panelWidths', (event, value: PanelLayout | null) => {
    if (event.senderFrame !== contents.mainFrame) return
    panels = value && Number.isSafeInteger(value.left) && value.left >= 0 &&
      Number.isSafeInteger(value.right) && value.right >= 0 ? value : null
  })
  win.on('will-resize', (event, proposed, details) => {
    if (!panels || (!panels.left && !panels.right)) return
    const current = win.getBounds()
    if (proposed.width >= current.width) return
    // On macOS Electron reports "right" for either horizontal edge.
    const left = process.platform === 'darwin'
      ? screen.getCursorScreenPoint().x < current.x + current.width / 2
      : details.edge.includes('left')
    const stop = windowResizeStop(panels, left ? 'left' : 'right') + frame
    if (current.width >= stop && proposed.width < stop && proposed.width > stop - PANEL_SNAP_DISTANCE) {
      event.preventDefault()
    }
  })
}

export function installWindowFocusWiring(win: BrowserWindow): void {
  if (process.platform !== 'darwin') return
  const contents = win.webContents
  const publishFocus = (): void => {
    if (win.isDestroyed() || contents.isDestroyed()) return
    contents.send('window:focusState', { focused: app.isActive() && win.isFocused() } satisfies WindowFocusDTO)
  }
  contents.ipc.on('window:requestFocusState', (event) => {
    if (event.senderFrame === contents.mainFrame) publishFocus()
  })
  win.on('focus', publishFocus)
  win.on('blur', publishFocus)
  app.on('did-become-active', publishFocus)
  app.on('did-resign-active', publishFocus)
  win.once('closed', () => {
    app.off('did-become-active', publishFocus)
    app.off('did-resign-active', publishFocus)
  })
}

export function registerDockUnreadCountIpc(mainWindow: () => BrowserWindow | null): void {
  const dock = app.dock
  if (!dock) return
  ipcMain.on('app:setDockUnreadCount', ({ sender, senderFrame }, update: DockUnreadCountDTO) => {
    if (sender !== mainWindow()?.webContents || senderFrame !== sender.mainFrame) return
    const count = update?.count
    if (!Number.isSafeInteger(count) || count < 0) return
    dock.setBadge(count > 0 ? String(count) : '')
  })
}
