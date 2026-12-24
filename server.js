const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const connectDB = require('./config/db');
const loadAppConfig = require('./config/env');

// Load environment variables
dotenv.config();
loadAppConfig();

const app = express();

app.use((req, res, next) => {
  req.requestId = req.headers['x-vercel-id'] || `local-${Date.now().toString(36)}`;
  res.setHeader('X-Request-Id', req.requestId);
  next();
});

// Allowed origins for CORS
const allowedOrigins = [
  'http://localhost:5500',
  'http://127.0.0.1:5500',
  'http://localhost:5000',
  'http://localhost:3000'
];
if (process.env.CLIENT_URL) {
  allowedOrigins.push(process.env.CLIENT_URL);
}

// Middlewares
app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin (like mobile apps, curl, or same-origin)
    if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
      return callback(null, true);
    }
    return callback(null, true); // Permissive in dev mode
  },
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Vercel serves public/ directly; Express serves it during local development.
app.use(express.static(path.join(__dirname, 'public'), {
  etag: true,
  maxAge: 0,
  setHeaders: (res, filePath) => {
    // Only static public files are cacheable. API responses remain private/no-store.
    const name = path.basename(filePath);
    const revalidate = /\.html$/i.test(name) || ['sw.js', 'manifest.json'].includes(name);
    res.setHeader('Cache-Control', revalidate ? 'public, max-age=0, must-revalidate' : 'public, max-age=300, must-revalidate');
  }
}));

// Root health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    project: 'ISKCON BACE Jia Sarai Management API',
    status: 'online',
    timestamp: new Date().toISOString()
  });
});

// API Routes
app.use('/api', async (req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.vary('Authorization');
  if (req.method === 'GET' && req.path === '/auth/config') {
    return next();
  }
  try {
    await connectDB();
    if (!global.__baceDirectorRoleSync) {
      const { syncDirectorRoles } = require('./scripts/syncDirectorRoles');
      global.__baceDirectorRoleSync = syncDirectorRoles(require('./models/User'), require('./models/Devotee')).catch(error => {
        global.__baceDirectorRoleSync = null;
        console.error('Director role sync failed:', error.name);
      });
    }
    await global.__baceDirectorRoleSync;
    if (!global.__baceSumitMerged) {
      global.__baceSumitMerged = true;
      const { mergeSumitProfiles } = require('./scripts/mergeSumitProfiles');
      void mergeSumitProfiles();
    }
    next();
  } catch (error) {
    error.failureStage = 'mongodb_connection';
    next(error);
  }
});
// Operational data is only available to approved sessions. Keep public login
// and the separately authenticated reminder cron outside this gate.
app.use('/api',(req,res,next)=>{
  const path=req.path.toLowerCase().replace(/\/+$/,'');
  if((req.method==='GET'&&['/auth/config','/auth/me','/notifications/reminder-cron'].includes(path))||
     (req.method==='POST'&&['/auth/google','/auth/email','/auth/complete-profile'].includes(path)))return next();
  if(!process.env.JWT_SECRET)return res.sendStatus(503);
  return require('./middleware/auth').protect(req,res,()=>{
    if(req.user.active===false||req.user.approvalStatus!=='approved'||!req.user.profileCompleted)return res.sendStatus(403);
    next();
  });
});
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/devotees', require('./routes/devoteeRoutes'));
app.use('/api/attendance', require('./routes/attendanceRoutes'));
app.use('/api/followups', require('./routes/followupRoutes'));
app.use('/api/contacts', require('./routes/contactRoutes'));
app.use('/api/batches', require('./routes/batchRoutes'));
app.use('/api/expenses', require('./routes/expenseRoutes'));
app.use('/api/camps', require('./routes/campRoutes'));
app.use('/api/outings', require('./routes/outingRoutes'));
app.use('/api/nectar', require('./routes/nectarRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/notices', require('./routes/noticeRoutes'));
app.use('/api/departments', require('./routes/departmentRoutes'));
app.use('/api/rosters', require('./routes/rosterRoutes'));
app.use('/api/sops', require('./routes/sopRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));
app.use('/api/programmes', require('./routes/programmeRoutes'));
app.use('/api/ai', require('./routes/aiRoutes'));


// Error handling middleware
app.use((err, req, res, next) => {
  const requestId = req.requestId || 'unknown';
  const stage = err.failureStage || 'request_processing';
  const code = err.code || err.name || 'INTERNAL_ERROR';
  console.error(`[${requestId}] ${stage}:`, err.stack || err);
  res.status(500).json({
    success: false,
    message: 'Server error',
    stage,
    code,
    error: err.message || String(err),
    requestId
  });
});

if (require.main === module) {
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => {
    console.log(`Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
    console.log(`API Base URL: http://localhost:${PORT}/api/devotees`);
  });
}

module.exports = app;
