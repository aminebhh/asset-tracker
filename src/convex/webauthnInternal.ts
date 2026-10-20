import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
} from "./_generated/server";
import type {
  Id,
} from "./_generated/dataModel";

/**
 * Helpers internes du module WebAuthn (accès base depuis les actions Node.js,
 * depuis les providers d'auth et depuis l'enrôlement admin de webauthn.ts).
 */

export const getActiveEnrollCode = internalQuery({
  args: { code: v.string(), now: v.number() },
  handler: async (ctx, { code, now }) => {
    const row = await ctx.db
      .query("webauthnChallenges")
      .withIndex("challenge", (q) => q.eq("challenge", code))
      .filter((q) => q.eq(q.field("type"), "enroll"))
      .unique();
    if (!row || row.consumed || row.expiresAt < now) return null;
    return {
      _id: row._id as Id<"webauthnChallenges">,
      userId: row.userId as Id<"users">,
    };
  },
});

export const consumeEnrollCode = internalMutation({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const rows = await ctx.db
      .query("webauthnChallenges")
      .withIndex("challenge", (q) => q.eq("challenge", code))
      .filter((q) => q.eq(q.field("type"), "enroll"))
      .collect();
    for (const row of rows) {
      await ctx.db.patch(row._id, { consumed: true });
    }
  },
});

export const getChallenge = internalQuery({
  args: { challenge: v.string(), type: v.string(), now: v.number() },
  handler: async (ctx, { challenge, type, now }) => {
    const row = await ctx.db
      .query("webauthnChallenges")
      .withIndex("challenge", (q) => q.eq("challenge", challenge))
      .filter((q) => q.eq(q.field("type"), type))
      .unique();
    if (!row || row.consumed || row.expiresAt < now) return null;
    return row;
  },
});

export const saveChallenge = internalMutation({
  args: {
    challenge: v.string(),
    type: v.string(),
    userId: v.id("users"),
    origin: v.string(),
    rpId: v.string(),
    ttl: v.number(),
  },
  handler: async (ctx, { challenge, type, userId, origin, rpId, ttl }) => {
    await ctx.db.insert("webauthnChallenges", {
      challenge,
      type: type as "registration" | "authentication",
      userId,
      origin,
      rpId,
      expiresAt: Date.now() + ttl,
    });
  },
});

export const markChallengeConsumed = internalMutation({
  args: { challengeDocId: v.id("webauthnChallenges") },
  handler: async (ctx, { challengeDocId }) => {
    await ctx.db.patch(challengeDocId, { consumed: true });
  },
});

export const userById = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const u = await ctx.db.get(userId);
    if (!u) return null;
    return {
      _id: u._id,
      username: u.username ?? null,
      name: u.name ?? null,
      disabled: u.disabled ?? false,
    };
  },
});

export const userByUsername = internalQuery({
  args: { username: v.string() },
  handler: async (ctx, { username }) => {
    const u = await ctx.db
      .query("users")
      .withIndex("username", (q) => q.eq("username", username))
      .unique();
    if (!u) return null;
    return {
      _id: u._id,
      username: u.username ?? null,
      name: u.name ?? null,
      disabled: u.disabled ?? false,
    };
  },
});

export const credsForUser = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    return await ctx.db
      .query("webauthnCredentials")
      .withIndex("userId", (q) => q.eq("userId", userId))
      .collect();
  },
});

export const getCredByCredentialId = internalQuery({
  args: { credentialId: v.string() },
  handler: async (ctx, { credentialId }) => {
    return await ctx.db
      .query("webauthnCredentials")
      .withIndex("credentialId", (q) => q.eq("credentialId", credentialId))
      .unique();
  },
});

export const insertCredential = internalMutation({
  args: {
    userId: v.id("users"),
    credentialId: v.string(),
    publicKey: v.string(),
    counter: v.number(),
    transports: v.optional(v.string()),
    deviceType: v.optional(v.string()),
    backedUp: v.optional(v.boolean()),
    rpId: v.optional(v.string()),
  },
  handler: async (ctx, c) => {
    await ctx.db.insert("webauthnCredentials", {
      userId: c.userId,
      credentialId: c.credentialId,
      publicKey: c.publicKey,
      counter: c.counter,
      transports: c.transports,
      deviceType: c.deviceType,
      backedUp: c.backedUp,
      rpId: c.rpId,
      createdAt: Date.now(),
    });
  },
});

/** Lecture d'un credential par son ID WebAuthn (provider de connexion). */
export const readCredential = internalQuery({
  args: { credentialId: v.string() },
  handler: async (ctx, { credentialId }) => {
    const cred = await ctx.db
      .query("webauthnCredentials")
      .withIndex("credentialId", (q) => q.eq("credentialId", credentialId))
      .unique();
    if (!cred) return null;
    return cred;
  },
});

/** Mise à jour du compteur signé (anti-replay) après une connexion réussie. */
export const bumpCredentialCounter = internalMutation({
  args: { credentialId: v.string(), newCounter: v.number() },
  handler: async (ctx, { credentialId, newCounter }) => {
    const cred = await ctx.db
      .query("webauthnCredentials")
      .withIndex("credentialId", (q) => q.eq("credentialId", credentialId))
      .unique();
    if (cred && newCounter > cred.counter) {
      await ctx.db.patch(cred._id, { counter: newCounter });
    }
  },
});

/** Journal d'audit sans session (enrôlement biométrique). */
export const logAuditNoSession = internalMutation({
  args: {
    userId: v.optional(v.id("users")),
    actionType: v.string(),
    details: v.string(),
  },
  handler: async (ctx, { userId, actionType, details }) => {
    let userName: string | undefined = undefined;
    if (userId) {
      const u = await ctx.db.get(userId);
      userName = u?.username ?? u?.name ?? undefined;
    }
    await ctx.db.insert("auditLogs", {
      userId,
      userName,
      actionType,
      entityType: "webauthnCredentials",
      details,
      timestamp: Date.now(),
    });
  },
});
