const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');
const http = require('http');

let mainWindow = null;

function writeStartupLog(msg) {
  try {
    const logDir = app.getPath('userData');
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, 'desktop-startup.log'), `[${new Date().toISOString()}] ${msg}\n`);
  } catch (e) {}
}

function getBackendRoot() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'backend');
  }
  return path.resolve(__dirname, '../backend');
}

function getFrontendDistPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'frontend-dist');
  }
  return path.resolve(__dirname, '../frontend/dist');
}

function findFreePort(preferredPort = 5001) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => {
      const fallback = net.createServer();
      fallback.listen(0, '127.0.0.1', () => {
        const port = fallback.address().port;
        fallback.close(() => resolve(port));
      });
    });
    tester.once('listening', () => {
      tester.close(() => resolve(preferredPort));
    });
    tester.listen(preferredPort, '127.0.0.1');
  });
}

function waitForHealth(port, retries = 45) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const poll = () => {
      attempts += 1;
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        if (res.statusCode === 200) {
          resolve(true);
        } else if (attempts < retries) {
          setTimeout(poll, 300);
        } else {
          reject(new Error(`Local server health check returned ${res.statusCode}`));
        }
      });
      req.on('error', () => {
        if (attempts < retries) {
          setTimeout(poll, 300);
        } else {
          reject(new Error('Local server did not respond in time'));
        }
      });
    };
    poll();
  });
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 840,
    minWidth: 1024,
    minHeight: 680,
    title: 'Disha Machinery ERP',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#f8fafc',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.loadURL(`http://127.0.0.1:${port}`);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function bootstrap() {
  try {
    const backendRoot = getBackendRoot();
    const frontendDist = getFrontendDistPath();

    writeStartupLog(`Booting: backendRoot=${backendRoot}, frontendDist=${frontendDist}`);

    if (!fs.existsSync(path.join(frontendDist, 'index.html'))) {
      throw new Error(`Built frontend files not found at:\n${frontendDist}`);
    }

    const userDataDir = app.getPath('userData');
    fs.mkdirSync(userDataDir, { recursive: true });
    const sqliteFile = path.join(userDataDir, 'disha-machinary.db');
    const serverPort = await findFreePort(Number(process.env.PORT || 5001));
    writeStartupLog(`Port selected: ${serverPort}, SQLite: ${sqliteFile}`);

    process.env.PORT = String(serverPort);
    process.env.HOST = '127.0.0.1';
    process.env.APP_MODE = 'local';
    process.env.DB_DRIVER = 'sqlite';
    process.env.SQLITE_PATH = sqliteFile;
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'disha_machinary_local_secret_jwt_key_2026';
    process.env.FRONTEND_DIST_PATH = frontendDist;

    process.chdir(backendRoot);
    const { startServer } = require(path.join(backendRoot, 'src', 'server.js'));
    writeStartupLog('Calling startServer()...');
    await startServer();
    writeStartupLog('startServer() resolved. Waiting for /api/health...');

    await waitForHealth(serverPort);
    writeStartupLog(`Health OK on port ${serverPort}. Opening window.`);
    createWindow(serverPort);
  } catch (err) {
    writeStartupLog(`STARTUP ERROR: ${err.stack || err.message}`);
    dialog.showErrorBox('Disha Machinery ERP - Startup Error', err.message);
    app.quit();
  }
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(bootstrap);

  app.on('window-all-closed', () => {
    app.quit();
  });
}
