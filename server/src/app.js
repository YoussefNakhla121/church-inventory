const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth');
const itemRoutes = require('./routes/items');
const requestRoutes = require('./routes/requests');
const commentRoutes = require('./routes/comments');
const conditionReportRoutes = require('./routes/conditionReports');
const gradeGroupsRoutes = require('./routes/gradeGroups');
const v2Routes = require('./routes/v2');


const app = express();

// ─── Middleware ───────────────────────────────────────────────────────────────
// CLIENT_URL may list several sites, comma separated (e.g. the live site and a preview).
// CLIENT_ORIGIN_PATTERN (optional regex) allows Vercel preview URLs of the frontend.
const canonicalFrontendUrl = process.env.CLIENT_URL || 'https://wsa2l-el-2daa7.vercel.app';
const allowedOrigins = [
  ...canonicalFrontendUrl.split(',').map((u) => u.trim()).filter(Boolean).map((u) => {
    try { return new URL(u).origin; } catch { return u; }
  }),
  'http://localhost:5173',
  'http://localhost:4173'
];
let originPattern = null;
try {
  originPattern = process.env.CLIENT_ORIGIN_PATTERN ? new RegExp(process.env.CLIENT_ORIGIN_PATTERN) : null;
} catch (error) {
  console.warn('WARNING: CLIENT_ORIGIN_PATTERN is not a valid regular expression — ignored.');
}

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin) {
      return callback(null, true);
    }

    const normalizedOrigin = origin.trim();

    try {
      const parsedOrigin = new URL(normalizedOrigin).origin;

      if (allowedOrigins.includes(parsedOrigin) || (originPattern && originPattern.test(parsedOrigin))) {
        return callback(null, true);
      }
    } catch (error) {
      return callback(new Error('Not allowed by CORS'));
    }

    callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  // the site reads the file name of Excel downloads from this header (cross-origin, so it must be exposed)
  exposedHeaders: ['Content-Disposition'],
  optionsSuccessStatus: 204,
  maxAge: 86400 
};

app.options('*', cors(corsOptions));
app.use(cors(corsOptions));
// 2 MB: item photos are sent as compressed data URLs (≤ 1 MB each).
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'church-inventory-api' });
});

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/gradegroups', gradeGroupsRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/requests', commentRoutes);
app.use('/api/requests', conditionReportRoutes);
// v2 interface: catalogue, item history, ministry accounts, billing, users, Excel import, keep-alive.
app.use('/api', v2Routes);

// ─── 404 catch-all ────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// ─── Global error handler ─────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;
