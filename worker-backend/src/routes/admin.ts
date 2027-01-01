import { Hono } from 'hono';
import type { Env } from '../index';
import { generateDocumentId } from '../lib/utils';
import { requireAuth, requireRole, type AuthContext } from '../lib/middleware';

export const adminRoutes = new Hono<{ Bindings: Env }>();

adminRoutes.use('*', requireAuth);
adminRoutes.use('*', requireRole(['admin']));

const CDN_FALLBACK = 'https://cdn.domexkids.com';

function cdnBase(env: Env): string {
  return (env.CDN_URL || CDN_FALLBACK).replace(/\/+$/, '');
}

function toBool(v: unknown, fallback = false): boolean {
  if (v === undefined || v === null) return fallback;
  return v === true || v === 1 || v === '1' || v === 'true';
}

function toInt(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : fallback;
}

function toPrice(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function cleanUrl(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s ? s : null;
}

const YT_RE = /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/;
const IG_RE = /instagram\.com\/(?:reel|reels|p)\/([A-Za-z0-9_-]+)/;

function parseVideoUrl(videoUrl: string): { platform: 'youtube' | 'instagram'; videoId: string } | null {
  const url = videoUrl.trim();
  if (!url) return null;
  if (/youtube\.com|youtu\.be/i.test(url)) {
    const m = url.match(YT_RE);
    if (m) return { platform: 'youtube', videoId: m[1] };
    if (/^[A-Za-z0-9_-]{11}$/.test(url)) return { platform: 'youtube', videoId: url };
    return null;
  }
  if (/instagram\.com/i.test(url)) {
    const m = url.match(IG_RE);
    if (m) return { platform: 'instagram', videoId: m[1] };
    return null;
  }
  return null;
}

function videoUrlFor(platform: string, videoId: string): string {
  return platform === 'instagram'
    ? `https://www.instagram.com/reel/${videoId}/`
    : `https://youtu.be/${videoId}`;
}

// ---------------------------------------------------------------------------
// Media (R2 uploads)
// ---------------------------------------------------------------------------

adminRoutes.get('/media', async (c) => {
  const cursor = c.req.query('cursor') || undefined;
  const listed = await c.env.MEDIA.list({ limit: 200, cursor });
  const base = cdnBase(c.env);
  return c.json({
    items: (listed.objects || [])
      .map((o: any) => ({
        key: o.key,
        url: `${base}/${o.key}`,
        size: o.size,
        uploaded: o.uploaded ? new Date(o.uploaded).toISOString() : null,
      }))
      .sort((a: any, b: any) => String(b.uploaded || '').localeCompare(String(a.uploaded || ''))),
    cursor: listed.truncated ? listed.cursor : null,
  });
});

adminRoutes.post('/upload', async (c) => {
  const form = await c.req.formData();
  const entry: any = form.get('file');
  if (!entry || typeof entry === 'string' || typeof entry.arrayBuffer !== 'function') {
    return c.json({ error: 'file is required' }, 400);
  }
  const file = entry as File;
  if (file.size > 15 * 1024 * 1024) {
    return c.json({ error: 'File is too large (max 15 MB)' }, 400);
  }
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  const baseName = (file.name.replace(/\.[^.]+$/, '') || 'image')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'image';
  const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
  const key = `${baseName}_${suffix}.${ext}`;

  await c.env.MEDIA.put(key, await file.arrayBuffer(), {
    httpMetadata: {
      contentType: file.type || 'application/octet-stream',
      cacheControl: 'public, max-age=31536000, immutable',
    },
  });

  return c.json({ key, url: `${cdnBase(c.env)}/${key}` });
});

adminRoutes.delete('/media', async (c) => {
  let key = c.req.query('key') || '';
  if (!key) {
    const body = await c.req.json().catch(() => ({}));
    key = typeof body?.key === 'string' ? body.key : '';
  }
  key = key.trim();
  if (!key) return c.json({ error: 'key is required' }, 400);
  await c.env.MEDIA.delete(key);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

adminRoutes.get('/categories', async (c) => {
  const rows = await c.env.DB.prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS product_count
    FROM categories c ORDER BY c.title ASC
  `).all();
  const categories = (rows.results || []).map((r: any) => ({
    documentId: r.document_id,
    title: r.title,
    description: r.description,
    imageUrl: r.image_url,
    showOnHomepage: Boolean(r.show_on_homepage),
    published: Boolean(r.published_at),
    productCount: r.product_count ?? 0,
  }));
  return c.json({ categories });
});

adminRoutes.post('/categories', async (c) => {
  const body = await c.req.json();
  const title = String(body.title ?? '').trim();
  if (!title) return c.json({ error: 'Title is required' }, 400);
  const documentId = generateDocumentId();
  await c.env.DB.prepare(`
    INSERT INTO categories (document_id, title, description, image_url, show_on_homepage, published_at)
    VALUES (?, ?, ?, ?, ?, ${toBool(body.published, true) ? "datetime('now')" : 'NULL'})
  `).bind(
    documentId,
    title,
    body.description ?? null,
    cleanUrl(body.imageUrl),
    toBool(body.showOnHomepage, true) ? 1 : 0
  ).run();
  return c.json({ ok: true, documentId });
});

adminRoutes.patch('/categories/:documentId', async (c) => {
  const documentId = c.req.param('documentId');
  const body = await c.req.json();
  const existing: any = await c.env.DB.prepare(
    'SELECT * FROM categories WHERE document_id = ?'
  ).bind(documentId).first();
  if (!existing) return c.json({ error: 'Category not found' }, 404);

  const title = body.title !== undefined ? String(body.title).trim() : existing.title;
  if (!title) return c.json({ error: 'Title is required' }, 400);

  let publishedAt = existing.published_at;
  if (body.published !== undefined) {
    publishedAt = toBool(body.published) ? (publishedAt || new Date().toISOString().slice(0, 19).replace('T', ' ')) : null;
  }

  await c.env.DB.prepare(`
    UPDATE categories SET title = ?, description = ?, image_url = ?, show_on_homepage = ?,
      published_at = ?, updated_at = datetime('now') WHERE id = ?
  `).bind(
    title,
    body.description !== undefined ? body.description : existing.description,
    body.imageUrl !== undefined ? cleanUrl(body.imageUrl) : existing.image_url,
    body.showOnHomepage !== undefined ? (toBool(body.showOnHomepage) ? 1 : 0) : existing.show_on_homepage,
    publishedAt,
    existing.id
  ).run();
  return c.json({ ok: true });
});

adminRoutes.delete('/categories/:documentId', async (c) => {
  const documentId = c.req.param('documentId');
  const existing: any = await c.env.DB.prepare(
    'SELECT * FROM categories WHERE document_id = ?'
  ).bind(documentId).first();
  if (!existing) return c.json({ error: 'Category not found' }, 404);
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE products SET category_id = NULL WHERE category_id = ?').bind(existing.id),
    c.env.DB.prepare('UPDATE subcategories SET category_id = NULL WHERE category_id = ?').bind(existing.id),
    c.env.DB.prepare('DELETE FROM category_codes WHERE category_id = ?').bind(existing.id),
    c.env.DB.prepare('DELETE FROM category_access WHERE category_id = ?').bind(existing.id),
    c.env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(existing.id),
  ]);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Sub-categories
// ---------------------------------------------------------------------------

adminRoutes.get('/subcategories', async (c) => {
  const rows = await c.env.DB.prepare(`
    SELECT s.*, cat.document_id AS cat_doc_id, cat.title AS cat_title
    FROM subcategories s LEFT JOIN categories cat ON s.category_id = cat.id
    ORDER BY s.title ASC
  `).all();
  const subcategories = (rows.results || []).map((r: any) => ({
    documentId: r.document_id,
    title: r.title,
    description: r.description,
    imageUrl: r.image_url,
    categoryDocumentId: r.cat_doc_id,
    categoryTitle: r.cat_title,
    published: Boolean(r.published_at),
  }));
  return c.json({ subcategories });
});

adminRoutes.post('/subcategories', async (c) => {
  const body = await c.req.json();
  const title = String(body.title ?? '').trim();
  if (!title) return c.json({ error: 'Title is required' }, 400);
  const documentId = generateDocumentId();
  await c.env.DB.prepare(`
    INSERT INTO subcategories (document_id, title, description, image_url, category_id, published_at)
    VALUES (?, ?, ?, ?, (SELECT id FROM categories WHERE document_id = ?), ${
      toBool(body.published, true) ? "datetime('now')" : 'NULL'
    })
  `).bind(
    documentId,
    title,
    body.description ?? null,
    cleanUrl(body.imageUrl),
    body.categoryDocumentId || null
  ).run();
  return c.json({ ok: true, documentId });
});

adminRoutes.patch('/subcategories/:documentId', async (c) => {
  const documentId = c.req.param('documentId');
  const body = await c.req.json();
  const existing: any = await c.env.DB.prepare(
    'SELECT * FROM subcategories WHERE document_id = ?'
  ).bind(documentId).first();
  if (!existing) return c.json({ error: 'Sub-category not found' }, 404);

  const title = body.title !== undefined ? String(body.title).trim() : existing.title;
  if (!title) return c.json({ error: 'Title is required' }, 400);

  let categoryId = existing.category_id;
  if (body.categoryDocumentId !== undefined) {
    if (body.categoryDocumentId) {
      const cat: any = await c.env.DB.prepare('SELECT id FROM categories WHERE document_id = ?')
        .bind(body.categoryDocumentId).first();
      categoryId = cat?.id ?? null;
    } else {
      categoryId = null;
    }
  }

  let publishedAt = existing.published_at;
  if (body.published !== undefined) {
    publishedAt = toBool(body.published) ? (publishedAt || new Date().toISOString().slice(0, 19).replace('T', ' ')) : null;
  }

  await c.env.DB.prepare(`
    UPDATE subcategories SET title = ?, description = ?, image_url = ?, category_id = ?,
      published_at = ?, updated_at = datetime('now') WHERE id = ?
  `).bind(
    title,
    body.description !== undefined ? body.description : existing.description,
    body.imageUrl !== undefined ? cleanUrl(body.imageUrl) : existing.image_url,
    categoryId,
    publishedAt,
    existing.id
  ).run();
  return c.json({ ok: true });
});

adminRoutes.delete('/subcategories/:documentId', async (c) => {
  const documentId = c.req.param('documentId');
  const existing: any = await c.env.DB.prepare(
    'SELECT * FROM subcategories WHERE document_id = ?'
  ).bind(documentId).first();
  if (!existing) return c.json({ error: 'Sub-category not found' }, 404);
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE products SET subcategory_id = NULL WHERE subcategory_id = ?').bind(existing.id),
    c.env.DB.prepare('DELETE FROM subcategories WHERE id = ?').bind(existing.id),
  ]);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Products (+ photos + variants)
// ---------------------------------------------------------------------------

async function syncPhotos(db: D1Database, productId: number, photos: string[]) {
  await db.prepare('DELETE FROM product_photos WHERE product_id = ?').bind(productId).run();
  for (let i = 0; i < photos.length; i++) {
    const url = cleanUrl(photos[i]);
    if (!url) continue;
    await db.prepare(
      'INSERT INTO product_photos (product_id, url, sort_order) VALUES (?, ?, ?)'
    ).bind(productId, url, i).run();
  }
}

async function syncVariants(
  db: D1Database,
  productId: number,
  variants: any[]
) {
  const existingRows = await db
    .prepare('SELECT * FROM variants WHERE product_id = ?')
    .bind(productId)
    .all();
  const existing = new Map<string, any>();
  for (const v of (existingRows.results || []) as any[]) existing.set(v.document_id, v);

  const keep = new Set<string>();
  for (const v of variants) {
    const color = String(v.color ?? '').trim();
    const size = String(v.size ?? '').trim();
    if (!color || !size) continue;
    const sku = v.sku !== undefined && v.sku !== null && String(v.sku).trim() !== '' ? String(v.sku).trim() : null;
    const photoUrl = cleanUrl(v.photoUrl);
    const stock = toInt(v.stock, 0);
    const reserved = toInt(v.reserved, 0);
    const docId = typeof v.documentId === 'string' && v.documentId ? v.documentId : null;

    if (docId && existing.has(docId)) {
      keep.add(docId);
      await db.prepare(`
        UPDATE variants SET color = ?, size = ?, sku = ?, photo_url = ?, stock = ?, reserved = ?,
          updated_at = datetime('now') WHERE id = ?
      `).bind(color, size, sku, photoUrl, stock, reserved, existing.get(docId).id).run();
    } else {
      const newDocId = docId || generateDocumentId();
      keep.add(newDocId);
      await db.prepare(`
        INSERT INTO variants (document_id, product_id, color, size, sku, photo_url, stock, reserved)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(newDocId, productId, color, size, sku, photoUrl, stock, reserved).run();
    }
  }

  for (const [docId, row] of existing) {
    if (keep.has(docId)) continue;
    await db.prepare('DELETE FROM reservations WHERE variant_id = ?').bind(row.id).run();
    await db.prepare('DELETE FROM variants WHERE id = ?').bind(row.id).run();
  }
}

adminRoutes.get('/products', async (c) => {
  const rows = await c.env.DB.prepare(`
    SELECT p.*, c.document_id AS cat_doc_id, c.title AS cat_title,
      s.document_id AS sub_doc_id, s.title AS sub_title
    FROM products p
    LEFT JOIN categories c ON p.category_id = c.id
    LEFT JOIN subcategories s ON p.subcategory_id = s.id
    ORDER BY p.created_at DESC, p.id DESC
  `).all();

  const products = [];
  for (const p of (rows.results || []) as any[]) {
    const photos = await c.env.DB.prepare(
      'SELECT id, url, sort_order FROM product_photos WHERE product_id = ? ORDER BY sort_order, id'
    ).bind(p.id).all();
    const variants = await c.env.DB.prepare(
      'SELECT * FROM variants WHERE product_id = ? ORDER BY id'
    ).bind(p.id).all();
    products.push({
      documentId: p.document_id,
      title: p.title,
      tagline: p.tagline,
      subText: p.sub_text,
      description: p.description,
      price: p.price,
      showOnHomepage: Boolean(p.show_on_homepage),
      published: Boolean(p.published_at),
      categoryDocumentId: p.cat_doc_id || null,
      categoryTitle: p.cat_title || null,
      subcategoryDocumentId: p.sub_doc_id || null,
      subcategoryTitle: p.sub_title || null,
      photos: (photos.results || []).map((ph: any) => ({ id: ph.id, url: ph.url })),
      variants: (variants.results || []).map((v: any) => ({
        documentId: v.document_id,
        color: v.color,
        size: v.size,
        sku: v.sku,
        photoUrl: v.photo_url,
        stock: v.stock || 0,
        reserved: v.reserved || 0,
      })),
      createdAt: p.created_at,
    });
  }
  return c.json({ products });
});

adminRoutes.post('/products', async (c) => {
  const body = await c.req.json();
  const title = String(body.title ?? '').trim();
  if (!title) return c.json({ error: 'Title is required' }, 400);

  const documentId = generateDocumentId();
  const result: any = await c.env.DB.prepare(`
    INSERT INTO products (document_id, title, tagline, sub_text, description, price, show_on_homepage,
      category_id, subcategory_id, published_at)
    VALUES (?, ?, ?, ?, ?, ?, ?,
      (SELECT id FROM categories WHERE document_id = ?),
      (SELECT id FROM subcategories WHERE document_id = ?),
      ${toBool(body.published, false) ? "datetime('now')" : 'NULL'})
  `).bind(
    documentId,
    title,
    body.tagline ?? null,
    body.subText ?? null,
    body.description ?? null,
    toPrice(body.price),
    toBool(body.showOnHomepage, false) ? 1 : 0,
    body.categoryDocumentId || null,
    body.subcategoryDocumentId || null
  ).run();

  const productId = result.meta?.last_row_id;
  const created: any = await c.env.DB.prepare('SELECT id FROM products WHERE document_id = ?')
    .bind(documentId).first();
  const pid = created?.id ?? productId;

  if (Array.isArray(body.photos)) await syncPhotos(c.env.DB, pid, body.photos);
  if (Array.isArray(body.variants)) await syncVariants(c.env.DB, pid, body.variants);

  return c.json({ ok: true, documentId });
});

adminRoutes.patch('/products/:documentId', async (c) => {
  const documentId = c.req.param('documentId');
  const body = await c.req.json();
  const existing: any = await c.env.DB.prepare(
    'SELECT * FROM products WHERE document_id = ?'
  ).bind(documentId).first();
  if (!existing) return c.json({ error: 'Product not found' }, 404);

  const title = body.title !== undefined ? String(body.title).trim() : existing.title;
  if (!title) return c.json({ error: 'Title is required' }, 400);

  let categoryId = existing.category_id;
  if (body.categoryDocumentId !== undefined) {
    if (body.categoryDocumentId) {
      const cat: any = await c.env.DB.prepare('SELECT id FROM categories WHERE document_id = ?')
        .bind(body.categoryDocumentId).first();
      categoryId = cat?.id ?? null;
    } else categoryId = null;
  }
  let subcategoryId = existing.subcategory_id;
  if (body.subcategoryDocumentId !== undefined) {
    if (body.subcategoryDocumentId) {
      const sub: any = await c.env.DB.prepare('SELECT id FROM subcategories WHERE document_id = ?')
        .bind(body.subcategoryDocumentId).first();
      subcategoryId = sub?.id ?? null;
    } else subcategoryId = null;
  }

  let publishedAt = existing.published_at;
  if (body.published !== undefined) {
    publishedAt = toBool(body.published)
      ? (publishedAt || new Date().toISOString().slice(0, 19).replace('T', ' '))
      : null;
  }

  await c.env.DB.prepare(`
    UPDATE products SET title = ?, tagline = ?, sub_text = ?, description = ?, price = ?,
      show_on_homepage = ?, category_id = ?, subcategory_id = ?, published_at = ?,
      updated_at = datetime('now') WHERE id = ?
  `).bind(
    title,
    body.tagline !== undefined ? body.tagline : existing.tagline,
    body.subText !== undefined ? body.subText : existing.sub_text,
    body.description !== undefined ? body.description : existing.description,
    body.price !== undefined ? toPrice(body.price) : existing.price,
    body.showOnHomepage !== undefined ? (toBool(body.showOnHomepage) ? 1 : 0) : existing.show_on_homepage,
    categoryId,
    subcategoryId,
    publishedAt,
    existing.id
  ).run();

  if (Array.isArray(body.photos)) await syncPhotos(c.env.DB, existing.id, body.photos);
  if (Array.isArray(body.variants)) await syncVariants(c.env.DB, existing.id, body.variants);

  return c.json({ ok: true });
});

adminRoutes.delete('/products/:documentId', async (c) => {
  const documentId = c.req.param('documentId');
  const existing: any = await c.env.DB.prepare(
    'SELECT * FROM products WHERE document_id = ?'
  ).bind(documentId).first();
  if (!existing) return c.json({ error: 'Product not found' }, 404);

  const variants = await c.env.DB.prepare('SELECT id FROM variants WHERE product_id = ?')
    .bind(existing.id).all();
  const stmts = [];
  for (const v of (variants.results || []) as any[]) {
    stmts.push(c.env.DB.prepare('DELETE FROM reservations WHERE variant_id = ?').bind(v.id));
  }
  stmts.push(c.env.DB.prepare('DELETE FROM variants WHERE product_id = ?').bind(existing.id));
  stmts.push(c.env.DB.prepare('DELETE FROM product_photos WHERE product_id = ?').bind(existing.id));
  stmts.push(c.env.DB.prepare('DELETE FROM products WHERE id = ?').bind(existing.id));
  await c.env.DB.batch(stmts);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Videos
// ---------------------------------------------------------------------------

adminRoutes.get('/videos', async (c) => {
  const rows = await c.env.DB.prepare('SELECT * FROM videos ORDER BY sort_order ASC, id DESC').all();
  const videos = (rows.results || []).map((v: any) => ({
    documentId: v.document_id,
    title: v.title,
    videoUrl: videoUrlFor(v.platform, v.video_id),
    platform: v.platform,
    videoId: v.video_id,
    published: Boolean(v.published_at),
    sortOrder: v.sort_order || 0,
  }));
  return c.json({ videos });
});

adminRoutes.post('/videos', async (c) => {
  const body = await c.req.json();
  const title = String(body.title ?? '').trim();
  const parsed = parseVideoUrl(String(body.videoUrl ?? ''));
  if (!title) return c.json({ error: 'Title is required' }, 400);
  if (!parsed) return c.json({ error: 'Enter a valid YouTube or Instagram URL' }, 400);

  const documentId = generateDocumentId();
  await c.env.DB.prepare(`
    INSERT INTO videos (document_id, title, platform, video_id, sort_order, published_at)
    VALUES (?, ?, ?, ?, ?, ${toBool(body.published, true) ? "datetime('now')" : 'NULL'})
  `).bind(documentId, title, parsed.platform, parsed.videoId, toInt(body.sortOrder, 0)).run();
  return c.json({ ok: true, documentId });
});

adminRoutes.patch('/videos/:documentId', async (c) => {
  const documentId = c.req.param('documentId');
  const body = await c.req.json();
  const existing: any = await c.env.DB.prepare(
    'SELECT * FROM videos WHERE document_id = ?'
  ).bind(documentId).first();
  if (!existing) return c.json({ error: 'Video not found' }, 404);

  const title = body.title !== undefined ? String(body.title).trim() : existing.title;
  if (!title) return c.json({ error: 'Title is required' }, 400);

  let platform = existing.platform;
  let videoId = existing.video_id;
  if (body.videoUrl !== undefined) {
    const parsed = parseVideoUrl(String(body.videoUrl ?? ''));
    if (!parsed) return c.json({ error: 'Enter a valid YouTube or Instagram URL' }, 400);
    platform = parsed.platform;
    videoId = parsed.videoId;
  }

  let publishedAt = existing.published_at;
  if (body.published !== undefined) {
    publishedAt = toBool(body.published)
      ? (publishedAt || new Date().toISOString().slice(0, 19).replace('T', ' '))
      : null;
  }

  await c.env.DB.prepare(`
    UPDATE videos SET title = ?, platform = ?, video_id = ?, sort_order = ?, published_at = ?,
      updated_at = datetime('now') WHERE id = ?
  `).bind(
    title,
    platform,
    videoId,
    body.sortOrder !== undefined ? toInt(body.sortOrder, 0) : existing.sort_order || 0,
    publishedAt,
    existing.id
  ).run();
  return c.json({ ok: true });
});

adminRoutes.delete('/videos/:documentId', async (c) => {
  const documentId = c.req.param('documentId');
  const existing: any = await c.env.DB.prepare(
    'SELECT id FROM videos WHERE document_id = ?'
  ).bind(documentId).first();
  if (!existing) return c.json({ error: 'Video not found' }, 404);
  await c.env.DB.prepare('DELETE FROM videos WHERE id = ?').bind(existing.id).run();
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Users / Inventory / Orders / Activity (admin dashboard)
// ---------------------------------------------------------------------------

const ALLOWED_ROLES = ['customer', 'pending_staff', 'staff', 'admin', 'blocked'];

function adminPublicUser(u: any) {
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

async function adminAudit(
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
    // ignore audit failures
  }
}

adminRoutes.get('/users', async (c) => {
  const rows = await c.env.DB.prepare('SELECT * FROM users ORDER BY created_at DESC LIMIT 500').all();
  return c.json({
    users: (rows.results || []).map((u: any) => ({
      ...adminPublicUser(u),
      blocked: Boolean(u.blocked),
      createdAt: u.created_at,
    })),
  });
});

adminRoutes.post('/users/:id/role', async (c: AuthContext) => {
  const actor = c.get('user');
  const userId = parseInt(c.req.param('id') || '', 10);
  const body = await c.req.json().catch(() => ({}));
  const appRole = body?.appRole;
  if (!ALLOWED_ROLES.includes(appRole)) return c.json({ error: 'Invalid role' }, 400);

  const user: any = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
  if (!user) return c.json({ error: 'User not found' }, 404);

  await c.env.DB.prepare(
    `UPDATE users SET app_role = ?, blocked = ?, updated_at = datetime('now') WHERE id = ?`
  ).bind(appRole, appRole === 'blocked' ? 1 : 0, userId).run();

  await adminAudit(c.env.DB, {
    actorId: actor.id,
    action: 'user.set_role',
    targetType: 'user',
    targetId: String(userId),
    meta: { appRole, email: user.email },
  });

  const updated: any = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
  return c.json({ user: { ...adminPublicUser(updated), blocked: Boolean(updated.blocked) } });
});

adminRoutes.get('/inventory', async (c) => {
  const categories = await c.env.DB.prepare(
    'SELECT * FROM categories WHERE published_at IS NOT NULL ORDER BY title ASC'
  ).all();

  const result = [];
  for (const cat of (categories.results || []) as any[]) {
    const products = await c.env.DB.prepare(`
      SELECT * FROM products WHERE category_id = ? AND published_at IS NOT NULL
    `).bind(cat.id).all();

    let totalStock = 0;
    let totalReserved = 0;
    const productRows = [];
    for (const p of (products.results || []) as any[]) {
      const variants = await c.env.DB.prepare(
        'SELECT * FROM variants WHERE product_id = ? ORDER BY id'
      ).bind(p.id).all();

      let pStock = 0;
      let pReserved = 0;
      const variantRows = [];
      for (const v of (variants.results || []) as any[]) {
        const stock = v.stock ?? 0;
        const reserved = v.reserved ?? 0;
        pStock += stock;
        pReserved += reserved;
        variantRows.push({
          documentId: v.document_id,
          color: v.color,
          size: v.size,
          sku: v.sku ?? null,
          stock,
          reserved,
          available: Math.max(0, stock - reserved),
        });
      }
      totalStock += pStock;
      totalReserved += pReserved;
      productRows.push({
        documentId: p.document_id,
        title: p.title,
        stock: pStock,
        reserved: pReserved,
        available: Math.max(0, pStock - pReserved),
        variants: variantRows,
      });
    }
    productRows.sort((a, b) => String(a.title).localeCompare(String(b.title)));

    result.push({
      documentId: cat.document_id,
      title: cat.title,
      productCount: productRows.length,
      totalStock,
      totalReserved,
      available: Math.max(0, totalStock - totalReserved),
      products: productRows,
    });
  }
  result.sort((a, b) => String(a.title).localeCompare(String(b.title)));
  return c.json({ categories: result });
});

adminRoutes.get('/orders', async (c) => {
  const rows = await c.env.DB.prepare(`
    SELECT o.*, u.full_name AS customer_name, u.email AS customer_email, u.picture AS customer_picture
    FROM orders o LEFT JOIN users u ON o.customer_id = u.id
    ORDER BY o.requested_at DESC LIMIT 200
  `).all();

  const orders = [];
  for (const o of (rows.results || []) as any[]) {
    const items = await c.env.DB.prepare(
      'SELECT title, color, size, quantity FROM order_items WHERE order_id = ? ORDER BY id'
    ).bind(o.id).all();
    orders.push({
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
      items: (items.results || []).map((it: any) => ({
        title: it.title,
        color: it.color,
        size: it.size,
        quantity: it.quantity,
      })),
    });
  }
  return c.json({ orders });
});

adminRoutes.get('/logs', async (c) => {
  const rows = await c.env.DB.prepare(`
    SELECT a.*, u.full_name AS actor_name, u.email AS actor_email
    FROM audit_logs a LEFT JOIN users u ON a.actor_id = u.id
    ORDER BY a.at DESC, a.id DESC LIMIT 300
  `).all();

  const logs = (rows.results || []).map((l: any) => {
    let meta: any = null;
    if (l.meta) {
      try {
        meta = JSON.parse(l.meta);
      } catch {
        meta = l.meta;
      }
    }
    return {
      id: l.id,
      action: l.action,
      targetType: l.target_type ?? null,
      targetId: l.target_id ?? null,
      meta,
      at: l.at,
      actor: l.actor_id
        ? { id: l.actor_id, fullName: l.actor_name ?? null, email: l.actor_email ?? null }
        : null,
    };
  });
  return c.json({ logs });
});
