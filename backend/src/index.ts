import type { Core } from '@strapi/strapi';
import { expireStaleReservations } from './utils/portal';

/**
 * Actions the admin panel needs to read and select existing media from the
 * Media Library when creating / editing content entries.
 */
const UPLOAD_ACTIONS = [
  { action: 'plugin::upload.read', subject: 'plugin::upload.file' },
  { action: 'plugin::upload.assets.create', subject: 'plugin::upload.file' },
  { action: 'plugin::upload.assets.update', subject: 'plugin::upload.file' },
  { action: 'plugin::upload.assets.download', subject: 'plugin::upload.file' },
  { action: 'plugin::upload.assets.copy-link', subject: 'plugin::upload.file' },
  { action: 'plugin::upload.configure-view', subject: 'plugin::upload.file' },
];

async function ensureUploadPermissions(strapi: Core.Strapi) {
  const roles = await strapi.service('admin::role').find();
  const rolesList = Array.isArray(roles) ? roles : roles.results ?? [];
  for (const role of rolesList) {
    const existing = await strapi.service('admin::permission').findMany({
      where: {
        role: role.id,
        action: { $in: UPLOAD_ACTIONS.map((a) => a.action) },
      },
    });
    const existingActions = new Set(existing.map((p: any) => p.action));
    const missing = UPLOAD_ACTIONS.filter((a) => !existingActions.has(a.action));
    if (missing.length) {
      await strapi.service('admin::permission').createMany({
        data: missing.map((a) => ({ ...a, role: role.id })),
      });
    }
  }
}

/**
 * Custom portal routes (auth / catalog / staff / manage) are gated by the
 * `authenticated` users-permissions role; the real role checks (customer /
 * staff / admin) happen inside the controllers. Grant the route scopes to the
 * authenticated role so any logged-in user can reach them.
 */
const PORTAL_ROUTE_GROUPS: Array<[string, string, string[]]> = [
  ['auth', 'auth', ['me', 'updateProfile']],
  [
    'catalog',
    'catalog',
    ['home', 'products', 'category', 'unlockCode', 'unlockScan', 'getCart', 'addToCart', 'updateCart', 'removeCart', 'request', 'myOrders'],
  ],
  [
    'staff',
    'staff',
    ['customers', 'categoryCode', 'unlock', 'masterPass', 'releaseMasterPass', 'orders', 'approveOrder', 'updateOrderStatus', 'checkout', 'logs'],
  ],
  ['manage', 'manage', ['users', 'setRole', 'inventory', 'orders', 'clearSession', 'logs']],
];

async function ensurePortalPermissions(strapi: Core.Strapi) {
  const role = await strapi.db.query('plugin::users-permissions.role').findOne({ where: { type: 'authenticated' } });
  if (!role) return;
  const actions = PORTAL_ROUTE_GROUPS.flatMap(([api, controller, methods]) =>
    methods.map((method) => `api::${api}.${controller}.${method}`),
  );
  const existing = await strapi.db
    .query('plugin::users-permissions.permission')
    .findMany({ where: { role: role.id, action: { $in: actions } } });
  const have = new Set(existing.map((p: any) => p.action));
  for (const action of actions.filter((a) => !have.has(a))) {
    await strapi.db.query('plugin::users-permissions.permission').create({ data: { action, role: role.id } });
  }
}

/**
 * The homepage shows featured products before sign-in, so the public role needs
 * the catalogue read route (everything stays locked — no stock/variants — until
 * the user authenticates and unlocks).
 */
const PUBLIC_ROUTE_ACTIONS = ['api::catalog.catalog.products'];

async function ensurePublicPermissions(strapi: Core.Strapi) {
  const role = await strapi.db.query('plugin::users-permissions.role').findOne({ where: { type: 'public' } });
  if (!role) return;
  const existing = await strapi.db
    .query('plugin::users-permissions.permission')
    .findMany({ where: { role: role.id, action: { $in: PUBLIC_ROUTE_ACTIONS } } });
  const have = new Set(existing.map((p: any) => p.action));
  for (const action of PUBLIC_ROUTE_ACTIONS.filter((a) => !have.has(a))) {
    await strapi.db.query('plugin::users-permissions.permission').create({ data: { action, role: role.id } });
  }
}

/**
 * The public Content API role can't read variants, so the retailer catalogue is
 * served through the authenticated /catalog endpoints. To make the variant flow
 * testable out of the box, give every published product without variants a small
 * grid of sample colour/size buckets with stock. Idempotent: only runs when a
 * product has no variants yet.
 */
const SAMPLE_VARIANTS: Array<{ color: string; size: string; stock: number }> = [
  { color: 'Blue', size: '26', stock: 8 },
  { color: 'Blue', size: '28', stock: 5 },
  { color: 'Red', size: '26', stock: 3 },
  { color: 'Red', size: '28', stock: 6 },
  { color: 'White', size: '26', stock: 4 },
];

async function ensureSampleVariants(strapi: Core.Strapi) {
  const products = await strapi.db.query('api::product.product').findMany({
    where: { publishedAt: { $notNull: true } },
    populate: { variants: true },
  });
  let created = 0;
  for (const product of products) {
    if ((product.variants ?? []).length > 0) continue;
    for (const v of SAMPLE_VARIANTS) {
      await strapi.db.query('api::variant.variant').create({
        data: {
          product: product.id,
          color: v.color,
          size: v.size,
          stock: v.stock,
          reserved: 0,
          sku: `${product.documentId}-${v.color}-${v.size}`.toUpperCase(),
        },
      });
      created += 1;
    }
  }
  if (created) strapi.log.info(`[catalog] seeded ${created} sample variant(s) across products`);
}

export default {
  register(/* { strapi }: { strapi: Core.Strapi } */) {},
  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    await ensureUploadPermissions(strapi);
    await ensurePortalPermissions(strapi);
    await ensurePublicPermissions(strapi);
    await ensureSampleVariants(strapi);

    strapi.cron.add({
      'expire-reservations': {
        task: async () => {
          const released = await expireStaleReservations(strapi);
          if (released) strapi.log.info(`[catalog] released ${released} expired reservation(s)`);
        },
        options: { rule: '* * * * *' },
      },
    });
  },
};
