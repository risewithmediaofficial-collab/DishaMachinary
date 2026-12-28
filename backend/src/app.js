const fs = require('fs');
const path = require('path');
const express = require('express');

const cors = require('cors');
const compression = require('compression');

const cookieParser = require('cookie-parser');

const coreAuthRouter = require('./routes/coreRoutes/coreAuth');
const coreApiRouter = require('./routes/coreRoutes/coreApi');
const coreDownloadRouter = require('./routes/coreRoutes/coreDownloadRouter');
const corePublicRouter = require('./routes/coreRoutes/corePublicRouter');
const adminAuth = require('./controllers/coreControllers/adminAuth');

const errorHandlers = require('./handlers/errorHandlers');
const erpApiRouter = require('./routes/appRoutes/appApi');
const syncApiRouter = require('./routes/syncRoutes/syncApi');

const fileUpload = require('express-fileupload');
// create our Express app
const app = express();

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);

app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(compression());

// // default options
// app.use(fileUpload());

// Here our API Routes

app.get('/api/health', (req, res) => {
  const os = require('os');
  const mongoose = require('mongoose');
  const mem = process.memoryUsage();
  res.status(200).json({
    success: true,
    status: 'ok',
    mode: process.env.APP_MODE || 'local',
    dbDriver: (process.env.DB_DRIVER || 'mongodb').toLowerCase(),
    branchId: process.env.BRANCH_ID || 'SHOP-001',
    dbReady: mongoose.connection.readyState === 1,
    uptimeSeconds: Math.round(process.uptime()),
    memoryMB: {
      rss: Math.round(mem.rss / 1024 / 1024),
      heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
    },
    cpuLoad: os.loadavg(),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api', coreAuthRouter);
app.use('/api', syncApiRouter);
app.use('/api', adminAuth.isValidAuthToken, coreApiRouter);
app.use('/api', adminAuth.isValidAuthToken, erpApiRouter);
app.use('/download', coreDownloadRouter);
app.use('/public', corePublicRouter);

// Serve built React frontend locally when running in standalone local mode
const localFrontendDist = process.env.FRONTEND_DIST_PATH
  ? path.resolve(process.env.FRONTEND_DIST_PATH)
  : path.resolve(__dirname, '../../frontend/dist');
if ((process.env.APP_MODE || 'local').toLowerCase() === 'local' && fs.existsSync(path.join(localFrontendDist, 'index.html'))) {
  app.use(express.static(localFrontendDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/download') || req.path.startsWith('/public')) {
      return next();
    }
    return res.sendFile(path.join(localFrontendDist, 'index.html'));
  });
}

// If that above routes didnt work, we 404 them and forward to error handler
app.use(errorHandlers.notFound);

// production error handler
app.use(errorHandlers.productionErrors);

// done! we export it so we can start the site in start.js
module.exports = app;
