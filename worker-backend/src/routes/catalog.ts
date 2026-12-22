import { Hono } from 'hono';
import type { Env } from '../index';
import { generateDocumentId, generateCode, generateToken, RESERVATION_MINUTES } from '../lib/utils';
import { requireAuth, getOptionalUser, isPrivileged, type User, type AuthContext } from '../lib/middleware';

export const catalogRoutes = new Hono<{ Bindings: Env }>();

// Helper: Get or create active session for user
async function getActiveSession(db: D1Database, userId: number, create = false) {
  let session = await db.prepare(`
    SELECT * FROM store_sessions WHERE customer_id = ? AND status = 'checked_in' ORDER BY check_in_at DESC LIMIT 1
  `).bind(userId).first();

  if (!session && create) {
    const documentId = generateDocumentId();
    await db.prepare(`
      INSERT INTO store_sessions (document_id, customer_id, status, check_in_at) VALUES (?, ?, 'checked_in', datetime('now'))
    `).bind(documentId, userId).run();
    session = await db.prepare('SELECT * FROM store_sessions WHERE document_id = ?').bind(documentId).first();
  }
  return session;
}

// Helper: Check if master pass is active
function isMasterPassActive(session: any): boolean {
  if (!session?.master_pass_expires_at) return false;
  return new Date(session.master_pass_expires_at) > new Date();
}

// Helper: Expire stale reservations
async function expireStaleReservations(db: D1Database) {
  const now = new Date().toISOString();
  const stale = await db.prepare(`
    SELECT r.*, v.reserved as variant_reserved FROM reservations r
    JOIN variants v ON r.variant_id = v.id
    WHERE r.status = 'active' AND r.expires_at < ?
  `).bind(now).all();

  for (const r of stale.results || []) {
    await db.prepare(`UPDATE variants SET reserved = MAX(0, reserved - ?) WHERE id = ?`)
      .bind(r.quantity, r.variant_id).run();
    await db.prepare(`UPDATE reservations SET status = 'expired' WHERE id = ?`)
      .bind(r.id).run();
  }
}

// GET /catalog/products - Public product listing
catalogRoutes.get('/products', async (c) => {
  const user = await getOptionalUser(c);
  const session = user ? await getActiveSession(c.env.DB, user.id, true) : null;
  if (user && session) await expireStaleReservations(c.env.DB);

  const privileged = user ? isPrivileged(user as User) : false;
  const master = session ? isMasterPassActive(session) : false;

  // Get all published products with their categories and variants
  const products = await c.env.DB.prepare(`
    SELECT p.*, c.document_id as cat_doc_id, c.title as cat_title
    FROM products p
    LEFT JOIN categories c ON p.category_id = c.id
    WHERE p.published_at IS NOT NULL AND c.published_at IS NOT NULL
    ORDER BY p.created_at DESC
  `).all();

  const result = [];
  for (const p of products.results || []) {
    // Get photos
    const photos = await c.env.DB.prepare(
      'SELECT url FROM product_photos WHERE product_id = ? ORDER BY sort_order'
    ).bind(p.id).all();

    // Get variants
    const variants = await c.env.DB.prepare(
      'SELECT * FROM variants WHERE product_id = ?'
    ).bind(p.id).all();

    result.push({
      documentId: p.document_id,
      title: p.title,
      tagline: p.tagline,
      subText: p.sub_text,
      description: p.description,
      price: p.price,
      photos: (photos.results || []).map((ph: any) => ({ url: ph.url })),
      showOnHomepage: Boolean(p.show_on_homepage),
      category: p.cat_doc_id ? { documentId: p.cat_doc_id, title: p.cat_title } : null,
      subcategory: null,
      unlocked: true, // All products are publicly browsable
      variants: (variants.results || []).map((v: any) => ({
        documentId: v.document_id,
        color: v.color,
        size: v.size,
        sku: v.sku,
        photo: v.photo_url ? { url: v.photo_url } : null,
        stock: v.stock || 0,
        available: Math.max(0, (v.stock || 0) - (v.reserved || 0)),
      })),
    });
  }

  const cartCount = session
    ? (await c.env.DB.prepare('SELECT COUNT(*) as count FROM reservations WHERE session_id = ? AND status = ?')
        .bind(session.id, 'active').first<{ count: number }>())?.count || 0
    : 0;

  return c.json({
    masterPassActive: master,
    cartCount,
    isAuthenticated: Boolean(user),
    products: result,
  });
});

// GET /catalog/cart - Get cart items
catalogRoutes.get('/cart', requireAuth, async (c: AuthContext) => {
  const user = c.get('user');
  const session = await getActiveSession(c.env.DB, user.id, true);
  if (!session) return c.json({ items: [] });

  await expireStaleReservations(c.env.DB);

  const items = await c.env.DB.prepare(`
    SELECT r.*, p.document_id as product_doc_id, p.title as product_title
    FROM reservations r
    LEFT JOIN products p ON r.product_id = p.id
    WHERE r.session_id = ? AND r.status = 'active'
    ORDER BY r.reserved_at ASC
  `).bind(session.id).all();

  const result = [];
  for (const r of items.results || []) {
    // Get product photos
    const photos = await c.env.DB.prepare(
      'SELECT url FROM product_photos WHERE product_id = ? ORDER BY sort_order LIMIT 1'
    ).bind(r.product_id).all();

    result.push({
      id: r.id,
      quantity: r.quantity,
      expiresAt: r.expires_at,
      color: r.color,
      size: r.size,
      sku: r.sku,
      product: r.product_doc_id ? {
        documentId: r.product_doc_id,
        title: r.product_title,
        photos: (photos.results || []).map((ph: any) => ({ url: ph.url })),
      } : null,
    });
  }

  return c.json({ items: result });
});

// POST /catalog/cart - Add to cart
catalogRoutes.post('/cart', requireAuth, async (c: AuthContext) => {
  const user = c.get('user');
  const { variantDocumentId, quantity = 1 } = await c.req.json();
  const qty = Math.max(1, parseInt(quantity, 10) || 1);

  if (!variantDocumentId) {
    return c.json({ error: 'variantDocumentId is required' }, 400);
  }

  const session = await getActiveSession(c.env.DB, user.id, true);
  if (!session) return c.json({ error: 'Session not found' }, 400);

  await expireStaleReservations(c.env.DB);

  const variant = await c.env.DB.prepare(`
    SELECT v.*, p.id as prod_id, p.category_id FROM variants v
    JOIN products p ON v.product_id = p.id
    WHERE v.document_id = ?
  `).bind(variantDocumentId).first<any>();

  if (!variant) return c.json({ error: 'Variant not found' }, 404);

  const available = (variant.stock || 0) - (variant.reserved || 0);
  if (available < qty) {
    return c.json({ ok: false, message: 'Not enough stock available', available });
  }

  // Check for existing reservation
  const existing = await c.env.DB.prepare(`
    SELECT * FROM reservations WHERE session_id = ? AND variant_id = ? AND status = 'active'
  `).bind(session.id, variant.id).first();

  const expiresAt = new Date(Date.now() + RESERVATION_MINUTES * 60 * 1000).toISOString();

  if (existing) {
    await c.env.DB.prepare(`
      UPDATE reservations SET quantity = quantity + ?, expires_at = ?, updated_at = datetime('now') WHERE id = ?
    `).bind(qty, expiresAt, existing.id).run();
  } else {
    await c.env.DB.prepare(`
      INSERT INTO reservations (session_id, product_id, variant_id, color, size, sku, quantity, status, reserved_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'active', datetime('now'), ?)
    `).bind(session.id, variant.prod_id, variant.id, variant.color, variant.size, variant.sku, qty, expiresAt).run();
  }

  await c.env.DB.prepare(`UPDATE variants SET reserved = reserved + ? WHERE id = ?`).bind(qty, variant.id).run();

  return c.json({ ok: true, available: available - qty });
});

// PATCH /catalog/cart/:id - Update cart quantity
catalogRoutes.patch('/cart/:id', requireAuth, async (c: AuthContext) => {
  const user = c.get('user');
  const id = parseInt(c.req.param('id'), 10);
  const { quantity } = await c.req.json();
  const qty = parseInt(quantity, 10);

  if (!Number.isFinite(qty) || qty < 1) {
    return c.json({ error: 'quantity must be 1 or more' }, 400);
  }

  const session = await getActiveSession(c.env.DB, user.id, true);
  if (!session) return c.json({ error: 'Session not found' }, 400);

  const reservation = await c.env.DB.prepare(`
    SELECT r.*, v.stock, v.reserved as variant_reserved FROM reservations r
    JOIN variants v ON r.variant_id = v.id
    WHERE r.id = ? AND r.session_id = ? AND r.status = 'active'
  `).bind(id, session.id).first<any>();

  if (!reservation) return c.json({ error: 'Cart item not found' }, 404);

  const delta = qty - reservation.quantity;
  if (delta > 0) {
    const available = (reservation.stock || 0) - (reservation.variant_reserved || 0);
    if (available < delta) {
      return c.json({ ok: false, message: 'Not enough stock available', available });
    }
  }

  await c.env.DB.prepare(`UPDATE reservations SET quantity = ?, updated_at = datetime('now') WHERE id = ?`)
    .bind(qty, id).run();
  await c.env.DB.prepare(`UPDATE variants SET reserved = MAX(0, reserved + ?) WHERE id = ?`)
    .bind(delta, reservation.variant_id).run();

  return c.json({ ok: true });
});

// DELETE /catalog/cart/:id - Remove from cart
catalogRoutes.delete('/cart/:id', requireAuth, async (c: AuthContext) => {
  const user = c.get('user');
  const id = parseInt(c.req.param('id'), 10);

  const session = await getActiveSession(c.env.DB, user.id, true);
  if (!session) return c.json({ error: 'Session not found' }, 400);

  const reservation = await c.env.DB.prepare(`
    SELECT * FROM reservations WHERE id = ? AND session_id = ? AND status = 'active'
  `).bind(id, session.id).first<any>();

  if (!reservation) return c.json({ error: 'Cart item not found' }, 404);

  await c.env.DB.prepare(`UPDATE variants SET reserved = MAX(0, reserved - ?) WHERE id = ?`)
    .bind(reservation.quantity, reservation.variant_id).run();
  await c.env.DB.prepare(`UPDATE reservations SET status = 'released', updated_at = datetime('now') WHERE id = ?`)
    .bind(id).run();

  return c.json({ ok: true });
});

// POST /catalog/request - Submit order
catalogRoutes.post('/request', requireAuth, async (c: AuthContext) => {
  const user = c.get('user');
  const session = await getActiveSession(c.env.DB, user.id, true);
  if (!session) return c.json({ error: 'Session not found' }, 400);

  await expireStaleReservations(c.env.DB);

  const items = await c.env.DB.prepare(`
    SELECT r.*, p.document_id as product_doc_id, p.title as product_title, v.document_id as variant_doc_id
    FROM reservations r
    LEFT JOIN products p ON r.product_id = p.id
    LEFT JOIN variants v ON r.variant_id = v.id
    WHERE r.session_id = ? AND r.status = 'active'
  `).bind(session.id).all();

  if (!items.results?.length) {
    return c.json({ ok: false, message: 'Your cart is empty' });
  }

  const totalItems = items.results.reduce((sum: number, r: any) => sum + r.quantity, 0);
  const orderDocId = generateDocumentId();

  // Create order
  await c.env.DB.prepare(`
    INSERT INTO orders (document_id, session_id, customer_id, status, total_items, requested_at)
    VALUES (?, ?, ?, 'requested', ?, datetime('now'))
  `).bind(orderDocId, session.id, user.id, totalItems).run();

  const order = await c.env.DB.prepare('SELECT * FROM orders WHERE document_id = ?').bind(orderDocId).first();

  // Create order items
  for (const r of items.results) {
    await c.env.DB.prepare(`
      INSERT INTO order_items (order_id, title, product_document_id, variant_document_id, color, size, sku, quantity)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(order!.id, r.product_title || 'Item', r.product_doc_id, r.variant_doc_id, r.color, r.size, r.sku, r.quantity).run();
  }

  // Convert reservations
  await c.env.DB.prepare(`
    UPDATE reservations SET status = 'converted', expires_at = NULL, updated_at = datetime('now')
    WHERE session_id = ? AND status = 'active'
  `).bind(session.id).run();

  return c.json({ ok: true, order: { documentId: orderDocId, totalItems } });
});

// GET /catalog/orders - Get user's orders
catalogRoutes.get('/orders', requireAuth, async (c: AuthContext) => {
  const user = c.get('user');

  const orders = await c.env.DB.prepare(`
    SELECT * FROM orders WHERE customer_id = ? ORDER BY requested_at DESC LIMIT 100
  `).bind(user.id).all();

  const result = [];
  for (const o of orders.results || []) {
    const items = await c.env.DB.prepare('SELECT * FROM order_items WHERE order_id = ?').bind(o.id).all();
    result.push({
      documentId: o.document_id,
      status: o.status,
      requestedAt: o.requested_at,
      completedAt: o.completed_at,
      totalItems: o.total_items || 0,
      items: items.results || [],
    });
  }

  return c.json({ orders: result });
});
