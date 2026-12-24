import { app, ipcMain, nativeTheme, screen, type BrowserWindow, type BrowserWindowConstructorOptions } from 'electron'
import { PANEL_SNAP_DISTANCE, WINDOW_MIN_WIDTH, resizeEdge, windowResizeStop, type PanelLayout, type WindowResizeDTO } from '../shared/workspace-layout'
import type { DockUnreadCountDTO, WindowFocusDTO, WindowTheme } from '../shared/types'

/** Keep the real OS controls; the renderer paints the entire 52px title row. */
export function windowChromeOptions(): BrowserWindowConstructorOptions {
  if (process.platform === 'darwin') {
    return {
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 16, y: 19 },
      vibrancy: 'sidebar',
      visualEffectState: 'active',
      backgroundColor: '#00000000',
      autoHideMenuBar: true
    }
  }
  return {
    titleBarStyle: 'hidden',
    backgroundColor: opaqueFill(),
    titleBarOverlay: { ...captionColors(), height: 52 },
    autoHideMenuBar: true
  }
}

// Match the renderer's surface-base on Linux, surface-sidebar elsewhere.
function opaqueFill(): string {
  if (process.platform === 'linux') return nativeTheme.shouldUseDarkColors ? '#151517' : '#ffffff'
  return nativeTheme.shouldUseDarkColors ? '#1b1b1c' : '#f9fafb'
}

function captionColors() {
  return {
    color: process.platform === 'win32' ? opaqueFill() : '#00000000',
    symbolColor: nativeTheme.shouldUseDarkColors ? '#f9fafb' : '#0f1115'
  }
}

function updateWindowColors(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  if (process.platform !== 'darwin') {
    win.setTitleBarOverlay(captionColors())
    win.setBackgroundColor(opaqueFill())
  } else if (win.isMinimized() || !win.isVisible()) {
    win.setBackgroundColor(opaqueFill())
  }
}

export function setWindowTheme(win: BrowserWindow, theme: WindowTheme): void {
  if (theme !== 'light' && theme !== 'dark' && theme !== 'system') return
  nativeTheme.themeSource = theme
  updateWindowColors(win)
}

export function installWindowAppearanceWiring(win: BrowserWindow): void {
  const update = () => updateWindowColors(win)
  nativeTheme.on('updated', update)
  win.once('closed', () => nativeTheme.off('updated', update))
  if (process.platform !== 'darwin') return

  // NSVisualEffectView can reattach late after deminiaturizing. Keep an
  // opaque backing while hidden and restore the material before clearing it.
  const syncBackdrop = () => {
    if (win.isDestroyed()) return
    if (win.isMinimized() || !win.isVisible()) {
      win.setBackgroundColor(opaqueFill())
      win.setVibrancy(null)
    } else {
      win.setVibrancy('sidebar')
      win.setBackgroundColor('#00000000')
    }
  }
  win.on('minimize', syncBackdrop)
  win.on('hide', syncBackdrop)
  win.on('restore', syncBackdrop)
  win.on('show', syncBackdrop)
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
        width: bounds.width, edge: resizeEdge(previous, bounds),
        ...(force && { fullscreen: win.isFullScreen() })
      } satisfies WindowResizeDTO)
    }
    previous = bounds
  }
  win.on('resize', () => publish())
  win.on('move', () => publish())
  win.on('enter-full-screen', () => publish(true))
  win.on('leave-full-screen', () => publish(true))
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
