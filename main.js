// Electron main process: launches the game full screen.
const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('path');

// Keep the GPU path fast and let the radio start without a click.
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (process.env.HD_SOFTWARE_GL) { app.commandLine.appendSwitch('use-gl', 'angle'); app.commandLine.appendSwitch('use-angle', 'swiftshader'); app.commandLine.appendSwitch('enable-unsafe-swiftshader'); }

const gotLock = app.requestSingleInstanceLock(); // a second copy must quit WITHOUT opening a window (whenReady below used to run anyway)
if (!gotLock) app.quit();

let win;
function createWindow() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1600, height: 900,
    fullscreen: !process.env.HD_WINDOWED, // full screen as soon as the game opens
    backgroundColor: '#070a12', autoHideMenuBar: true, title: 'Apex Drive', show: false,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  win.once('ready-to-show', () => win.show());
  // keep the in-game "Fullscreen" switch in step with F11 / the window state
  win.on('enter-full-screen', () => { if (!win.isDestroyed()) win.webContents.send('fullscreen-changed', true); });
  win.on('leave-full-screen', () => { if (!win.isDestroyed()) win.webContents.send('fullscreen-changed', false); });
  win.loadFile('index.html');
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.type === 'keyDown' && input.key === 'F12' && process.env.HD_DEBUG) win.webContents.toggleDevTools();
  });
  if (process.env.HD_DEBUG) { win.webContents.on('console-message', (_e, level, msg) => console.log('[renderer]', msg)); }
}

ipcMain.on('quit', () => app.quit());
ipcMain.handle('set-fullscreen', (e, on) => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.setFullScreen(!!on); });
ipcMain.handle('is-fullscreen', (e) => { const w = BrowserWindow.fromWebContents(e.sender); return w ? w.isFullScreen() : false; });

if (gotLock) {
  app.whenReady().then(createWindow);
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
}
// the game never opens other windows or leaves its own page
app.on('web-contents-created', (_e, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (e, url) => { if (url !== contents.getURL()) e.preventDefault(); });
});
app.on('window-all-closed', () => app.quit());
