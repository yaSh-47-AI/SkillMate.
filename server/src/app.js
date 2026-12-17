import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import {
  apiLimiter,
  buildCorsMiddleware,
  buildHelmetMiddleware,
} from './config/security.js';
import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import skillRoutes from './routes/skillRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import discoverRoutes from './routes/discoverRoutes.js';
import connectionRoutes from './routes/connectionRoutes.js';
import circleRoutes from './routes/circleRoutes.js';
import conversationRoutes from './routes/conversationRoutes.js';
import feedRoutes from './routes/feed.js';
import serverRoutes from './routes/serverRoutes.js';
import channelRoutes from './routes/channelRoutes.js';
import threadRoutes from './routes/threadRoutes.js';
import chatRichRoutes from './routes/chatRichRoutes.js';
import callRoutes from './routes/callRoutes.js';
import { LOCAL_UPLOADS_DIR } from './utils/storage.js';
import { requireAuth } from './middleware/auth.js';
import { getMyProfile, patchMyProfile } from './controllers/userController.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();

  // Trust Render / reverse proxy headers for accurate rate limiting and IP detection
  app.set('trust proxy', 1);

  app.use(buildHelmetMiddleware());
  app.use(buildCorsMiddleware());
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use('/uploads', express.static(LOCAL_UPLOADS_DIR));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'skillmate-v2-api',
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.get('/api/profile', requireAuth, getMyProfile);
  app.put('/api/profile', requireAuth, patchMyProfile);
  app.use('/api/skills', skillRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/discover', discoverRoutes);
  app.use('/api/connections', connectionRoutes);
  app.use('/api/circles', circleRoutes);
  app.use('/api/conversations', conversationRoutes);
  app.use('/api/feed', feedRoutes);
  app.use('/api/servers', serverRoutes);
  app.use('/api/channels', channelRoutes);
  app.use('/api/threads', threadRoutes);
  app.use('/api/calls', callRoutes);
  app.use('/api', chatRichRoutes);

  // Serve built Vite SPA in production when client/dist exists (Render single-service ready)
  const clientDistPath = path.resolve(__dirname, '../../client/dist');
  if (env.NODE_ENV === 'production' && fs.existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      return res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
