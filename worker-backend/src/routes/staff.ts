import { Hono } from 'hono';
import type { Env } from '../index';
import { generateCode, generateToken, MASTER_PASS_HOURS } from '../lib/utils';
import { requireAuth, requireRole, isPrivileged, type AuthContext } from '../lib/middleware';

export const staffRoutes = new Hono<{ Bindings: Env }>();

// Apply auth to all staff routes
staffRoutes.use('*', requireAuth);
staffRoutes.use('*', requireRole(['staff', 'admin']));

// GET /staff/dashboard - Staff dashboard data
staffRoutes.get('/dashboard', async (c: AuthContext) => {
  const user = c.get('user');

  // Get pending orders
  const orders = await c.env.DB.prepare(`
    SELECT o.*, u.full_name as customer_name, u.email as customer_email
    FROM orders o
    LEFT JOIN users u ON o.customer_id = u.id
    WHERE o.status IN ('requested', 'approved', 'picking', 'ready')
    ORDER BY o.requested_at DESC
  `).all();

  const result = [];
  for (const o of orders.results || []) {
    const items = await c.env.DB.prepare('SELECT * FROM order_items WHERE order_id = ?').bind(o.id).all();
    result.push({
      documentId: o.document_id,
      status: o.status,
      requestedAt: o.requested_at,
      totalItems: o.total_items,
      customer: {
        fullName: o.customer_name,
        email: o.customer_email,
      },
      items: items.results || [],
    });
  }

  // Get category codes
  const codes = await c.env.DB.prepare(`
    SELECT cc.*, c.title as category_title, c.document_id as category_doc_id
    FROM category_codes cc
    JOIN categories c ON cc.category_id = c.id
    WHERE c.published_at IS NOT NULL
  `).all();

  return c.json({
    orders: result,
    categoryCodes: (codes.results || []).map((cc: any) => ({
      categoryDocumentId: cc.category_doc_id,
      categoryTitle: cc.category_title,
      code: cc.code,
      qrToken: cc.qr_token,
      version: cc.version,
    })),
  });
});

// POST /staff/orders/:documentId/status - Update order status
staffRoutes.post('/orders/:documentId/status', async (c: AuthContext) => {
  const user = c.get('user');
  const documentId = c.req.param('documentId');
  const { status } = await c.req.json();

  const validStatuses = ['approved', 'picking', 'ready', 'completed', 'cancelled'];
  if (!validStatuses.includes(status)) {
    return c.json({ error: 'Invalid status' }, 400);
  }

  const order = await c.env.DB.prepare('SELECT * FROM orders WHERE document_id = ?').bind(documentId).first();
  if (!order) return c.json({ error: 'Order not found' }, 404);

  const updates = [`status = ?`, `handled_by_id = ?`, `updated_at = datetime('now')`];
  const values: any[] = [status, user.id];

  if (status === 'completed' || status === 'cancelled') {
    updates.push(`completed_at = datetime('now')`);
  }

  values.push(documentId);
  await c.env.DB.prepare(`UPDATE orders SET ${updates.join(', ')} WHERE document_id = ?`).bind(...values).run();

  return c.json({ ok: true });
});

// POST /staff/codes/:categoryDocumentId/regenerate - Regenerate unlock code
staffRoutes.post('/codes/:categoryDocumentId/regenerate', async (c: AuthContext) => {
  const categoryDocId = c.req.param('categoryDocumentId');

  const category = await c.env.DB.prepare('SELECT * FROM categories WHERE document_id = ?').bind(categoryDocId).first();
  if (!category) return c.json({ error: 'Category not found' }, 404);

  let codeRecord = await c.env.DB.prepare('SELECT * FROM category_codes WHERE category_id = ?').bind(category.id).first<any>();

  const newCode = generateCode();
  const newToken = generateToken();

  if (!codeRecord) {
    await c.env.DB.prepare(`
      INSERT INTO category_codes (category_id, code, qr_token, version, generated_at)
      VALUES (?, ?, ?, 1, datetime('now'))
    `).bind(category.id, newCode, newToken).run();
  } else {
    await c.env.DB.prepare(`
      UPDATE category_codes SET code = ?, qr_token = ?, version = version + 1, generated_at = datetime('now'), updated_at = datetime('now')
      WHERE id = ?
    `).bind(newCode, newToken, codeRecord.id).run();
  }

  codeRecord = await c.env.DB.prepare('SELECT * FROM category_codes WHERE category_id = ?').bind(category.id).first();

  return c.json({
    ok: true,
    code: codeRecord!.code,
    qrToken: codeRecord!.qr_token,
    version: codeRecord!.version,
  });
});

// GET /staff/users - List users (admin only)
staffRoutes.get('/users', requireRole(['admin']), async (c: AuthContext) => {
  const users = await c.env.DB.prepare(`
    SELECT id, document_id, email, username, full_name, picture, app_role, created_at
    FROM users ORDER BY created_at DESC LIMIT 500
  `).all();

  return c.json({
    users: (users.results || []).map((u: any) => ({
      id: u.id,
      documentId: u.document_id,
      email: u.email,
      username: u.username,
      fullName: u.full_name,
      picture: u.picture,
      appRole: u.app_role,
      createdAt: u.created_at,
    })),
  });
});

// POST /staff/users/:id/role - Update user role (admin only)
staffRoutes.post('/users/:id/role', requireRole(['admin']), async (c: AuthContext) => {
  const userId = parseInt(c.req.param('id'), 10);
  const { role } = await c.req.json();

  const validRoles = ['customer', 'staff', 'admin', 'blocked'];
  if (!validRoles.includes(role)) {
    return c.json({ error: 'Invalid role' }, 400);
  }

  await c.env.DB.prepare(`UPDATE users SET app_role = ?, updated_at = datetime('now') WHERE id = ?`)
    .bind(role, userId).run();

  return c.json({ ok: true });
});

// POST /staff/master-pass/:sessionId - Grant master pass
staffRoutes.post('/master-pass/:sessionId', async (c: AuthContext) => {
  const sessionId = parseInt(c.req.param('sessionId'), 10);

  const expiresAt = new Date(Date.now() + MASTER_PASS_HOURS * 60 * 60 * 1000).toISOString();

  await c.env.DB.prepare(`
    UPDATE store_sessions SET master_pass_expires_at = ?, updated_at = datetime('now') WHERE id = ?
  `).bind(expiresAt, sessionId).run();

  return c.json({ ok: true, expiresAt });
});
