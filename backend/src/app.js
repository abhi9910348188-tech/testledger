import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';

import env from './config/env.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { generalLimiter } from './middleware/rateLimiters.js';
import apiRouter from './routes/index.js';
import { mountDocs } from './docs/swagger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.resolve(__dirname, '../../frontend/dist');

export function createApp() {
  const app = express();

  // Render / most PaaS put us behind one proxy; needed for correct req.ip
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"], // swagger-ui + recharts use inline styles
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'same-origin' },
    }),
  );
  app.use(
    cors({
      origin: env.clientUrl.split(',').map((o) => o.trim()),
      credentials: true,
      exposedHeaders: ['X-Cache', 'X-Response-Time', 'RateLimit', 'RateLimit-Policy', 'Retry-After'],
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());
  if (!env.isTest) app.use(morgan(env.isProd ? 'combined' : 'dev'));

  // Response time header, handy for comparing cached vs uncached calls
  app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    const originalWriteHead = res.writeHead;
    res.writeHead = function writeHead(...args) {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      if (!res.headersSent) res.setHeader('X-Response-Time', `${ms.toFixed(1)}ms`);
      return originalWriteHead.apply(this, args);
    };
    next();
  });

  mountDocs(app);
  app.use('/api', generalLimiter, apiRouter);
  app.use('/api', notFound);

  // In production the API also serves the built React app (single origin =
  // no CORS and the refresh cookie can stay SameSite=Strict).
  if (fs.existsSync(CLIENT_DIST)) {
    app.use(express.static(CLIENT_DIST, { maxAge: '1y', index: false }));
    app.get('*', (_req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

export default createApp;
