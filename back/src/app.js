const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const fs = require('fs');
const path = require('path');
const config = require('./config/environment');
const pool = require('./config/database');
const logger = require('./config/logger');
const { version } = require('../package.json');
const AppError = require('./utils/app-error');
const requestId = require('./middlewares/request-id.middleware');
const requestLogger = require('./middlewares/request-logger.middleware');
const { apiLimiter } = require('./middlewares/rate-limit.middleware');
const errorHandler = require('./middlewares/error-handler.middleware');

// Rutas de autenticación
const authRoutes = require('./routes/auth.routes');
const adminRoutes = require('./routes/admin.routes');
const shareRoutes = require('./routes/share.routes');
const profileRoutes = require('./routes/profile.routes');

// Rutas por módulo (protegidas)
const categoryRoutes = require('./routes/category.routes');
const paymentMethodRoutes = require('./routes/payment-method.routes');
const yearRoutes = require('./routes/year.routes');
const monthRoutes = require('./routes/month.routes');
const incomeRoutes = require('./routes/income.routes');
const expenseRoutes = require('./routes/expense.routes');
const weekRoutes = require('./routes/week.routes');
const challengeRoutes = require('./routes/challenge.routes');
const summaryRoutes = require('./routes/summary.routes');
const shortcutsRoutes = require('./routes/shortcuts.routes');

const app = express();

// Render usa un proxy inverso; necesario para obtener IP real en rate limiting
app.set('trust proxy', 1);

// Middlewares globales
app.use(requestId);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'img-src': ["'self'", 'data:', 'blob:', 'https:'],
        'connect-src': ["'self'", 'https://*.onrender.com'],
      },
    },
  })
);

const normalizeOrigin = (url) => (url || '').trim().replace(/\/+$/, '');

const clientOrigins = (config.clientUrl || '')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

const devOrigins =
  config.nodeEnv !== 'production'
    ? ['http://localhost:4200', 'http://localhost:3000']
    : [];

const allowedOrigins = Array.from(
  new Set([
    ...devOrigins,
    'https://panda-ahorrador-front.onrender.com',
    normalizeOrigin(process.env.RENDER_EXTERNAL_URL),
    ...clientOrigins,
  ].filter(Boolean))
);

const isSameHostOrigin = (origin, req) => {
  if (!origin || !req) return false;
  const secFetchSite = String(req.headers?.['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite !== 'same-origin') return false;
  const host = typeof req.get === 'function' ? req.get('host') : req.headers?.host;
  if (!host) return false;
  const proto = req.protocol || 'https';
  return normalizeOrigin(origin) === normalizeOrigin(`${proto}://${host}`);
};

app.locals.allowedOrigins = allowedOrigins;
app.locals.isAllowedOrigin = (origin, req) =>
  Boolean(
    origin &&
      (allowedOrigins.includes(normalizeOrigin(origin)) || isSameHostOrigin(origin, req))
  );

app.use(
  cors((req, callback) => {
    const origin = req.headers?.origin;
    if (!origin || app.locals.isAllowedOrigin(origin, req)) {
      callback(null, { origin: true, credentials: true });
    } else {
      callback(new AppError(403, 'Origen no permitido por CORS', 'CORS_NOT_ALLOWED'));
    }
  })
);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(requestLogger);

// Servir archivos estáticos (avatares) con cabeceras endurecidas anti-XSS/sniffing
app.use(
  '/uploads',
  (req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox"
    );
    next();
  },
  express.static(path.join(__dirname, '../uploads'), {
    dotfiles: 'deny',
    index: false,
    maxAge: '7d',
  })
);

// Rate limit global para /api (300 peticiones cada 15 min)
app.use('/api', apiLimiter);

// Ruta de comprobación de estado (Health Check) con micro-caché de 2s para proteger el pool de 4 conexiones
const HEALTH_CHECK_TIMEOUT_MS = 3000;
const HEALTH_CACHE_TTL_MS = 2000;
let lastHealthyAt = 0;

app.get('/api/health', async (req, res) => {
  let timeoutId;
  try {
    const now = Date.now();
    if (now - lastHealthyAt >= HEALTH_CACHE_TTL_MS) {
      const timeoutPromise = new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error('Database health check timeout'));
        }, HEALTH_CHECK_TIMEOUT_MS);
      });

      await Promise.race([
        pool.query({ sql: 'SELECT 1', timeout: HEALTH_CHECK_TIMEOUT_MS }),
        timeoutPromise,
      ]);
      lastHealthyAt = Date.now();
    }

    res.status(200).json({
      status: 'ok',
      db: 'ok',
      version,
      uptime: process.uptime(),
      app: '熊猫理财 El panda ahorrador API',
      timestamp: new Date(),
    });
  } catch (error) {
    logger.error(`[HealthCheck] Fallo de conexión a la BD: ${error.message}`);
    res.status(503).json({
      status: 'error',
      db: 'down',
      version,
      uptime: process.uptime(),
      app: '熊猫理财 El panda ahorrador API',
      timestamp: new Date(),
    });
  } finally {
    clearTimeout(timeoutId);
  }
});

// Rutas de autenticación (públicas y protegidas)
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/share', shareRoutes);
app.use('/api/profile', profileRoutes);

// Registro de endpoints de API (protegidos)
app.use('/api/categories', categoryRoutes);
app.use('/api/payment-methods', paymentMethodRoutes);
app.use('/api/years', yearRoutes);
app.use('/api/months', monthRoutes);
app.use('/api/incomes', incomeRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/weeks', weekRoutes);
app.use('/api/challenges', challengeRoutes);
app.use('/api/summary', summaryRoutes);
app.use('/api/shortcuts', shortcutsRoutes);

// Servir frontend compilado (React + Vite) en producción / Docker
const frontendDistPath = path.join(__dirname, '../../front/dist');
if (fs.existsSync(frontendDistPath)) {
  app.use(express.static(frontendDistPath));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(frontendDistPath, 'index.html'));
  });
}

// Handling 404
app.use((req, res, next) => {
  res.status(404).json({ success: false, message: `Ruta no encontrada: ${req.originalUrl}` });
});

// Middleware global de manejo de errores
app.use(errorHandler);

module.exports = app;
