import { Hono } from 'hono';
import type { Env } from '../index';
import { generateCode, generateToken, MASTER_PASS_HOURS } from '../lib/utils';
import { requireAuth, requireRole, type AuthContext } from '../lib/middleware';

export const staffRoutes = new Hono<{ Bindings: Env }>();

// Apply auth to all staff routes
staffRoutes.use('*', requireAuth);
staffRoutes.use('*', requireRole(['staff', 'admin']));

function publicUser(u: any) {
  if (!u) return null;
  return {
    id: u.id,
    documentId: u.document_id,
    email: u.email,
    username: u.username,
    fullName: u.full_name ?? null,
    phone: u.phone ?? null,
    picture: u.picture ?? null,
    appRole: u.app_role,
  };
}

async function audit(
  db: D1Database,
  entry: {
    actorId?: number | null;
    action: string;
    targetType?: string | null;
    targetId?: string | null;
    meta?: any;
  }
) {
  try {
    await db.prepare(`
      INSERT INTO audit_logs (actor_id, action, target_type, target_id, meta, at, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `).bind(
      entry.actorId ?? null,
      entry.action,
      entry.targetType ?? null,
      entry.targetId ?? null,
      entry.meta ? JSON.stringify(entry.meta) : null
    ).run();
  } catch {
    // audit failure should not break the action
  }
}

function isMasterPassActive(session: any): boolean {
  return Boolean(session?.master_pass_expires_at) &&
    new Date(session.master_pass_expires_at).getTime() > Date.now();
}

const ORDER_SELECT = `
  SELECT o.*, u.full_name AS customer_name, u.email AS customer_email, u.picture AS customer_picture
  FROM orders o LEFT JOIN users u ON o.customer_id = u.id
`;

async function mapOrder(db: D1Database, o: any) {
  const items = await db
    .prepare('SELECT title, color, size, quantity FROM order_items WHERE order_id = ? ORDER BY id')
    .bind(o.id)
    .all();
  return {
    documentId: o.document_id,
    status: o.status,
    requestedAt: o.requested_at ?? null,
    completedAt: o.completed_at ?? null,
    totalItems: o.total_items ?? 0,
    customer: o.customer_id
      ? {
          id: o.customer_id,
          fullName: o.customer_name ?? null,
          email: o.customer_email ?? null,
          picture: o.customer_picture ?? null,
        }
      : null,
    sessionId: o.session_id ?? null,
    items: (items.results || []).map((it: any) => ({
      title: it.title,
      color: it.color,
      size: it.size,
      quantity: it.quantity,
    })),
  };
}

// GET /staff/dashboard - Staff dashboard data
staffRoutes.get('/dashboard', async (c: AuthContext) => {
  const orders = await c.env.DB.prepare(
    `${ORDER_SELECT} WHERE o.status IN ('requested', 'approved', 'picking', 'ready') ORDER BY o.requested_at DESC`
  ).all();

  const result = [];
  for (const o of orders.results || []) {
    result.push(await mapOrder(c.env.DB, o));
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

// GET /staff/orders - Open orders for the front desk
staffRoutes.get('/orders', async (c: AuthContext) => {
  const orders = await c.env.DB.prepare(
    `${ORDER_SELECT} WHERE o.status IN ('requested', 'approved', 'picking', 'ready') ORDER BY o.requested_at ASC`
  ).all();
  const result = [];
  for (const o of orders.results || []) result.push(await mapOrder(c.env.DB, o));
  return c.json({ orders: result });
});

// GET /staff/customers - Checked-in customers with their unlocks and cart
staffRoutes.get('/customers', async (c: AuthContext) => {
  const sessions = await c.env.DB.prepare(`
    SELECT s.*, u.id AS u_id, u.document_id AS u_document_id, u.email AS u_email,
      u.username AS u_username, u.full_name AS u_full_name, u.phone AS u_phone,
      u.picture AS u_picture, u.app_role AS u_app_role
    FROM store_sessions s LEFT JOIN users u ON s.customer_id = u.id
    WHERE s.status = 'checked_in' ORDER BY s.check_in_at DESC
  `).all();

  const customers = [];
  for (const s of (sessions.results || []) as any[]) {
    const accesses = await c.env.DB.prepare(`
      SELECT c.document_id, c.title
      FROM category_access a JOIN categories c ON a.category_id = c.id
      WHERE a.session_id = ? AND a.active = 1
    `).bind(s.id).all();
    const cart = await c.env.DB.prepare(`
      SELECT COALESCE(p.title, 'Item') AS title, r.color, r.size, r.quantity
      FROM reservations r LEFT JOIN products p ON r.product_id = p.id
      WHERE r.session_id = ? AND r.status = 'active'
    `).bind(s.id).all();
    const open = await c.env.DB.prepare(`
      SELECT COUNT(*) AS c FROM orders WHERE session_id = ? AND status IN ('requested', 'picking', 'ready')
    `).bind(s.id).first<{ c: number }>();

    customers.push({
      sessionId: s.id,
      status: s.status,
      checkInAt: s.check_in_at,
      masterPassActive: isMasterPassActive(s),
      masterPassExpiresAt: s.master_pass_expires_at ?? null,
      customer: s.u_id
        ? publicUser({
            id: s.u_id,
            document_id: s.u_document_id,
            email: s.u_email,
            username: s.u_username,
            full_name: s.u_full_name,
            phone: s.u_phone,
            picture: s.u_picture,
            app_role: s.u_app_role,
          })
        : null,
      unlocked: (accesses.results || []).map((a: any) => ({
        documentId: a.document_id,
        title: a.title,
      })),
      cart: (cart.results || []).map((r: any) => ({
        title: r.title,
        color: r.color,
        size: r.size,
        quantity: r.quantity,
      })),
      openOrders: open?.c ?? 0,
    });
  }
  return c.json({ customers });
});

// POST /staff/orders/:documentId/approve - Approve a requested order (decrements stock)
staffRoutes.post('/orders/:documentId/approve', async (c: AuthContext) => {
  const user = c.get('user');
  const documentId = c.req.param('documentId');
  const order: any = await c.env.DB.prepare('SELECT * FROM orders WHERE document_id = ?')
    .bind(documentId).first();
  if (!order) return c.json({ error: 'Order not found' }, 404);
  if (order.status !== 'requested') return c.json({ error: 'Only new orders can be approved' }, 400);

  const items = await c.env.DB.prepare('SELECT * FROM order_items WHERE order_id = ?')
    .bind(order.id).all();

  const stmts = [];
  for (const item of (items.results || []) as any[]) {
    if (!item.variant_document_id) continue;
    const variant: any = await c.env.DB.prepare('SELECT * FROM variants WHERE document_id = ?')
      .bind(item.variant_document_id).first();
    if (!variant) continue;
    const qty = Math.max(1, item.quantity ?? 1);
    stmts.push(
      c.env.DB.prepare(`
        UPDATE variants SET stock = MAX(0, stock - ?), reserved = MAX(0, reserved - ?),
          updated_at = datetime('now') WHERE id = ?
      `).bind(qty, qty, variant.id)
    );
  }
  if (order.session_id) {
    stmts.push(
      c.env.DB.prepare(
        `UPDATE reservations SET status = 'released', updated_at = datetime('now') WHERE session_id = ? AND status = 'converted'`
      ).bind(order.session_id)
    );
  }
  stmts.push(
    c.env.DB.prepare(
      `UPDATE orders SET status = 'approved', handled_by_id = ?, updated_at = datetime('now') WHERE id = ?`
    ).bind(user.id, order.id)
  );
  await c.env.DB.batch(stmts);

  await audit(c.env.DB, {
    actorId: user.id,
    action: 'order.approve',
    targetType: 'order',
    targetId: order.document_id,
    meta: { customerId: order.customer_id, sessionId: order.session_id, totalItems: order.total_items },
  });

  return c.json({ ok: true });
});

// POST /staff/orders/:documentId/checkout - Complete an approved order and close the session
staffRoutes.post('/orders/:documentId/checkout', async (c: AuthContext) => {
  const user = c.get('user');
  const documentId = c.req.param('documentId');
  const order: any = await c.env.DB.prepare('SELECT * FROM orders WHERE document_id = ?')
    .bind(documentId).first();
  if (!order) return c.json({ error: 'Order not found' }, 404);

  const stmts = [];
  if (order.session_id) {
    const active = await c.env.DB.prepare(
      `SELECT * FROM reservations WHERE session_id = ? AND status = 'active'`
    ).bind(order.session_id).all();
    for (const r of (active.results || []) as any[]) {
      const qty = Math.max(1, r.quantity ?? 1);
      stmts.push(
        c.env.DB.prepare(
          `UPDATE variants SET reserved = MAX(0, reserved - ?), updated_at = datetime('now') WHERE id = ?`
        ).bind(qty, r.variant_id)
      );
      stmts.push(
        c.env.DB.prepare(
          `UPDATE reservations SET status = 'released', updated_at = datetime('now') WHERE id = ?`
        ).bind(r.id)
      );
    }
  }
  stmts.push(
    c.env.DB.prepare(`
      UPDATE orders SET status = 'completed', completed_at = datetime('now'),
        handled_by_id = ?, updated_at = datetime('now') WHERE id = ?
    `).bind(user.id, order.id)
  );
  if (order.session_id) {
    stmts.push(
      c.env.DB.prepare(`
        UPDATE store_sessions SET status = 'checked_out', check_out_at = datetime('now'),
          master_pass_expires_at = NULL, updated_at = datetime('now') WHERE id = ?
      `).bind(order.session_id)
    );
  }
  await c.env.DB.batch(stmts);

  await audit(c.env.DB, {
    actorId: user.id,
    action: 'checkout',
    targetType: 'order',
    targetId: order.document_id,
    meta: { customerId: order.customer_id, sessionId: order.session_id },
  });

  return c.json({ ok: true });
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

// GET /staff/access/:categoryDocumentId/code - Get or create the access code + QR for a category
staffRoutes.get('/access/:categoryDocumentId/code', async (c: AuthContext) => {
  const categoryDocId = c.req.param('categoryDocumentId');
  const category: any = await c.env.DB.prepare('SELECT * FROM categories WHERE document_id = ?')
    .bind(categoryDocId).first();
  if (!category) return c.json({ error: 'Category not found' }, 404);

  let record: any = await c.env.DB.prepare('SELECT * FROM category_codes WHERE category_id = ?')
    .bind(category.id).first();
  if (!record) {
    await c.env.DB.prepare(`
      INSERT INTO category_codes (category_id, code, qr_token, version, generated_at)
      VALUES (?, ?, ?, 1, datetime('now'))
    `).bind(category.id, generateCode(), generateToken()).run();
    record = await c.env.DB.prepare('SELECT * FROM category_codes WHERE category_id = ?')
      .bind(category.id).first();
  }

  const base = (c.env.FRONTEND_URL || 'https://domexkids.com').replace(/\/+$/, '');
  return c.json({
    code: record.code,
    qrToken: record.qr_token,
    version: record.version,
    qrUrl: `${base}/unlock?t=${record.qr_token}`,
    category: { documentId: category.document_id, title: category.title },
  });
});

// POST /staff/unlock - Unlock a category for a customer session
staffRoutes.post('/unlock', async (c: AuthContext) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const sessionId = Number(body?.sessionId);
  const categoryDocumentId = typeof body?.categoryDocumentId === 'string' ? body.categoryDocumentId : '';
  if (!sessionId || !categoryDocumentId) {
    return c.json({ error: 'sessionId and categoryDocumentId are required' }, 400);
  }
  const session: any = await c.env.DB.prepare('SELECT * FROM store_sessions WHERE id = ?')
    .bind(sessionId).first();
  if (!session) return c.json({ error: 'Session not found' }, 404);
  const category: any = await c.env.DB.prepare('SELECT * FROM categories WHERE document_id = ?')
    .bind(categoryDocumentId).first();
  if (!category) return c.json({ error: 'Category not found' }, 404);

  const existing: any = await c.env.DB.prepare(
    'SELECT * FROM category_access WHERE session_id = ? AND category_id = ? AND active = 1'
  ).bind(session.id, category.id).first();
  if (!existing) {
    await c.env.DB.prepare(`
      INSERT INTO category_access (session_id, category_id, method, granted_by_id, granted_at, active)
      VALUES (?, ?, 'remote', ?, datetime('now'), 1)
    `).bind(session.id, category.id, user.id).run();
  }

  await audit(c.env.DB, {
    actorId: user.id,
    action: 'unlock.remote',
    targetType: 'category',
    targetId: category.document_id,
    meta: { sessionId: session.id, customerId: session.customer_id },
  });
  return c.json({ ok: true });
});

// POST /staff/master-pass - Grant a 2-hour master pass to a session
staffRoutes.post('/master-pass', async (c: AuthContext) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const sessionId = Number(body?.sessionId);
  if (!sessionId) return c.json({ error: 'sessionId is required' }, 400);
  const session: any = await c.env.DB.prepare('SELECT * FROM store_sessions WHERE id = ?')
    .bind(sessionId).first();
  if (!session) return c.json({ error: 'Session not found' }, 404);
  if (isMasterPassActive(session)) {
    return c.json({ error: 'A Master Pass is already active for this customer' }, 400);
  }

  const expiresAt = new Date(Date.now() + MASTER_PASS_HOURS * 60 * 60 * 1000).toISOString();
  await c.env.DB.prepare(`
    UPDATE store_sessions SET master_pass_expires_at = ?, updated_at = datetime('now') WHERE id = ?
  `).bind(expiresAt, session.id).run();

  await audit(c.env.DB, {
    actorId: user.id,
    action: 'master_pass',
    targetType: 'store-session',
    targetId: session.document_id,
    meta: { expiresAt },
  });
  return c.json({ ok: true, masterPassExpiresAt: expiresAt });
});

// POST /staff/master-pass/release - Remove a session's master pass
staffRoutes.post('/master-pass/release', async (c: AuthContext) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const sessionId = Number(body?.sessionId);
  if (!sessionId) return c.json({ error: 'sessionId is required' }, 400);
  const session: any = await c.env.DB.prepare('SELECT * FROM store_sessions WHERE id = ?')
    .bind(sessionId).first();
  if (!session) return c.json({ error: 'Session not found' }, 404);

  await c.env.DB.prepare(`
    UPDATE store_sessions SET master_pass_expires_at = NULL, updated_at = datetime('now') WHERE id = ?
  `).bind(session.id).run();

  await audit(c.env.DB, {
    actorId: user.id,
    action: 'master_pass.release',
    targetType: 'store-session',
    targetId: session.document_id,
  });
  return c.json({ ok: true });
});

// POST /staff/codes/:categoryDocumentId/regenerate - Regenerate unlock code
staffRoutes.post('/codes/:categoryDocumentId/regenerate', async (c: AuthContext) => {
  const categoryDocId = c.req.param('categoryDocumentId');

  const category: any = await c.env.DB.prepare('SELECT * FROM categories WHERE document_id = ?').bind(categoryDocId).first();
  if (!category) return c.json({ error: 'Category not found' }, 404);

  let codeRecord: any = await c.env.DB.prepare('SELECT * FROM category_codes WHERE category_id = ?').bind(category.id).first();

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
    code: codeRecord.code,
    qrToken: codeRecord.qr_token,
    version: codeRecord.version,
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

// POST /staff/master-pass/:sessionId - Grant master pass (legacy path)
staffRoutes.post('/master-pass/:sessionId', async (c: AuthContext) => {
  const sessionId = parseInt(c.req.param('sessionId'), 10);

  const expiresAt = new Date(Date.now() + MASTER_PASS_HOURS * 60 * 60 * 1000).toISOString();

  await c.env.DB.prepare(`
    UPDATE store_sessions SET master_pass_expires_at = ?, updated_at = datetime('now') WHERE id = ?
  `).bind(expiresAt, sessionId).run();

  return c.json({ ok: true, expiresAt });
});
