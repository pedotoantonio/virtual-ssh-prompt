/**
 * Virtual SSH Prompt - Server Entry Point
 * Enhanced with security middleware, MFA, and comprehensive rate limiting
 */

import express from 'express';
import cors from 'cors';
import session from 'express-session';
import { createServer } from 'http';
import dotenv from 'dotenv';
import pgSession from 'connect-pg-simple';
import { Pool } from 'pg';

// Load environment variables
dotenv.config();

// Import routes
import authRoutes from './routes/auth.js';
import serverRoutes from './routes/servers.js';
import snippetRoutes from './routes/snippets.js';
import sftpRoutes from './routes/sftp.js';
import sessionRoutes from './routes/sessions.js';
import userRoutes from './routes/users.js';
import aiRoutes from './routes/ai.js';
import vaultRoutes from './routes/vault.js';
import procedureRoutes from './routes/procedures.js';
import tunnelRoutes from './routes/tunnels.js';
import sshkeysRoutes from './routes/sshkeys.js';
import foldersRoutes from './routes/folders.js';
import workspaceRoutes from './routes/workspace.js';
import multiexecRoutes from './routes/multiexec.js';

// Import services
import { initWebSocket } from './services/websocket.js';
import { loadUser } from './middleware/auth.js';

// Import security middleware
import { securityHeaders, requestId } from './middleware/security.js';
import { apiLimiter, sftpLimiter, aiLimiter, vaultLimiter, procedureLimiter } from './middleware/rateLimit.js';

// Configuration
const PORT = parseInt(process.env.PORT || '3001');
const NODE_ENV = process.env.NODE_ENV || 'development';
const SESSION_SECRET = process.env.SESSION_SECRET || 'change-me-in-production';
const CORS_ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:5173';

// Validate required environment variables
if (NODE_ENV === 'production') {
  const required = ['DATABASE_URL', 'SESSION_SECRET', 'MASTER_KEY'];
  for (const key of required) {
    if (!process.env[key]) {
      console.error(`Missing required environment variable: ${key}`);
      process.exit(1);
    }
  }
}

// Create Express app
const app = express();

// Trust proxy (required behind nginx reverse proxy)
app.set('trust proxy', 1);

// Create HTTP server
const server = createServer(app);

// Session store (PostgreSQL in production, Memory in development)
const PgSessionStore = pgSession(session);
const sessionStore = NODE_ENV === 'production'
  ? new PgSessionStore({
      pool: new Pool({
        connectionString: process.env.DATABASE_URL,
      }),
      tableName: 'session',
      createTableIfMissing: true,
      pruneSessionInterval: 60 * 15, // Prune every 15 minutes
      ttl: 24 * 60 * 60, // 24 hours TTL
    })
  : new session.MemoryStore();

console.log(`[Session] Using ${NODE_ENV === 'production' ? 'PostgreSQL' : 'Memory'} session store`);

// Session middleware
const sessionMiddleware = session({
  store: sessionStore,
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  name: 'connect.sid',
  cookie: {
    secure: NODE_ENV === 'production',
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    sameSite: 'lax',
    path: '/',
  },
});

// Security middleware (applied first)
app.use(securityHeaders);
app.use(requestId);

// CORS
app.use(cors({
  origin: CORS_ORIGIN.split(',').map(o => o.trim()),
  credentials: true,
}));

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Session middleware
app.use(sessionMiddleware);
app.use(loadUser);

// Global API rate limiting
app.use('/api/', apiLimiter);

// Request logging in development
if (NODE_ENV === 'development') {
  app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path} [${req.requestId}]`);
    next();
  });
}

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
  });
});

// API Routes with specific rate limiters
app.use('/api/auth', authRoutes);
app.use('/api/servers', serverRoutes);
app.use('/api/snippets', snippetRoutes);
app.use('/api/sftp', sftpLimiter, sftpRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/users', userRoutes);
app.use('/api/ai', aiLimiter, aiRoutes);
app.use('/api/vault', vaultRoutes);
app.use('/api/procedures', procedureRoutes);
app.use('/api/tunnels', tunnelRoutes);
app.use('/api/sshkeys', sshkeysRoutes);
app.use('/api/folders', foldersRoutes);
app.use('/api/workspace', workspaceRoutes);
app.use('/api/multiexec', multiexecRoutes);

// Error handling middleware
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('[Error]', err);
  res.status(500).json({
    error: NODE_ENV === 'production' ? 'Internal server error' : err.message,
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Initialize WebSocket
initWebSocket(server, sessionStore);

// Start server
server.listen(PORT, () => {
  console.log('');
  console.log('╔═══════════════════════════════════════════════════════════╗');
  console.log('║           Virtual SSH Prompt - Server Started             ║');
  console.log('╠═══════════════════════════════════════════════════════════╣');
  console.log(`║  HTTP:      http://localhost:${PORT}                         ║`);
  console.log(`║  WebSocket: ws://localhost:${PORT}/ws/terminal               ║`);
  console.log(`║  Mode:      ${NODE_ENV.padEnd(46)}║`);
  console.log('╚═══════════════════════════════════════════════════════════╝');
  console.log('');
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('[Server] SIGTERM received, shutting down...');
  server.close(() => {
    console.log('[Server] HTTP server closed');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('[Server] SIGINT received, shutting down...');
  server.close(() => {
    console.log('[Server] HTTP server closed');
    process.exit(0);
  });
});

export default app;
