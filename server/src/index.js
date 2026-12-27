import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { loadUser } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { runSeedIfEmpty } from './seed.js';

import authRoutes from './routes/auth.js';
import publicRoutes from './routes/public.js';
import reportRoutes from './routes/reports.js';
import matchRoutes from './routes/matches.js';
import notificationRoutes from './routes/notifications.js';
import volunteerRoutes from './routes/volunteer.js';
import adminRoutes from './routes/admin.js';
import geocodeRoutes from './routes/geocode.js';

const app = express();

if (config.trustProxy) {
  app.set('trust proxy', 1);
}

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'same-origin' },
    contentSecurityPolicy: config.isProd ? undefined : false,
  })
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const allowed = config.clientOrigin.split(',').map((s) => s.trim());
      if (allowed.includes(origin) || (!config.isProd && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(loadUser);

// Health check (no sensitive config leaked)
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'FindMyFamily API',
    env: config.env,
    timestamp: new Date().toISOString(),
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/matches', matchRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/volunteer', volunteerRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/geocode', geocodeRoutes);

// Explicitly block any stray attempts to probe /uploads or /private_storage
app.use(['/uploads', '/private_storage', '/data'], (_req, res) => {
  res.status(403).json({ error: 'Direct storage access is strictly prohibited.' });
});

// Serve production Vite build if present
const clientDistDir = path.join(config.workspaceRoot, 'client', 'dist');
if (fs.existsSync(clientDistDir)) {
  app.use(express.static(clientDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

app.use('/api/*', notFoundHandler);
app.use(errorHandler);

async function start() {
  if (config.enableDemoSeed) {
    await runSeedIfEmpty({ force: false });
  }
  app.listen(config.port, () => {
    console.log(`[FindMyFamily API] Listening on http://localhost:${config.port} (${config.env})`);
  });
}

start().catch((err) => {
  console.error('[STARTUP_FAILED]', err);
  process.exit(1);
});
