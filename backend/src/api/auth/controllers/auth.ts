import { issueToken, publicUser, ROLE, upsertGoogleUser, verifyGoogleIdToken } from '../../../utils/portal';

export default ({ strapi }: { strapi: any }) => ({
  async google(ctx: any) {
    const { idToken, mode } = ctx.request.body ?? {};
    if (!idToken) return ctx.badRequest('idToken is required');

    let payload: any;
    try {
      payload = await verifyGoogleIdToken(idToken);
    } catch (err: any) {
      return ctx.unauthorized(err?.message || 'Invalid Google token');
    }

    const user = await upsertGoogleUser(strapi, payload, mode === 'staff' ? 'staff' : 'customer');
    if (user.blocked || user.appRole === ROLE.BLOCKED) {
      return ctx.forbidden('Your account has been blocked. Please contact the store.');
    }

    const jwt = issueToken(strapi, user.id);
    return { jwt, user: publicUser(user) };
  },

  async me(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('Not authenticated');
    if (user.blocked || user.appRole === ROLE.BLOCKED) return ctx.forbidden('Account blocked');
    return { user: publicUser(user) };
  },

  async updateProfile(ctx: any) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('Not authenticated');
    if (user.blocked || user.appRole === ROLE.BLOCKED) return ctx.forbidden('Account blocked');

    const { fullName, phone } = ctx.request.body ?? {};
    const patch: any = {};
    if (fullName !== undefined) {
      const name = String(fullName).trim();
      if (name.length < 1 || name.length > 80) return ctx.badRequest('Please enter a valid name');
      patch.fullName = name;
    }
    if (phone !== undefined) {
      const digits = String(phone).replace(/[^\d+]/g, '');
      if (digits.length > 0 && (digits.replace(/\D/g, '').length < 7 || digits.replace(/\D/g, '').length > 15)) {
        return ctx.badRequest('Please enter a valid phone number');
      }
      patch.phone = digits || null;
    }
    if (Object.keys(patch).length === 0) return ctx.badRequest('Nothing to update');

    const updated = await strapi.db.query('plugin::users-permissions.user').update({
      where: { id: user.id },
      data: patch,
    });
    return { user: publicUser(updated) };
  },

  async logout(ctx: any) {
    return { ok: true };
  },
});
