#!/usr/bin/env python3
"""Migrate Domex Kids data from Neon (Strapi PostgreSQL) to Cloudflare D1.

Exports source tables with psql, generates escaped SQLite/D1 INSERT statements
(resolving relations by document_id / email), and applies them with wrangler.
"""
import csv
import io
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

PROJECT_ID = os.environ.get("NEON_PROJECT_ID", "cold-star-61324755")
BRANCH = os.environ.get("NEON_BRANCH", "production")
DB_NAME = os.environ.get("D1_DATABASE", "domex-kids-db")
HERE = Path(__file__).resolve().parent


def run(cmd, **kw):
    return subprocess.run(cmd, check=True, capture_output=True, text=True, **kw)


def neon_connection_string():
    env = os.environ.get("NEON_CONNECTION_STRING")
    if env:
        return env.strip()
    return run([
        "neonctl", "connection-string",
        "--project-id", PROJECT_ID, "--branch", BRANCH,
    ]).stdout.strip()


def query_csv(conn, sql):
    p = subprocess.run(
        ["psql", conn, "-v", "ON_ERROR_STOP=1", "-c",
         f"COPY ({sql}) TO STDOUT WITH CSV HEADER"],
        check=True, capture_output=True, text=True,
    )
    return list(csv.DictReader(io.StringIO(p.stdout)))


def lit(v):
    if v is None or v == "":
        return "NULL"
    return "'" + str(v).replace("'", "''") + "'"


def num(v, kind=int):
    if v is None or v == "":
        return "NULL"
    if kind is int:
        return str(int(round(float(v))))
    return str(float(v))


def boolean(v):
    return "1" if v == "t" else "0"


def subquery(table, col, val):
    return f"(SELECT id FROM {table} WHERE {col} = {lit(val)})"


# ---- Neon source queries -------------------------------------------------
# Strapi stores draft + published rows sharing one document_id; published
# collections are deduped to the published row (draftAndPublish types only).

Q_USERS = """
SELECT document_id, email, username, full_name, phone, picture,
       COALESCE(provider, 'google') AS provider,
       COALESCE(app_role, 'customer') AS app_role,
       blocked, confirmed, created_at, updated_at
FROM up_users
ORDER BY id
"""

Q_CATEGORIES = """
SELECT DISTINCT ON (c.document_id)
  c.document_id, c.title, c.description,
  (SELECT f.url FROM files_related_mph frm JOIN files f ON f.id = frm.file_id
   WHERE frm.related_id = c.id AND frm.related_type = 'api::category.category'
   ORDER BY frm."order" LIMIT 1) AS image_url,
  c.show_on_homepage, c.published_at, c.created_at, c.updated_at
FROM categories c
WHERE c.published_at IS NOT NULL
ORDER BY c.document_id, c.published_at DESC
"""

Q_PRODUCTS = """
SELECT DISTINCT ON (p.document_id)
  p.document_id, p.title, p.tagline, p.sub_text, p.description, p.price,
  p.show_on_homepage,
  (SELECT c.document_id
   FROM products_category_lnk pcl JOIN categories c ON c.id = pcl.category_id
   WHERE pcl.product_id = p.id LIMIT 1) AS cat_doc_id,
  p.published_at, p.created_at, p.updated_at
FROM products p
WHERE p.published_at IS NOT NULL
ORDER BY p.document_id, p.published_at DESC
"""

Q_PRODUCT_PHOTOS = """
SELECT DISTINCT ON (p.document_id, f.url)
  p.document_id AS product_doc_id, f.url,
  COALESCE(frm."order", 0) AS sort_order
FROM products p
JOIN files_related_mph frm
  ON frm.related_id = p.id AND frm.related_type = 'api::product.product'
JOIN files f ON f.id = frm.file_id
WHERE p.published_at IS NOT NULL
ORDER BY p.document_id, f.url, frm."order"
"""

Q_VARIANTS = """
SELECT DISTINCT ON (v.document_id)
  v.document_id, p.document_id AS product_doc_id, v.color, v.size, v.sku,
  (SELECT f.url FROM files_related_mph frm JOIN files f ON f.id = frm.file_id
   WHERE frm.related_id = v.id AND frm.related_type = 'api::variant.variant'
   ORDER BY frm."order" LIMIT 1) AS photo_url,
  COALESCE(v.stock, 0) AS stock, COALESCE(v.reserved, 0) AS reserved,
  v.created_at, v.updated_at
FROM variants v
JOIN variants_product_lnk vpl ON vpl.variant_id = v.id
JOIN products p ON p.id = vpl.product_id AND p.published_at IS NOT NULL
ORDER BY v.document_id
"""

Q_SESSIONS = """
SELECT DISTINCT ON (s.document_id)
  s.document_id,
  (SELECT u.email FROM store_sessions_customer_lnk l
   JOIN up_users u ON u.id = l.user_id
   WHERE l.store_session_id = s.id LIMIT 1) AS customer_email,
  s.status, s.check_in_at, s.check_out_at, s.master_pass_expires_at,
  s.created_at, s.updated_at
FROM store_sessions s
ORDER BY s.document_id
"""

Q_CATEGORY_CODES = """
SELECT DISTINCT ON (cc.document_id)
  c.document_id AS category_doc_id, cc.code, cc.qr_token, cc.version,
  cc.generated_at, cc.created_at, cc.updated_at
FROM category_codes cc
JOIN category_codes_category_lnk cl ON cl.category_code_id = cc.id
JOIN categories c ON c.id = cl.category_id
ORDER BY cc.document_id
"""

Q_CATEGORY_ACCESS = """
SELECT ca.id AS neon_id,
  (SELECT s.document_id FROM category_accesses_session_lnk l
   JOIN store_sessions s ON s.id = l.store_session_id
   WHERE l.category_access_id = ca.id LIMIT 1) AS session_doc_id,
  (SELECT c.document_id FROM category_accesses_category_lnk l
   JOIN categories c ON c.id = l.category_id
   WHERE l.category_access_id = ca.id LIMIT 1) AS category_doc_id,
  ca.method,
  (SELECT u.email FROM category_accesses_granted_by_lnk l
   JOIN up_users u ON u.id = l.user_id
   WHERE l.category_access_id = ca.id LIMIT 1) AS granted_by_email,
  ca.granted_at, ca.expires_at, ca.active, ca.created_at
FROM category_accesses ca
ORDER BY ca.id
"""

Q_RESERVATIONS = """
SELECT r.id AS neon_id, r.document_id,
  (SELECT s.document_id FROM reservations_session_lnk l
   JOIN store_sessions s ON s.id = l.store_session_id
   WHERE l.reservation_id = r.id LIMIT 1) AS session_doc_id,
  (SELECT v.document_id FROM reservations_variant_lnk l
   JOIN variants v ON v.id = l.variant_id
   WHERE l.reservation_id = r.id LIMIT 1) AS variant_doc_id,
  r.color, r.size, r.sku, r.quantity, r.status,
  r.reserved_at, r.expires_at, r.created_at, r.updated_at
FROM reservations r
ORDER BY r.id
"""

Q_ORDERS = """
SELECT o.id AS neon_id, o.document_id, o.status, o.total_items,
  o.requested_at, o.completed_at, o.created_at, o.updated_at,
  (SELECT u.email FROM orders_customer_lnk l
   JOIN up_users u ON u.id = l.user_id
   WHERE l.order_id = o.id LIMIT 1) AS customer_email,
  (SELECT s.document_id FROM orders_session_lnk l
   JOIN store_sessions s ON s.id = l.store_session_id
   WHERE l.order_id = o.id LIMIT 1) AS session_doc_id,
  (SELECT u.email FROM orders_handled_by_lnk l
   JOIN up_users u ON u.id = l.user_id
   WHERE l.order_id = o.id LIMIT 1) AS handled_by_email
FROM orders o
ORDER BY o.id
"""

Q_ORDER_ITEMS = """
SELECT o.document_id AS order_doc_id, ci.title, ci.product_document_id,
  ci.variant_document_id, ci.color, ci.size, ci.sku, ci.quantity,
  oc."order" AS sort_order
FROM orders_cmps oc
JOIN orders o ON o.id = oc.entity_id
JOIN components_shared_order_items ci ON ci.id = oc.cmp_id
WHERE oc.field = 'items'
ORDER BY o.id, oc."order"
"""

Q_VIDEOS = """
SELECT DISTINCT ON (v.document_id)
  v.document_id, v.title, v.video_url, v.published_at, v.created_at, v.updated_at
FROM videos v
WHERE v.published_at IS NOT NULL
ORDER BY v.document_id, v.published_at DESC
"""

Q_AUDIT_LOGS = """
SELECT ca.action, ca.target_type, ca.target_id, ca.meta::text AS meta,
  ca.at, ca.created_at
FROM audit_logs ca
ORDER BY ca.id
"""

YT_RE = re.compile(
    r"(?:youtube\.com/watch\?v=|youtu\.be/|youtube\.com/embed/|youtube\.com/shorts/)"
    r"([A-Za-z0-9_-]{11})"
)
IG_RE = re.compile(r"instagram\.com/(?:reel|reels|p)/([A-Za-z0-9_-]+)")


def parse_video(url):
    if "youtube" in url or "youtu.be" in url:
        m = YT_RE.search(url)
        return "youtube", (m.group(1) if m else url)
    if "instagram" in url:
        m = IG_RE.search(url)
        return "instagram", (m.group(1) if m else url)
    return "youtube", url


def build_sql(conn):
    out = []
    skipped = {}

    def skip(reason, n=1):
        skipped[reason] = skipped.get(reason, 0) + n

    # Clear demo/placeholder catalog rows from D1 (keeps users + sessions)
    out.append("-- Clear placeholder catalog data")
    for t in ("product_photos", "variants", "products", "categories", "videos"):
        out.append(f"DELETE FROM {t};")

    # Users (never delete existing D1 users; ignore duplicates by email/username)
    out.append("\n-- Users")
    users = query_csv(conn, Q_USERS)
    for u in users:
        out.append(
            "INSERT OR IGNORE INTO users (document_id, email, username, full_name, phone, "
            "picture, provider, app_role, blocked, confirmed, created_at, updated_at) VALUES ("
            f"{lit(u['document_id'])}, {lit(u['email'])}, {lit(u['username'])}, "
            f"{lit(u['full_name'])}, {lit(u['phone'])}, {lit(u['picture'])}, "
            f"{lit(u['provider'])}, {lit(u['app_role'])}, {boolean(u['blocked'])}, "
            f"{boolean(u['confirmed'])}, {lit(u['created_at'])}, {lit(u['updated_at'])});"
        )

    # Categories (published only)
    out.append("\n-- Categories")
    cats = query_csv(conn, Q_CATEGORIES)
    cat_docs = {c["document_id"] for c in cats}
    for c in cats:
        out.append(
            "INSERT OR IGNORE INTO categories (document_id, title, description, image_url, "
            "show_on_homepage, published_at, created_at, updated_at) VALUES ("
            f"{lit(c['document_id'])}, {lit(c['title'])}, {lit(c['description'])}, "
            f"{lit(c['image_url'])}, {boolean(c['show_on_homepage'])}, "
            f"{lit(c['published_at'])}, {lit(c['created_at'])}, {lit(c['updated_at'])});"
        )

    # Products (published only)
    out.append("\n-- Products")
    products = query_csv(conn, Q_PRODUCTS)
    prod_docs = {p["document_id"] for p in products}
    for p in products:
        cat_doc = p["cat_doc_id"] if p["cat_doc_id"] in cat_docs else None
        cat_sql = subquery("categories", "document_id", cat_doc) if cat_doc else "NULL"
        out.append(
            "INSERT OR IGNORE INTO products (document_id, title, tagline, sub_text, description, "
            "price, show_on_homepage, category_id, published_at, created_at, updated_at) VALUES ("
            f"{lit(p['document_id'])}, {lit(p['title'])}, {lit(p['tagline'])}, "
            f"{lit(p['sub_text'])}, {lit(p['description'])}, {num(p['price'], float)}, "
            f"{boolean(p['show_on_homepage'])}, {cat_sql}, {lit(p['published_at'])}, "
            f"{lit(p['created_at'])}, {lit(p['updated_at'])});"
        )

    # Product photos
    out.append("\n-- Product photos")
    photos = query_csv(conn, Q_PRODUCT_PHOTOS)
    for ph in photos:
        if ph["product_doc_id"] not in prod_docs:
            continue
        out.append(
            "INSERT INTO product_photos (product_id, url, sort_order) VALUES ("
            f"{subquery('products', 'document_id', ph['product_doc_id'])}, "
            f"{lit(ph['url'])}, {num(ph['sort_order'], int)});"
        )

    # Variants (only those linked to published products)
    out.append("\n-- Variants")
    variants = query_csv(conn, Q_VARIANTS)
    variant_docs = set()
    for v in variants:
        if v["product_doc_id"] not in prod_docs:
            skip("variant with missing/unpublished product")
            continue
        variant_docs.add(v["document_id"])
        out.append(
            "INSERT OR IGNORE INTO variants (document_id, product_id, color, size, sku, "
            "photo_url, stock, reserved, created_at, updated_at) VALUES ("
            f"{lit(v['document_id'])}, {subquery('products', 'document_id', v['product_doc_id'])}, "
            f"{lit(v['color'])}, {lit(v['size'])}, {lit(v['sku'])}, {lit(v['photo_url'])}, "
            f"{num(v['stock'], int)}, {num(v['reserved'], int)}, "
            f"{lit(v['created_at'])}, {lit(v['updated_at'])});"
        )

    # Store sessions
    out.append("\n-- Store sessions")
    sessions = query_csv(conn, Q_SESSIONS)
    session_docs = set()
    for s in sessions:
        if not s["customer_email"]:
            skip("session with missing customer")
            continue
        session_docs.add(s["document_id"])
        out.append(
            "INSERT OR IGNORE INTO store_sessions (document_id, customer_id, status, check_in_at, "
            "check_out_at, master_pass_expires_at, created_at, updated_at) VALUES ("
            f"{lit(s['document_id'])}, {subquery('users', 'email', s['customer_email'])}, "
            f"{lit(s['status'])}, {lit(s['check_in_at'])}, {lit(s['check_out_at'])}, "
            f"{lit(s['master_pass_expires_at'])}, {lit(s['created_at'])}, {lit(s['updated_at'])});"
        )

    # Category codes
    out.append("\n-- Category codes")
    for cc in query_csv(conn, Q_CATEGORY_CODES):
        if cc["category_doc_id"] not in cat_docs:
            skip("category code for unpublished category")
            continue
        out.append(
            "INSERT OR IGNORE INTO category_codes (category_id, code, qr_token, version, "
            "generated_at, created_at, updated_at) VALUES ("
            f"{subquery('categories', 'document_id', cc['category_doc_id'])}, "
            f"{lit(cc['code'])}, {lit(cc['qr_token'])}, {num(cc['version'], int)}, "
            f"{lit(cc['generated_at'])}, {lit(cc['created_at'])}, {lit(cc['updated_at'])});"
        )

    # Category access
    out.append("\n-- Category access")
    for ca in query_csv(conn, Q_CATEGORY_ACCESS):
        if ca["session_doc_id"] not in session_docs:
            skip("category access with missing session")
            continue
        if ca["category_doc_id"] not in cat_docs:
            skip("category access for unpublished category")
            continue
        granted = (
            subquery("users", "email", ca["granted_by_email"])
            if ca["granted_by_email"] else "NULL"
        )
        out.append(
            "INSERT INTO category_access (session_id, category_id, method, granted_by_id, "
            "granted_at, expires_at, active, created_at) VALUES ("
            f"{subquery('store_sessions', 'document_id', ca['session_doc_id'])}, "
            f"{subquery('categories', 'document_id', ca['category_doc_id'])}, "
            f"{lit(ca['method'])}, {granted}, {lit(ca['granted_at'])}, "
            f"{lit(ca['expires_at'])}, {boolean(ca['active'])}, {lit(ca['created_at'])});"
        )

    # Reservations (need an imported variant; historical released carts skipped)
    out.append("\n-- Reservations")
    for r in query_csv(conn, Q_RESERVATIONS):
        if r["variant_doc_id"] not in variant_docs:
            skip("reservation referencing unlinked/orphan variant")
            continue
        if r["session_doc_id"] not in session_docs:
            skip("reservation with missing session")
            continue
        out.append(
            "INSERT INTO reservations (session_id, product_id, variant_id, color, size, sku, "
            "quantity, status, reserved_at, expires_at, created_at, updated_at) VALUES ("
            f"{subquery('store_sessions', 'document_id', r['session_doc_id'])}, NULL, "
            f"{subquery('variants', 'document_id', r['variant_doc_id'])}, "
            f"{lit(r['color'])}, {lit(r['size'])}, {lit(r['sku'])}, "
            f"{num(r['quantity'], int)}, {lit(r['status'])}, {lit(r['reserved_at'])}, "
            f"{lit(r['expires_at'])}, {lit(r['created_at'])}, {lit(r['updated_at'])});"
        )

    # Orders + items
    out.append("\n-- Orders")
    order_docs = set()
    for o in query_csv(conn, Q_ORDERS):
        if not o["customer_email"] or o["session_doc_id"] not in session_docs:
            skip("order with missing customer or session")
            continue
        order_docs.add(o["document_id"])
        handled = (
            subquery("users", "email", o["handled_by_email"])
            if o["handled_by_email"] else "NULL"
        )
        out.append(
            "INSERT OR IGNORE INTO orders (document_id, session_id, customer_id, handled_by_id, "
            "status, total_items, requested_at, completed_at, created_at, updated_at) VALUES ("
            f"{lit(o['document_id'])}, {subquery('store_sessions', 'document_id', o['session_doc_id'])}, "
            f"{subquery('users', 'email', o['customer_email'])}, {handled}, "
            f"{lit(o['status'])}, {num(o['total_items'], int)}, {lit(o['requested_at'])}, "
            f"{lit(o['completed_at'])}, {lit(o['created_at'])}, {lit(o['updated_at'])});"
        )

    out.append("\n-- Order items")
    for it in query_csv(conn, Q_ORDER_ITEMS):
        if it["order_doc_id"] not in order_docs:
            skip("order item for missing order")
            continue
        out.append(
            "INSERT INTO order_items (order_id, title, product_document_id, variant_document_id, "
            "color, size, sku, quantity, created_at) VALUES ("
            f"{subquery('orders', 'document_id', it['order_doc_id'])}, {lit(it['title'])}, "
            f"{lit(it['product_document_id'])}, {lit(it['variant_document_id'])}, "
            f"{lit(it['color'])}, {lit(it['size'])}, {lit(it['sku'])}, "
            f"{num(it['quantity'], int)}, "
            f"(SELECT created_at FROM orders WHERE document_id = {lit(it['order_doc_id'])}));"
        )

    # Videos
    out.append("\n-- Videos")
    for v in query_csv(conn, Q_VIDEOS):
        platform, video_id = parse_video(v["video_url"])
        out.append(
            "INSERT OR IGNORE INTO videos (document_id, title, platform, video_id, thumbnail, "
            "sort_order, published_at, created_at, updated_at) VALUES ("
            f"{lit(v['document_id'])}, {lit(v['title'])}, {lit(platform)}, "
            f"{lit(video_id)}, NULL, 0, {lit(v['published_at'])}, "
            f"{lit(v['created_at'])}, {lit(v['updated_at'])});"
        )

    # Audit logs
    out.append("\n-- Audit logs")
    for a in query_csv(conn, Q_AUDIT_LOGS):
        out.append(
            "INSERT INTO audit_logs (actor_id, action, target_type, target_id, meta, at, "
            "created_at) VALUES (NULL, "
            f"{lit(a['action'])}, {lit(a['target_type'])}, {lit(a['target_id'])}, "
            f"{lit(a['meta'])}, {lit(a['at'])}, {lit(a['created_at'])});"
        )

    return "\n".join(out) + "\n", skipped


def main():
    generate_only = "--generate-only" in sys.argv
    print("Getting Neon connection string...")
    conn = neon_connection_string()
    print("Exporting from Neon...")
    sql, skipped = build_sql(conn)

    sql_path = Path(tempfile.mkdtemp(prefix="domex-migration-")) / "neon-to-d1.sql"
    sql_path.write_text(sql, encoding="utf-8")
    print(f"Generated {len(sql.splitlines())} SQL lines: {sql_path}")
    for reason, count in sorted(skipped.items()):
        print(f"  skipped {count}: {reason}")

    if generate_only:
        return

    print("Importing into remote D1 via wrangler...")
    subprocess.run(
        ["npx", "wrangler", "d1", "execute", DB_NAME, "--remote",
         f"--file={sql_path}"],
        cwd=str(HERE), check=True,
    )
    print("Migration complete!")


if __name__ == "__main__":
    main()
