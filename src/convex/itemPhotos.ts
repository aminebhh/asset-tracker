import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireUser } from "./rbac";

/** Nombre maximal de photos par bien. */
export const MAX_PHOTOS_PER_ITEM = 4;

/** URL d'upload signée (client Compagnon : POST du fichier compressé). */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Attache une photo (déjà uploadée dans Storage) à un bien.
 * Refuse au-delà de MAX_PHOTOS_PER_ITEM par bien.
 */
export const attach = mutation({
  args: {
    itemId: v.id("items"),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, { itemId, storageId }) => {
    const user = await requireUser(ctx);

    const item = await ctx.db.get(itemId);
    if (!item) throw new Error("Bien introuvable");

    const existing = await ctx.db
      .query("itemPhotos")
      .withIndex("itemId", (p) => p.eq("itemId", itemId))
      .collect();
    if (existing.length >= MAX_PHOTOS_PER_ITEM) {
      throw new Error("Maximum de 4 photos par bien");
    }
    // Insertion à la première position libre (ordre stable 0..3)
    const taken = new Set(existing.map((p) => p.order));
    let order = 0;
    while (taken.has(order)) order += 1;

    await ctx.db.insert("itemPhotos", {
      itemId,
      storageId,
      order,
      createdAt: Date.now(),
      createdBy: user.name ?? user.email ?? user.username ?? undefined,
    });
    return { ok: true };
  },
});

/** Liste les photos d'un bien avec leurs URLs de lecture. */
export const list = query({
  args: { itemId: v.id("items") },
  handler: async (ctx, { itemId }) => {
    const photos = await ctx.db
      .query("itemPhotos")
      .withIndex("itemId", (p) => p.eq("itemId", itemId))
      .collect();
    photos.sort((a, b) => a.order - b.order);
    return await Promise.all(
      photos.map(async (p) => ({
        _id: p._id,
        storageId: p.storageId,
        order: p.order,
        url: await ctx.storage.getUrl(p.storageId),
      })),
    );
  },
});

/** Supprime une photo (fichier Storage inclus). */
export const remove = mutation({
  args: { photoId: v.id("itemPhotos") },
  handler: async (ctx, { photoId }) => {
    await requireUser(ctx);
    const photo = await ctx.db.get(photoId);
    if (!photo) throw new Error("Photo introuvable");
    await ctx.storage.delete(photo.storageId);
    await ctx.db.delete(photoId);
    return { ok: true };
  },
});
