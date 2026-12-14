import 'dotenv/config.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import path from 'path';
import { fileURLToPath } from 'url';
import cookieParser from 'cookie-parser';
import connectDB from './config/db.js';
import { apiLimiter, healthLimiter } from './middlewares/rateLimiter.js';
import { sanitizeBody } from './middlewares/sanitize.js';
import { notFound, errorHandler } from './middlewares/errorMiddleware.js';
import apiRoutes from './routes/index.js';
import { runDueJobs } from './services/schedulerService.js';
import { applyNewRules } from './services/standingsService.js';
import { refreshBadges } from './services/badgeService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === 'production';

// Refuse to start with missing or weak secrets: a guessable JWT secret means anyone can log in as anyone.
for (const key of ['JWT_SECRET', 'REFRESH_TOKEN_SECRET']) {
    if (!process.env[key] || process.env[key].length < 32) {
        if (isProd || !process.env[key]) {
            console.error(`${key} must be set (at least 32 characters). See .env.example.`);
            process.exit(1);
        }
    }
}

process.on('uncaughtException', (err) => {
    console.error('UNCAUGHT EXCEPTION, shutting down', err);
    process.exit(1);
});

const app = express();
const PORT = process.env.PORT || 3000;

// Render puts one proxy in front of the app; needed for correct client IPs in rate limiting.
app.set('trust proxy', 1);
app.disable('x-powered-by');

connectDB().then(applyNewRules).then(() => refreshBadges()).catch(err => console.error('Start-up updates failed:', err.message));

// CORS: in production the frontend is served by this same server, so only
// the configured FRONTEND_URL (if any) and local development are allowed.
const allowedOrigins = [process.env.FRONTEND_URL, !isProd && 'http://localhost:4200'].filter(Boolean);
app.use(cors({
    origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(helmet({
    contentSecurityPolicy: {
        useDefaults: true,
        directives: {
            'default-src': ["'self'"],
            // Google's sign-in button is the only outside script allowed.
            'script-src': ["'self'", 'https://accounts.google.com/gsi/client'],
            'frame-src': ['https://accounts.google.com/gsi/'],
            'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://accounts.google.com/gsi/style'],
            'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
            'img-src': ["'self'", 'https://tile.openstreetmap.org', 'data:', 'blob:', 'https://res.cloudinary.com', 'https://lh3.googleusercontent.com'],
            'connect-src': ["'self'", 'https://tile.openstreetmap.org', 'https://api.open-meteo.com', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com', 'https://res.cloudinary.com', 'https://lh3.googleusercontent.com', 'https://accounts.google.com/gsi/'],
            'worker-src': ["'self'"],
            'manifest-src': ["'self'"],
            'frame-ancestors': ["'none'"],
            'object-src': ["'none'"],
            'base-uri': ["'self'"],
            'form-action': ["'self'"]
        }
    },
    crossOriginEmbedderPolicy: false,
    // Google's sign-in popup needs to talk back to this window.
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginResourcePolicy: { policy: 'same-site' }
}));
app.use(compression());
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(sanitizeBody);

// Also the heartbeat for reminders and weekly matches: an uptime monitor hitting this keeps them on time.
app.get('/health', healthLimiter, (req, res) => {
    runDueJobs();
    res.json({ status: 'ok', uptime: Math.round(process.uptime()) });
});

app.use('/api', apiLimiter);
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
app.use('/api', apiRoutes);
app.use('/api', notFound);

// Proves to Android that the app in the store/APK and this website belong together, so the Android
// app opens the site full screen without an address bar (a "Trusted Web Activity", see android/).
// Set ANDROID_PACKAGE and ANDROID_CERT_SHA256 (the APK's signing certificate) on the server.
app.get('/.well-known/assetlinks.json', (req, res) => {
    const pkg = process.env.ANDROID_PACKAGE;
    const fingerprints = (process.env.ANDROID_CERT_SHA256 || '').split(',').map(f => f.trim().toUpperCase()).filter(f => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f));
    if (!pkg || !fingerprints.length) return res.status(404).set('Cache-Control', 'no-store').end();
    res.set('Cache-Control', 'public, max-age=3600').json([{
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: fingerprints }
    }]);
});

// Serve the Angular app (unified deployment on Render).
const frontendPath = path.join(__dirname, '../frontend/dist/frontend/browser');
app.use(express.static(frontendPath, {
    index: false,
    setHeaders: (res, file) => {
        // Hashed bundles never change. Pictures and fonts can wait a day. Everything else (the
        // service worker, its list of files, the manifest, boot.js) is checked on every load.
        if (/\.[0-9a-f]{16,}\.(js|css)$/i.test(file) || /[-.][A-Z0-9]{8}\.(js|css)$/.test(file)) {
            res.set('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (/\.(png|jpe?g|webp|avif|gif|svg|ico|woff2?)$/i.test(file) && !/favicon|manifest/i.test(file)) {
            res.set('Cache-Control', 'public, max-age=86400');
        } else {
            res.set('Cache-Control', 'no-cache');
        }
    }
}));
// A file that isn't there (an old version's chunk-….js after a deploy) is "not found", never the
// app page: a phone still on the old version then knows to reload instead of running HTML as code.
app.get(/\.[a-z0-9]{1,8}$/i, (req, res) => res.status(404).set('Cache-Control', 'no-store').end());
// Every page address gets the app, always checked with the server so a deploy shows up at once.
app.get(/.*/, (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.join(frontendPath, 'index.html'), { cacheControl: false });
});

app.use(errorHandler);

const server = app.listen(PORT, () => {
    console.log(`Server running on port ${PORT} [${process.env.NODE_ENV || 'development'}]`);
});

// While the server is awake, check for due reminders and weekly matches every 5 minutes.
setInterval(() => runDueJobs(), 5 * 60 * 1000).unref();

process.on('unhandledRejection', (err) => {
    console.error('UNHANDLED REJECTION, shutting down', err);
    server.close(() => process.exit(1));
});

export default app;
