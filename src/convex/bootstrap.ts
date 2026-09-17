import { mutation } from "./_generated/server";
import { internal } from "./_generated/api";

/** Amorce le seed de démonstration (idempotent). */
export const bootstrap = mutation({
  args: {},
  handler: async (ctx) => {
    await ctx.runMutation(internal.seed.seedDemoData, {});
  },
});
