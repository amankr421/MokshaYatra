const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { randomUUID } = require('crypto');
const path = require('path');
const fs = require('fs');

const onWorker = typeof MOKSHAYATRA_D1 !== 'undefined' && MOKSHAYATRA_D1;
if (typeof MOKSHAYATRA_D1 === 'undefined' || !MOKSHAYATRA_D1) require('dotenv').config();

const mongoose = typeof MOKSHAYATRA_D1 !== 'undefined' && MOKSHAYATRA_D1 ? null : require('mongoose');
const connectDB = typeof MOKSHAYATRA_D1 !== 'undefined' && MOKSHAYATRA_D1 ? null : require('./config/db');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();
const production = process.env.NODE_ENV === 'production';
const dist = onWorker ? '' : path.resolve(__dirname, '../client/dist');
const index = path.join(dist, 'index.html');
const hasSite = !onWorker && fs.existsSync(index);
let databaseInitialized = false;

// --- Boot-time secret validation ---
// A missing/weak JWT_SECRET wouldn't be caught until the first login
// attempt (jwt.sign throws on undefined, but a short/guessable secret
// like "secret" or "123" would sign successfully and just be insecure).
// Fail loudly at startup instead of silently accepting a weak secret.
if (
  !process.env.JWT_SECRET ||
  process.env.JWT_SECRET.length < 32 ||
  process.env.JWT_SECRET === 'replace-with-a-long-random-string-at-least-32-characters'
) {
  console.error(
    'FATAL: JWT_SECRET is missing, too short (must be at least 32 characters), or still set to ' +
    'the placeholder value from .env.example. ' +
    'Generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
  );
  process.exit(1);
}

// --- Core middleware ---
app.use(helmet());
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
if (production && (!process.env.CLIENT_URL || !allowedOrigins.length || allowedOrigins.some((origin) => {
  try {
    const url = new URL(origin);
    return url.protocol !== 'https:' || url.origin !== origin;
  } catch {
    return true;
  }
}))) {
  throw new Error('CLIENT_URL must contain the exact HTTPS frontend origin(s) in production.');
}
if (process.env.TRUST_PROXY_HOPS) {
  const hops = Number(process.env.TRUST_PROXY_HOPS);
  if (!Number.isSafeInteger(hops) || hops < 0 || hops > 5) throw new Error('TRUST_PROXY_HOPS must be an integer from 0 to 5.');
  app.set('trust proxy', hops);
}

app.use((req, res, next) => {
  req.id = randomUUID();
  res.set('X-Request-ID', req.id);
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  const origin = req.get('Origin');
  const sameOrigin = origin === `${req.protocol}://${req.get('Host')}`;
  if (origin && !sameOrigin && !allowedOrigins.includes(origin)) {
    return res.status(403).json({ success: false, message: 'Origin not allowed.' });
  }
  if (req.path.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      /(?:^|;\s*)mokshayatra_admin_session=/.test(req.headers.cookie || '') && !origin && req.get('Sec-Fetch-Site') !== 'same-origin') {
    return res.status(403).json({ success: false, message: 'Admin requests must come from the site.' });
  }
  return next();
});
app.use(cors({
  credentials: true,
  origin: (origin, callback) => {
    callback(null, Boolean(origin && allowedOrigins.includes(origin)));
  },
}));
if (onWorker) {
  app.use(require('./d1/requestBody'));
} else {
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));
}

// --- Routes ---
app.get('/', (req, res, next) => {
  res.vary('Accept');
  if (hasSite && req.get('Accept')?.includes('text/html')) return next();
  return res.json({ message: 'MokshaYatra Backend API' });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});
app.get('/ready', (req, res) => {
  const ready = databaseInitialized && mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable' });
});
const indexable = production && process.env.PUBLIC_INDEXING === 'true';
app.get('/robots.txt', (req, res) => {
  const rules = indexable
    ? `User-agent: *\nDisallow: /admin/\nDisallow: /dashboard\nDisallow: /api/\nSitemap: ${allowedOrigins[0]}/sitemap.xml\n`
    : 'User-agent: *\nDisallow: /\n';
  res.type('text/plain').send(rules);
});
app.get('/sitemap.xml', (req, res) => {
  if (!indexable) return res.sendStatus(404);
  const urls = ['/', '/privacy', '/terms', '/booking-policy'].map((route) => `<url><loc>${allowedOrigins[0]}${route}</loc></url>`);
  return res.type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?>' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + urls.join('') + '</urlset>');
});

app.use('/api', (req, res, next) => {
  const doesNotUseDb = ['/chat', '/recommend'].includes(req.path);
  if (require.main === module && !doesNotUseDb && (!databaseInitialized || mongoose.connection.readyState !== 1)) {
    return res.status(503).json({ success: false, message: 'The service is temporarily unavailable. Please try again.' });
  }
  return next();
});

app.use('/api/bookings', require('./routes/booking'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/enquiries', require('./routes/enquiries'));
app.use('/api/tourism', require('./routes/tourism'));
app.use('/api/site-content', require('./routes/siteContent'));
app.use('/api/reviews', require('./routes/reviews'));
if (onWorker) {
  const notifications = require('./routes/notifications');
  app.use('/api/notifications', notifications.customer);
  app.use('/api/admin/notifications', notifications.admin);
}
app.use('/api', require('./routes/ai'));  // POST /api/chat, POST /api/recommend (proxied to the Python AI service)

if (hasSite) {
  app.use(helmet.contentSecurityPolicy({
    directives: {
      'script-src': ["'self'"],
      'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdnjs.cloudflare.com'],
      'font-src': ["'self'", 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com'],
      'img-src': ["'self'", 'data:', 'https:'],
      'media-src': ["'self'", 'https:'],
      'frame-src': ['https://www.google.com'],
      'upgrade-insecure-requests': production ? [] : null,
    },
  }));
  app.use(express.static(dist, { index: false }));
  app.get('/destinations/photo-credits', (req, res) => res.redirect(301, '/licenses'));
  app.get('/licenses', (req, res) => res.sendFile(index));
  app.get(['/forgot-password', '/reset-password'], (_req, res) => {
    res.set({ 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' });
    res.sendFile(index);
  });
  app.get(['/', '/login', '/register', '/book', '/dashboard', '/dashboard/bookings/:bookingId', '/payment', '/privacy', '/terms', '/booking-policy', '/admin/login', '/admin/dashboard'], (req, res) => {
    if (!indexable || req.path.startsWith('/admin') || req.path.startsWith('/dashboard') || ['/login', '/register', '/book', '/payment'].includes(req.path)) res.set('X-Robots-Tag', 'noindex');
    res.sendFile(index);
  });
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || path.extname(req.path) || !req.get('Accept')?.includes('text/html')) return next();
    return res.status(404).sendFile(index);
  });
}

// --- 404 + error handling (must be last) ---
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 3000;
if (!onWorker && require.main === module) {
  let retryTimer;
  let stopping = false;
  const server = app.listen(PORT, process.env.HOST || undefined, () => {
    console.log(`Server running on port ${PORT}`);
  });
  async function initializeDatabase() {
    try {
      await connectDB();
      databaseInitialized = !stopping;
    } catch (error) {
      if (stopping) return;
      console.error('Database unavailable; retrying in 30 seconds', { name: error.name, code: error.code });
      retryTimer = setTimeout(initializeDatabase, 30000);
      retryTimer.unref();
    }
  }
  initializeDatabase();
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      stopping = true;
      clearTimeout(retryTimer);
      databaseInitialized = false;
      server.close(async () => { await mongoose.disconnect(); process.exit(0); });
      setTimeout(() => process.exit(1), 10000).unref();
    });
  }
}

module.exports = app;
