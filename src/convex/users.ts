import { getAuthUserId } from "@convex-dev/auth/server";
import { mutation, query, QueryCtx } from "./_generated/server";

/**
 * Get the current signed in user. Returns null if the user is not signed in.
 * Usage: const signedInUser = await ctx.runQuery(api.users.currentUser);
 * THIS FUNCTION IS READ-ONLY. DO NOT MODIFY.
 */
export const currentUser = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);

    if (user === null) {
      return null;
    }

    return user;
  },
});

/**
 * Use this function internally to get the current user data. Remember to handle the null user case.
 * @param ctx
 * @returns
 */
export const getCurrentUser = async (ctx: QueryCtx) => {
  const userId = await getAuthUserId(ctx);
  if (userId === null) {
    return null;
  }
  return await ctx.db.get(userId);
};

/** Rôle applicatif de l'utilisateur courant (admin ou agent). */
export const myRole = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return null;
    return user.role === "admin" ? "admin" : "agent";
  },
});

/**
 * Promotion du premier utilisateur connecté en administrateur (une seule fois).
 * Idempotent : ne fait rien si un admin existe déjà ou si l'appelant est déjà admin.
 */
export const claimAdmin = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return { ok: false };
    const existingAdmins = await ctx.db
      .query("users")
      .filter((q) => q.eq(q.field("role"), "admin"))
      .collect();
    const hasAdmin = existingAdmins.length > 0;
    const me = await ctx.db.get(userId);
    if (!me) return { ok: false };
    if (me.role === "admin") return { ok: true };
    if (hasAdmin) return { ok: false };
    await ctx.db.patch(userId, { role: "admin" });
    return { ok: true };
  },
});
