import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { authRoutes } from './routes/auth';
import { catalogRoutes } from './routes/catalog';
import { staffRoutes } from './routes/staff';
import { publicRoutes } from './routes/public';
import { adminRoutes } from './routes/admin';

export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  GOOGLE_CLIENT_ID: string;
  ADMIN_GOOGLE_EMAIL: string;
  JWT_SECRET: string;
  FRONTEND_URL: string;
  CDN_URL?: string;
}

const app = new Hono<{ Bindings: Env }>();

// CORS
app.use('*', cors({
  origin: (origin) => origin || '*',
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
}));

// Health check
app.get('/api/health', (c) => c.json({ status: 'ok', timestamp: new Date().toISOString() }));

// Mount routes
app.route('/api/auth', authRoutes);
app.route('/api/catalog', catalogRoutes);
app.route('/api/staff', staffRoutes);
app.route('/api/admin', adminRoutes);
app.route('/api', publicRoutes);

// 404 handler
app.notFound((c) => c.json({ error: 'Not found' }, 404));

// Error handler
app.onError((err, c) => {
  console.error('Error:', err);
  return c.json({ error: err.message || 'Internal server error' }, 500);
});

export default app;
