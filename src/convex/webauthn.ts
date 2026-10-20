import {
  generateRegistrationOptions,
  generateAuthenticationOptions,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { action, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { getCurrentUserAny, logAudit, requireAdmin } from "./rbac";

/**
 * Module d'authentification biométrique (WebAuthn — empreinte / Face ID / PIN
 * de l'appareil) :
 * - L'ADMIN génère un code d'enrôlement à usage unique depuis /users.
 * - L'utilisateur (voire l'ADMIN lui-même) l'entre sur son mobile dans
 *   /auth?enroll= pour enregistrer l'empreinte de SON appareil.
 * - La connexion biométrique est ensuite possible sur /auth.
 * La vérification cryptographique (v14 @simplewebauthn/server) tourne dans des
 * actions Node.js ; l'accès DB passe par internal/webauthnInternal.
 */

const ENROLL_CODE_TTL_MS = 15 * 60 * 1000;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

function rpIdFromOrigin(origin: string): string {
  try {
    return new URL(origin).hostname || "localhost";
  } catch {
    throw new Error("Origin invalide");
  }
}

/** Extrait le challenge signé du clientDataJSON (base64url). */
function challengeFromClientData(
  resp: RegistrationResponseJSON,
): string {
  const cdj = resp?.response?.clientDataJSON;
  if (typeof cdj !== "string") throw new Error("Réponse invalide");
  const padded = cdj.replace(/-/g, "+").replace(/_/g, "/");
  const json = JSON.parse(
    atob(padded + "===".slice(0, (4 - (padded.length % 4)) % 4)),
  ) as { challenge?: unknown };
  if (typeof json.challenge !== "string") {
    throw new Error("Réponse invalide (challenge manquant)");
  }
  return json.challenge;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** ADMIN : génère un code d'enrôlement biométrique pour le compte cible. */
export const createEnrollCode = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const admin = await requireAdmin(ctx);
    const target = await ctx.db.get(userId);
    if (!target) throw new Error("Utilisateur introuvable");
    if (target.disabled) {
      throw new Error("Compte désactivé — réactivez-le avant l'enrôlement");
    }

    // 6 chiffres, facile à saisir sur un téléphone
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = Date.now() + ENROLL_CODE_TTL_MS;
    await ctx.db.insert("webauthnChallenges", {
      challenge: code,
      type: "enroll",
      userId,
      expiresAt,
    });
    await logAudit(ctx, {
      user: admin,
      actionType: "biometrie_code_enrolement",
      entityType: "webauthnChallenges",
      entityId: userId,
      details: `Code d'enrôlement biométrique généré pour « ${target.username ?? "?"} » par ${admin.username ?? admin.name ?? "admin"}`,
    });
    return { code, expiresAt };
  },
});

/** ADMIN (ou soi-même) : liste les biométries actives d'un compte. */
export const listCredentials = query({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const me = await getCurrentUserAny(ctx);
    if (!me) throw new Error("401: Authentification requise");
    if (me._id !== userId && me.role !== "admin") {
      throw new Error("403: Action réservée à l'administrateur");
    }
    const creds = await ctx.db
      .query("webauthnCredentials")
      .withIndex("userId", (q) => q.eq("userId", userId))
      .collect();
    return creds.map((c) => ({
      _id: c._id as string,
      credentialId: c.credentialId,
      deviceType: c.deviceType ?? null,
      backedUp: c.backedUp ?? false,
      createdAt: c.createdAt,
    }));
  },
});

/** ADMIN : révoque la biométrie d'un compte. */
export const deleteCredential = mutation({
  args: { credentialId: v.string() },
  handler: async (ctx, { credentialId }) => {
    const admin = await requireAdmin(ctx);
    const cred = await ctx.db
      .query("webauthnCredentials")
      .withIndex("credentialId", (q) => q.eq("credentialId", credentialId))
      .unique();
    if (!cred) throw new Error("Empreinte introuvable");
    const target = await ctx.db.get(cred.userId);
    await ctx.db.delete(cred._id);
    await logAudit(ctx, {
      user: admin,
      actionType: "biometrie_revocation",
      entityType: "webauthnCredentials",
      entityId: credentialId,
      details: `Empreinte biométrique révoquée pour « ${target?.username ?? "?"} » par ${admin.username ?? admin.name ?? "admin"}`,
    });
    return { ok: true };
  },
});

/** Public : le compte a-t-il au moins une empreinte enregistrée ? */
export const statusForUsername = query({
  args: { username: v.string() },
  handler: async (ctx, { username }) => {
    const uname = username.trim().toLowerCase();
    const user = await ctx.db
      .query("users")
      .withIndex("username", (q) => q.eq("username", uname))
      .unique();
    if (!user) {
      return {
        exists: false,
        hasCredentials: false,
        disabled: false,
        userId: null as string | null,
      };
    }
    const creds = await ctx.db
      .query("webauthnCredentials")
      .withIndex("userId", (q) => q.eq("userId", user._id))
      .collect();
    return {
      exists: true,
      hasCredentials: creds.length > 0,
      disabled: Boolean(user.disabled),
      userId: user._id as string,
    };
  },
});

/** Public : commence l'enrôlement avec le code de l'ADMIN. */
export const beginRegistration = action({
  args: { code: v.string(), origin: v.string() },
  handler: async (
    ctx,
    { code, origin },
  ): Promise<{ username: string; options: object }> => {
    const rpId = rpIdFromOrigin(origin);
    const enroll: { _id: Id<"webauthnChallenges">; userId: Id<"users"> } | null =
      await ctx.runQuery(internal.webauthnInternal.getActiveEnrollCode, {
        code: code.trim(),
        now: Date.now(),
      });
    if (!enroll) throw new Error("Code d'enrôlement invalide ou expiré");
    const target: {
      _id: Id<"users">;
      username: string | null;
      name: string | null;
      disabled: boolean;
    } | null = await ctx.runQuery(internal.webauthnInternal.userById, {
      userId: enroll.userId,
    });
    if (!target) throw new Error("Utilisateur introuvable");
    if (target.disabled) throw new Error("Compte désactivé");

    const existing: { credentialId: string }[] = await ctx.runQuery(
      internal.webauthnInternal.credsForUser,
      { userId: enroll.userId },
    );
    const options = await generateRegistrationOptions({
      rpName: "Municipal Impound — Fourrière municipale",
      rpID: rpId,
      userName: target.username ?? target.name ?? "user",
      userDisplayName: target.name ?? target.username ?? "Utilisateur",
      attestationType: "none",
      excludeCredentials: existing.map((c: { credentialId: string }) => ({
        id: c.credentialId,
      })),
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "required",
      },
    });

    await ctx.runMutation(internal.webauthnInternal.saveChallenge, {
      challenge: options.challenge,
      type: "registration",
      userId: enroll.userId,
      origin,
      rpId,
      ttl: CHALLENGE_TTL_MS,
    });
    return {
      username: target.username ?? (target.name ?? "user"),
      options,
    };
  },
});

/** Public : vérifie la biométrie créée et l'enregistre (Node.js). */
export const completeRegistration = action({
  args: { code: v.string(), response: v.any(), origin: v.string() },
  handler: async (ctx, { code, response, origin }) => {
    const rpId = rpIdFromOrigin(origin);
    const resp = response as RegistrationResponseJSON;
    const clientChallenge = challengeFromClientData(resp);

    const row: Doc<"webauthnChallenges"> | null = await ctx.runQuery(
      internal.webauthnInternal.getChallenge,
      {
        challenge: clientChallenge,
        type: "registration",
        now: Date.now(),
      },
    );
    if (!row || !row.userId || row.origin !== origin) {
      throw new Error("Challenge d'enrôlement introuvable ou expiré");
    }

    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: resp,
        expectedChallenge: clientChallenge,
        expectedOrigin: origin,
      expectedRPID: rpId,
      requireUserVerification: true,
    });
    } finally {
      await ctx.runMutation(internal.webauthnInternal.markChallengeConsumed, {
        challengeDocId: row._id,
      });
      await ctx.runMutation(
        internal.webauthnInternal.consumeEnrollCode,
        { code: code.trim() },
      );
    }
    if (!verification.verified || !verification.registrationInfo) {
      throw new Error("Vérification de l'enregistrement échouée");
    }

    const { credential, credentialDeviceType, credentialBackedUp } =
      verification.registrationInfo;
    const dup = await ctx.runQuery(
      internal.webauthnInternal.getCredByCredentialId,
      { credentialId: credential.id },
    );
    if (dup) return { ok: true, duplicated: true };

    await ctx.runMutation(internal.webauthnInternal.insertCredential, {
      userId: row.userId,
      credentialId: credential.id,
      publicKey: toBase64Url(credential.publicKey),
      counter: credential.counter,
      transports:
        credential.transports && credential.transports.length
          ? credential.transports.join(",")
          : undefined,
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      rpId: verification.registrationInfo.rpID ?? rpId,
    });
    const target = await ctx.runQuery(internal.webauthnInternal.userById, {
      userId: row.userId,
    });
    await ctx.runMutation(internal.webauthnInternal.logAuditNoSession, {
      userId: row.userId,
      actionType: "biometrie_enrolement",
      details: `Empreinte biométrique enregistrée pour « ${target?.username ?? "?"} » (code ${code}).`,
    });
    return { ok: true, duplicated: false };
  },
});

/** Public : prépare la connexion biométrique pour un identifiant donné. */
export const beginAuthentication = action({
  args: { username: v.string(), origin: v.string() },
  handler: async (
    ctx,
    { username, origin },
  ): Promise<{ displayName: string; options: object }> => {
    const rpId = rpIdFromOrigin(origin);
    const user: {
      _id: Id<"users">;
      username: string | null;
      name: string | null;
      disabled: boolean;
    } | null = await ctx.runQuery(
      internal.webauthnInternal.userByUsername,
      { username: username.trim().toLowerCase() },
    );
    if (!user) throw new Error("Compte introuvable");
    if (user.disabled) throw new Error("Compte désactivé");
    const creds: {
      _id: Id<"webauthnCredentials">;
      credentialId: string;
      transports?: string;
    }[] = await ctx.runQuery(internal.webauthnInternal.credsForUser, {
      userId: user._id,
    });
    if (creds.length === 0) {
      throw new Error("Aucune empreinte enregistrée pour ce compte");
    }

    const options = await generateAuthenticationOptions({
      rpID: rpId,
      userVerification: "required",
      allowCredentials: creds.map(
        (c: { credentialId: string; transports?: string }) => ({
          id: c.credentialId,
          transports: c.transports ? c.transports.split(",") : undefined,
        }),
      ),
    });

    await ctx.runMutation(internal.webauthnInternal.saveChallenge, {
      challenge: options.challenge,
      type: "authentication",
      userId: user._id,
      origin,
      rpId,
      ttl: CHALLENGE_TTL_MS,
    });
    return {
      displayName: user.name ?? user.username ?? "",
      options,
    };
  },
});
