const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');
const http = require('http');
const { spawn } = require('child_process');

let mainWindow = null;
let mongodProcess = null;
const SERVER_PORT = Number(process.env.PORT || 5001);
const MONGO_PORT = 27017;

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

function getBundledMongodPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'mongodb', 'mongod.exe');
  }
  return path.resolve(__dirname, 'vendor/mongodb/mongod.exe');
}

function checkPortOpen(host, port, timeoutMs = 1200) {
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

async function ensureLocalMongoRunning() {
  const alreadyUp = await checkPortOpen('127.0.0.1', MONGO_PORT);
  if (alreadyUp) return true;

  const mongodExe = getBundledMongodPath();
  if (!fs.existsSync(mongodExe)) {
    return false;
  }

  const userDataDir = app.getPath('userData');
  const dbPath = path.join(userDataDir, 'mongo-data');
  const logDir = path.join(userDataDir, 'logs');
  fs.mkdirSync(dbPath, { recursive: true });
  fs.mkdirSync(logDir, { recursive: true });

  mongodProcess = spawn(
    mongodExe,
    [
      '--dbpath', dbPath,
      '--port', String(MONGO_PORT),
      '--bind_ip', '127.0.0.1',
      '--logpath', path.join(logDir, 'mongod.log'),
      '--logappend',
    ],
    {
      windowsHide: true,
      stdio: 'ignore',
    }
  );

  for (let i = 0; i < 30; i += 1) {
    const up = await checkPortOpen('127.0.0.1', MONGO_PORT, 800);
    if (up) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

function waitForHealth(port, retries = 35) {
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
  const mongoRunning = await ensureLocalMongoRunning();
  if (!mongoRunning) {
    dialog.showErrorBox(
      'Database Startup Error',
      'Could not start the embedded local MongoDB engine on port 27017.'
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
  process.env.DATABASE = process.env.DATABASE || `mongodb://127.0.0.1:${MONGO_PORT}/disha-machinary`;
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'disha_machinary_local_secret_jwt_key_2026';
  process.env.FRONTEND_DIST_PATH = frontendDist;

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

app.on('before-quit', () => {
  if (mongodProcess && !mongodProcess.killed) {
    try {
      mongodProcess.kill('SIGTERM');
    } catch (e) {}
  }
});

app.on('window-all-closed', () => {
  app.quit();
});
