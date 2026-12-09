const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

function getLogsDir() {
  const baseDir = process.env.PORTABLE_EXECUTABLE_DIR || app.getPath('userData');
  const logsDir = path.join(baseDir, 'logs');
  fs.mkdirSync(logsDir, { recursive: true });
  return logsDir;
}

function sanitizeDateKey(dateKey) {
  const cleaned = String(dateKey || '').replace(/[^0-9-]/g, '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    return cleaned;
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 420,
    height: 860,
    minWidth: 340,
    minHeight: 560,
    resizable: true,
    autoHideMenuBar: true,
    title: 'Driver ELD Dashboard',
    backgroundColor: '#0b0e14',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    win.loadURL(devServerUrl);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

ipcMain.handle('log:writeDay', async (_event, args) => {
  try {
    const { dateKey, payload, textSummary } = args || {};
    const safeDate = sanitizeDateKey(dateKey);
    const logsDir = getLogsDir();
    const jsonPath = path.join(logsDir, `${safeDate}.json`);
    const txtPath = path.join(logsDir, `${safeDate}.txt`);

    await fs.promises.writeFile(
      jsonPath,
      JSON.stringify(payload ?? {}, null, 2),
      'utf8'
    );
    await fs.promises.writeFile(
      txtPath,
      typeof textSummary === 'string' ? textSummary : '',
      'utf8'
    );

    return { ok: true, dir: logsDir, jsonPath, txtPath };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
});

ipcMain.handle('log:openFolder', async () => {
  try {
    const logsDir = getLogsDir();
    const openError = await shell.openPath(logsDir);
    if (openError) {
      return { ok: false, dir: logsDir, error: openError };
    }
    return { ok: true, dir: logsDir };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
