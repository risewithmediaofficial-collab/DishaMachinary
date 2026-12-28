const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');
const http = require('http');

let mainWindow = null;
const SERVER_PORT = Number(process.env.PORT || 5001);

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

function checkPortOpen(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      resolve(false);
    });
    socket.connect(port, host);
  });
}

function waitForHealth(port, retries = 30) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const poll = () => {
      attempts += 1;
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        if (res.statusCode === 200) {
          resolve(true);
        } else if (attempts < retries) {
          setTimeout(poll, 400);
        } else {
          reject(new Error('Local server health check failed'));
        }
      });
      req.on('error', () => {
        if (attempts < retries) {
          setTimeout(poll, 400);
        } else {
          reject(new Error('Local server did not start in time'));
        }
      });
    };
    poll();
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 840,
    minWidth: 1024,
    minHeight: 680,
    title: 'Disha Machinery ERP',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.loadURL(`http://127.0.0.1:${SERVER_PORT}`);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function bootstrap() {
  const mongoRunning = await checkPortOpen('127.0.0.1', 27017);
  if (!mongoRunning) {
    dialog.showErrorBox(
      'MongoDB Not Running',
      'Local MongoDB Community Server is not running on port 27017.\n\nPlease install or start the MongoDB Windows Service, then reopen Disha Machinery ERP.'
    );
    app.quit();
    return;
  }

  const backendRoot = getBackendRoot();
  const frontendDist = getFrontendDistPath();

  if (!fs.existsSync(path.join(frontendDist, 'index.html'))) {
    dialog.showErrorBox(
      'Frontend Build Missing',
      `Built frontend files not found at:\n${frontendDist}\n\nPlease run "npm run build" in the frontend folder first.`
    );
    app.quit();
    return;
  }

  process.env.PORT = String(SERVER_PORT);
  process.env.HOST = '127.0.0.1';
  process.env.APP_MODE = 'local';
  process.env.DATABASE = process.env.DATABASE || 'mongodb://127.0.0.1:27017/disha-machinary';
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'disha_machinary_local_secret_jwt_key_2026';
  process.env.FRONTEND_DIST_PATH = frontendDist;

  // Ensure backend relative paths (./src/models, ./src/setup) resolve cleanly
  process.chdir(backendRoot);
  require(path.join(backendRoot, 'src', 'server.js'));

  try {
    await waitForHealth(SERVER_PORT);
    createWindow();
  } catch (err) {
    dialog.showErrorBox('Startup Error', err.message);
    app.quit();
  }
}

app.whenReady().then(bootstrap);

app.on('window-all-closed', () => {
  app.quit();
});
