import { Context, Next } from 'hono';
import { verifyJWT } from './utils';
import type { Env } from '../index';

export type User = {
  id: number;
  document_id: string;
  email: string;
  username: string;
  full_name: string | null;
  phone: string | null;
  picture: string | null;
  app_role: 'customer' | 'pending_staff' | 'staff' | 'admin' | 'blocked';
  blocked: number;
};

export type AuthContext = Context<{ Bindings: Env; Variables: { user: User } }>;

export async function getOptionalUser(c: Context<{ Bindings: Env }>): Promise<User | null> {
  const auth = c.req.header('Authorization');
  if (!auth?.startsWith('Bearer ')) return null;

  const token = auth.slice(7);
  const payload = await verifyJWT(token, c.env.JWT_SECRET);
  if (!payload?.id) return null;

  const user = await c.env.DB.prepare(
    'SELECT * FROM users WHERE id = ? AND blocked = 0'
  ).bind(payload.id).first<User>();

  return user || null;
}

export async function requireAuth(c: Context<{ Bindings: Env }>, next: Next) {
  const user = await getOptionalUser(c);
  if (!user) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  if (user.app_role === 'blocked') {
    return c.json({ error: 'Your account has been blocked' }, 403);
  }
  c.set('user', user);
  return next();
}

export function requireRole(roles: string[]) {
  return async (c: AuthContext, next: Next) => {
    const user = c.get('user');
    if (!roles.includes(user.app_role)) {
      return c.json({ error: 'You do not have access to this resource' }, 403);
    }
    return next();
  };
}

export function isPrivileged(user: User): boolean {
  return user.app_role === 'staff' || user.app_role === 'admin';
}

export function publicUser(user: User) {
  return {
    id: user.id,
    documentId: user.document_id,
    email: user.email,
    username: user.username,
    fullName: user.full_name,
    phone: user.phone,
    picture: user.picture,
    appRole: user.app_role,
  };
}
