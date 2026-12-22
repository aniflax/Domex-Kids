import { Hono } from 'hono';
import type { Env } from '../index';
import { generateDocumentId, createJWT, verifyGoogleIdToken } from '../lib/utils';
import { requireAuth, getOptionalUser, publicUser, type User, type AuthContext } from '../lib/middleware';

export const authRoutes = new Hono<{ Bindings: Env }>();

// Get current user
authRoutes.get('/me', requireAuth, async (c: AuthContext) => {
  const user = c.get('user');
  return c.json({ user: publicUser(user) });
});

// Google OAuth login
authRoutes.post('/google', async (c) => {
  const { idToken, mode = 'customer' } = await c.req.json();

  if (!idToken) {
    return c.json({ error: 'idToken is required' }, 400);
  }

  const payload = await verifyGoogleIdToken(idToken, c.env.GOOGLE_CLIENT_ID);
  const email = String(payload.email).toLowerCase();
  const adminEmail = (c.env.ADMIN_GOOGLE_EMAIL || '').toLowerCase();
  const isAdmin = Boolean(adminEmail) && email === adminEmail;

  // Check if user exists
  let user = await c.env.DB.prepare(
    'SELECT * FROM users WHERE email = ?'
  ).bind(email).first<User>();

  if (!user) {
    // Create new user
    const documentId = generateDocumentId();
    const username = await generateUniqueUsername(c.env.DB, email);
    const appRole = isAdmin ? 'admin' : mode === 'staff' ? 'pending_staff' : 'customer';

    await c.env.DB.prepare(`
      INSERT INTO users (document_id, email, username, full_name, picture, provider, app_role, confirmed)
      VALUES (?, ?, ?, ?, ?, 'google', ?, 1)
    `).bind(documentId, email, username, payload.name || null, payload.picture || null, appRole).run();

    user = await c.env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<User>();
  } else {
    // Update existing user if needed
    const updates: string[] = [];
    const values: any[] = [];

    if (payload.name && user.full_name !== payload.name) {
      updates.push('full_name = ?');
      values.push(payload.name);
    }
    if (payload.picture && user.picture !== payload.picture) {
      updates.push('picture = ?');
      values.push(payload.picture);
    }
    if (isAdmin && user.app_role !== 'admin') {
      updates.push('app_role = ?');
      values.push('admin');
    }
    if (!isAdmin && mode === 'staff' && user.app_role === 'customer') {
      updates.push('app_role = ?');
      values.push('pending_staff');
    }

    if (updates.length > 0) {
      values.push(user.id);
      await c.env.DB.prepare(
        `UPDATE users SET ${updates.join(', ')}, updated_at = datetime('now') WHERE id = ?`
      ).bind(...values).run();
      user = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<User>();
    }
  }

  if (!user) {
    return c.json({ error: 'Failed to create user' }, 500);
  }

  const jwt = await createJWT({ id: user.id, email: user.email }, c.env.JWT_SECRET);

  return c.json({
    jwt,
    user: publicUser(user),
  });
});

async function generateUniqueUsername(db: D1Database, email: string): Promise<string> {
  const raw = (email.split('@')[0] || 'user').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24) || 'user';
  const base = raw.length >= 3 ? raw : `${raw}user`;
  let candidate = base;
  let n = 1;

  while (true) {
    const existing = await db.prepare('SELECT id FROM users WHERE username = ?').bind(candidate).first();
    if (!existing) return candidate;
    candidate = `${base}${n++}`;
  }
}
