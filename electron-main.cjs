'use strict'

const { app, BrowserWindow, screen, ipcMain, Menu } = require('electron')
const { spawn } = require('child_process')
const path = require('path')

const PANEL_WIDTH = 420
const TRIGGER_STRIP = 3
const MOUSE_TRIGGER_PX = 6
const MOUSE_LEAVE_MARGIN = 40
const HIDE_DELAY = 600
const ANIM_DURATION = 220
const ANIM_FPS = 60

let mainWindow = null
let serverProcess = null
let isVisible = false
let isFullscreen = false
let hideTimer = null
let animInterval = null
let windowFocused = false

// ─── Server ──────────────────────────────────────────────────────────────────

function startServer() {
  return new Promise((resolve) => {
    serverProcess = spawn('node', ['server.js'], {
      cwd: __dirname,
      env: { ...process.env },
    })

    let resolved = false
    const done = () => { if (!resolved) { resolved = true; resolve() } }

    serverProcess.stdout.on('data', (data) => {
      const text = data.toString()
      if (/300\d/.test(text) || /listen|started|running/i.test(text)) {
        setTimeout(done, 150)
      }
    })

    serverProcess.stderr.on('data', () => {})
    setTimeout(done, 3000)
  })
}

// ─── Geometry (RIGHT side) ───────────────────────────────────────────────────

function getWorkArea() {
  return screen.getPrimaryDisplay().workArea
}

function hiddenX() {
  const wa = getWorkArea()
  return wa.x + wa.width - TRIGGER_STRIP
}

function visibleX() {
  const wa = getWorkArea()
  return wa.x + wa.width - PANEL_WIDTH
}

// ─── Animation ───────────────────────────────────────────────────────────────

function animateTo(targetX) {
  if (animInterval) { clearInterval(animInterval); animInterval = null }
  if (!mainWindow || mainWindow.isDestroyed()) return

  const bounds = mainWindow.getBounds()
  const startX = bounds.x
  const startY = bounds.y
  const distance = targetX - startX

  if (!Number.isFinite(startX) || !Number.isFinite(startY) || !Number.isFinite(targetX)) return

  if (Math.abs(distance) < 2) {
    mainWindow.setPosition(Math.round(targetX), Math.round(startY))
    return
  }

  const steps = Math.max(1, Math.round(ANIM_DURATION / (1000 / ANIM_FPS)))
  let step = 0

  animInterval = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      clearInterval(animInterval)
      animInterval = null
      return
    }

    step++
    const t = step / steps
    const eased = 1 - Math.pow(1 - t, 3)
    const newX = Math.round(startX + distance * eased)

    if (!Number.isFinite(newX) || !Number.isFinite(startY)) {
      clearInterval(animInterval)
      animInterval = null
      return
    }

    try {
      mainWindow.setPosition(newX, Math.round(startY))
    } catch {
      clearInterval(animInterval)
      animInterval = null
      return
    }

    if (step >= steps) {
      clearInterval(animInterval)
      animInterval = null
      try { mainWindow.setPosition(Math.round(targetX), Math.round(startY)) } catch {}
    }
  }, 1000 / ANIM_FPS)
}

// ─── Show / Hide ─────────────────────────────────────────────────────────────

function showPanel() {
  if (isVisible) return
  isVisible = true
  cancelHide()
  animateTo(visibleX())
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.focus()
  }
}

function hidePanel() {
  if (!isVisible) return
  isVisible = false
  animateTo(hiddenX())
}

function cancelHide() {
  if (hideTimer) { clearTimeout(hideTimer); hideTimer = null }
}

function scheduleHide() {
  if (hideTimer) return
  hideTimer = setTimeout(() => {
    hideTimer = null
    if (!windowFocused) hidePanel()
  }, HIDE_DELAY)
}

function togglePanel() {
  if (isVisible) hidePanel()
  else showPanel()
}

// ─── Window ──────────────────────────────────────────────────────────────────

function createWindow() {
  const wa = getWorkArea()

  mainWindow = new BrowserWindow({
    width: PANEL_WIDTH,
    height: wa.height,
    x: hiddenX(),
    y: wa.y,
    frame: false,
    transparent: false,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: false,
    hasShadow: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  })

  mainWindow.loadURL('http://localhost:3000?electron=1')
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  mainWindow.setAlwaysOnTop(true, 'floating')

  if (process.platform === 'darwin') {
    mainWindow.setWindowButtonVisibility(false)
  }

  mainWindow.on('focus', () => {
    windowFocused = true
    cancelHide()
  })

  mainWindow.on('blur', () => {
    windowFocused = false
  })

  mainWindow.webContents.on('did-fail-load', () => {
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.loadURL('http://localhost:3000?electron=1')
      }
    }, 1000)
  })
}

// ─── App Menu ────────────────────────────────────────────────────────────────

function createAppMenu() {
  const template = [
    {
      label: 'Neiled.AI',
      submenu: [
        {
          label: '显示 / 隐藏面板',
          accelerator: 'CmdOrCtrl+Shift+Space',
          click: togglePanel,
        },
        { type: 'separator' },
        { label: '退出 Neiled.AI', accelerator: 'CmdOrCtrl+Q', role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

// ─── Mouse Tracking ──────────────────────────────────────────────────────────

function startMouseTracking() {
  setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || isFullscreen) return

    const { x: mouseX } = screen.getCursorScreenPoint()
    const wa = getWorkArea()
    const rightEdge = wa.x + wa.width
    const panelLeft = rightEdge - PANEL_WIDTH

    if (!isVisible) {
      if (mouseX >= rightEdge - MOUSE_TRIGGER_PX) {
        showPanel()
      }
    } else {
      if (windowFocused) {
        cancelHide()
      } else if (mouseX < panelLeft - MOUSE_LEAVE_MARGIN) {
        scheduleHide()
      } else if (mouseX >= panelLeft) {
        cancelHide()
      }
    }
  }, 50)
}

// ─── Fullscreen ──────────────────────────────────────────────────────────────

function enterFullscreen() {
  if (!mainWindow || mainWindow.isDestroyed()) return
  isFullscreen = true
  cancelHide()
  if (animInterval) { clearInterval(animInterval); animInterval = null }

  const wa = getWorkArea()
  mainWindow.setAlwaysOnTop(false)
  mainWindow.setResizable(true)
  mainWindow.setBounds({ x: wa.x, y: wa.y, width: wa.width, height: wa.height })
  mainWindow.webContents.send('fullscreen-changed', true)
}

function exitFullscreen() {
  if (!mainWindow || mainWindow.isDestroyed()) return
  isFullscreen = false
  const wa = getWorkArea()

  mainWindow.setResizable(false)
  mainWindow.setAlwaysOnTop(true, 'floating')
  mainWindow.setBounds({ x: visibleX(), y: wa.y, width: PANEL_WIDTH, height: wa.height })
  isVisible = true
  mainWindow.webContents.send('fullscreen-changed', false)
}

// ─── IPC ─────────────────────────────────────────────────────────────────────

ipcMain.on('hide-panel', () => { if (!isFullscreen) hidePanel() })
ipcMain.on('toggle-panel', () => { if (!isFullscreen) togglePanel() })
ipcMain.on('toggle-fullscreen', () => {
  if (isFullscreen) exitFullscreen()
  else enterFullscreen()
})
ipcMain.on('quit-app', () => { app.quit() })

// ─── App Lifecycle ────────────────────────────────────────────────────────────

app.whenReady().then(async () => {
  createAppMenu()
  await startServer()
  createWindow()
  startMouseTracking()
})

app.on('activate', () => {
  togglePanel()
})

app.on('before-quit', () => {
  if (serverProcess) serverProcess.kill()
})

app.on('window-all-closed', () => {
  if (serverProcess) serverProcess.kill()
  app.quit()
})
