import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import { config } from './config.js';
import { connectMysql, getPool, closeMysql } from './db.js';
import { setIo } from './socket.js';
import { ingestRouter } from './routes/ingest.js';
import { dashboardRouter } from './routes/dashboard.js';
import { startStaleJob, closeOrphanedEvents } from './services/tracking.js';

const app    = express();
const server = http.createServer(app);

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------
app.use(cors({ origin: config.CORS_ORIGIN }));
app.use(express.json());

// ---------------------------------------------------------------------------
// Socket.io
// ---------------------------------------------------------------------------
const io = new Server(server, {
  cors: { origin: config.CORS_ORIGIN, methods: ['GET', 'POST'] },
});
setIo(io);

io.on('connection', socket => {
  console.log('Socket connected:', socket.id);
  socket.on('disconnect', () => console.log('Socket disconnected:', socket.id));
});

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
app.use('/api/ingest', ingestRouter);
app.use('/api',        dashboardRouter);

app.get('/health', async (_req, res) => {
  try {
    const conn = await getPool().getConnection();
    conn.release();
    res.json({ status: 'ok', db: 'connected' });
  } catch {
    res.status(500).json({ status: 'error', db: 'disconnected' });
  }
});

app.get('/', (_req, res) =>
  res.json({ status: 'ok', message: 'Rake API is running' })
);

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
async function start() {
  await connectMysql();
  await closeOrphanedEvents();  // close events orphaned by a previous run
  startStaleJob();
  server.listen(config.PORT, () =>
    console.log(`API listening on http://0.0.0.0:${config.PORT}`)
  );
}

start().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

// ---------------------------------------------------------------------------
// Graceful shutdown — handles Ctrl-C (SIGINT) and Docker stop (SIGTERM)
// ---------------------------------------------------------------------------
async function shutdown(signal: string) {
  console.log(`\n${signal} received — shutting down gracefully...`);
  server.close(() => console.log('HTTP server closed'));
  await closeMysql();
  process.exit(0);
}

process.on('SIGINT',  () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
