-- Domex Kids D1 Database Schema
-- Migrated from Strapi PostgreSQL

-- Users table (replaces Strapi users-permissions)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  username TEXT UNIQUE NOT NULL,
  full_name TEXT,
  phone TEXT,
  picture TEXT,
  provider TEXT DEFAULT 'google',
  app_role TEXT DEFAULT 'customer' CHECK(app_role IN ('customer', 'pending_staff', 'staff', 'admin', 'blocked')),
  blocked INTEGER DEFAULT 0,
  confirmed INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Categories
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  show_on_homepage INTEGER DEFAULT 1,
  published_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Subcategories
CREATE TABLE IF NOT EXISTS subcategories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  category_id INTEGER REFERENCES categories(id),
  published_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Products
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  tagline TEXT,
  sub_text TEXT,
  description TEXT,
  price REAL,
  show_on_homepage INTEGER DEFAULT 0,
  category_id INTEGER REFERENCES categories(id),
  subcategory_id INTEGER REFERENCES subcategories(id),
  published_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Product Photos (multiple per product)
CREATE TABLE IF NOT EXISTS product_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  sort_order INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Variants (color/size combinations)
CREATE TABLE IF NOT EXISTS variants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id TEXT UNIQUE NOT NULL,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  color TEXT NOT NULL,
  size TEXT NOT NULL,
  sku TEXT,
  photo_url TEXT,
  stock INTEGER DEFAULT 0,
  reserved INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Store Sessions (customer shopping sessions)
CREATE TABLE IF NOT EXISTS store_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id TEXT UNIQUE NOT NULL,
  customer_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT DEFAULT 'checked_in' CHECK(status IN ('checked_in', 'checked_out')),
  check_in_at TEXT DEFAULT (datetime('now')),
  check_out_at TEXT,
  master_pass_expires_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Category Access (unlocked categories per session)
CREATE TABLE IF NOT EXISTS category_access (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES store_sessions(id),
  category_id INTEGER NOT NULL REFERENCES categories(id),
  method TEXT DEFAULT 'remote' CHECK(method IN ('remote', 'qr', 'code', 'master_pass')),
  granted_by_id INTEGER REFERENCES users(id),
  granted_at TEXT DEFAULT (datetime('now')),
  expires_at TEXT,
  active INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Category Codes (unlock codes per category)
CREATE TABLE IF NOT EXISTS category_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER UNIQUE NOT NULL REFERENCES categories(id),
  code TEXT NOT NULL,
  qr_token TEXT UNIQUE NOT NULL,
  version INTEGER DEFAULT 1,
  generated_at TEXT DEFAULT (datetime('now')),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Reservations (cart items)
CREATE TABLE IF NOT EXISTS reservations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES store_sessions(id),
  product_id INTEGER REFERENCES products(id),
  variant_id INTEGER NOT NULL REFERENCES variants(id),
  color TEXT NOT NULL,
  size TEXT NOT NULL,
  sku TEXT,
  quantity INTEGER DEFAULT 1,
  status TEXT DEFAULT 'active' CHECK(status IN ('active', 'converted', 'expired', 'released')),
  reserved_at TEXT DEFAULT (datetime('now')),
  expires_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Orders
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id TEXT UNIQUE NOT NULL,
  session_id INTEGER REFERENCES store_sessions(id),
  customer_id INTEGER NOT NULL REFERENCES users(id),
  handled_by_id INTEGER REFERENCES users(id),
  status TEXT DEFAULT 'requested' CHECK(status IN ('requested', 'approved', 'picking', 'ready', 'completed', 'cancelled')),
  total_items INTEGER DEFAULT 0,
  requested_at TEXT DEFAULT (datetime('now')),
  completed_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Order Items (line items in an order)
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  product_document_id TEXT,
  variant_document_id TEXT,
  color TEXT,
  size TEXT,
  sku TEXT,
  quantity INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Videos
CREATE TABLE IF NOT EXISTS videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  platform TEXT DEFAULT 'youtube' CHECK(platform IN ('youtube', 'instagram')),
  video_id TEXT NOT NULL,
  thumbnail TEXT,
  sort_order INTEGER DEFAULT 0,
  published_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  meta TEXT, -- JSON string
  at TEXT DEFAULT (datetime('now')),
  created_at TEXT DEFAULT (datetime('now'))
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_app_role ON users(app_role);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_published ON products(published_at);
CREATE INDEX IF NOT EXISTS idx_variants_product ON variants(product_id);
CREATE INDEX IF NOT EXISTS idx_reservations_session ON reservations(session_id);
CREATE INDEX IF NOT EXISTS idx_reservations_status ON reservations(status);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_store_sessions_customer ON store_sessions(customer_id);
CREATE INDEX IF NOT EXISTS idx_category_access_session ON category_access(session_id);
