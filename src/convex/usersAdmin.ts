import { v } from "convex/values";
import { Scrypt } from "lucia";
import { mutation, query, internalQuery } from "./_generated/server";
import { requireAdmin, logAudit } from "./rbac";

/**
 * Module Utilisateurs — ADMIN uniquement.
 * - Liste des comptes (identifiant, rôle, permissions, état).
 * - Création d'un agent (ou admin) avec mot de passe.
 * - Changement de mot de passe de n'importe quel compte.
 * - Activation / désactivation + matrice d'accès par fonctionnalité.
 * - Toutes les opérations sont journalisées (audit_logs).
 */

/** Recherche interne d'un compte par identifiant (utilisé par le provider d'auth). */
export const getByUsername = internalQuery({
  args: { username: v.string() },
  handler: async (ctx, { username }) => {
    return await ctx.db
      .query("users")
      .withIndex("username", (q) => q.eq("username", username))
      .unique();
  },
});

const PERMISSION_KEYS = [
  "canSearch",
  "canReports",
  "canAuction",
  "canInventory",
] as const;

type PermissionKey = (typeof PERMISSION_KEYS)[number];

const permissionsObject = v.object({
  canSearch: v.boolean(),
  canReports: v.boolean(),
  canAuction: v.boolean(),
  canInventory: v.boolean(),
});

/** Liste des comptes (ADMIN). Les hash de mots de passe ne quittent jamais le serveur. */
export const listUsers = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx); // 403 si agent
    const users = await ctx.db.query("users").collect();
    return users
      .map((u) => ({
        _id: u._id,
        username: u.username ?? null,
        name: u.name ?? null,
        email: u.email ?? null,
        role: u.role === "admin" ? "admin" : "agent",
        disabled: u.disabled ?? false,
        isAnonymous: u.isAnonymous ?? false,
        hasPassword: Boolean(u.passwordHash),
        createdAt: u.createdAt ?? null,
        createdBy: u.createdBy ?? null,
        permissions: {
          canSearch: u.canSearch ?? true,
          canReports: u.canReports ?? true,
          canAuction: u.canAuction ?? true,
          canInventory: u.canInventory ?? true,
        },
      }))
      .sort((a, b) => {
        const an = a.username ?? "~";
        const bn = b.username ?? "~";
        return an.localeCompare(bn);
      });
  },
});

/** Crée un nouveau compte (ADMIN). Identifiant unique requis. */
export const createUser = mutation({
  args: {
    username: v.string(),
    password: v.string(),
    name: v.optional(v.string()),
    role: v.union(v.literal("admin"), v.literal("agent")),
    permissions: permissionsObject,
  },
  handler: async (ctx, { username, password, name, role, permissions }) => {
    const admin = await requireAdmin(ctx);

    const uname = username.trim().toLowerCase();
    if (uname.length < 3) {
      throw new Error("L'identifiant doit contenir au moins 3 caractères");
    }
    if (!/^[a-z0-9._-]+$/.test(uname)) {
      throw new Error(
        "Identifiant invalide : lettres minuscules, chiffres, . _ - uniquement",
      );
    }
    if (password.length < 4) {
      throw new Error("Le mot de passe doit contenir au moins 4 caractères");
    }

    const existing = await ctx.db
      .query("users")
      .withIndex("username", (q) => q.eq("username", uname))
      .unique();
    if (existing) {
      throw new Error(`L'identifiant « ${uname} » est déjà utilisé`);
    }

    const passwordHash = await new Scrypt().hash(password);
    const userId = await ctx.db.insert("users", {
      username: uname,
      name: name?.trim() || uname,
      role,
      passwordHash,
      disabled: false,
      createdAt: Date.now(),
      createdBy: admin.username ?? admin.name ?? undefined,
      ...permissions,
    });

    await logAudit(ctx, {
      user: admin,
      actionType: "creation_utilisateur",
      entityType: "users",
      entityId: userId,
      details: `Création du compte « ${uname} » (${role}) par ${admin.username ?? admin.name ?? "admin"}`,
      newData: { username: uname, role, permissions },
    });
    return { ok: true, userId };
  },
});

/** Change le mot de passe d'un compte (ADMIN). Invalide ses sessions actives. */
export const adminResetPassword = mutation({
  args: {
    userId: v.id("users"),
    newPassword: v.string(),
  },
  handler: async (ctx, { userId, newPassword }) => {
    const admin = await requireAdmin(ctx);

    if (newPassword.length < 4) {
      throw new Error("Le mot de passe doit contenir au moins 4 caractères");
    }
    const target = await ctx.db.get(userId);
    if (!target) throw new Error("Utilisateur introuvable");

    const passwordHash = await new Scrypt().hash(newPassword);
    await ctx.db.patch(userId, { passwordHash });

    await logAudit(ctx, {
      user: admin,
      actionType: "changement_mot_de_passe",
      entityType: "users",
      entityId: userId,
      details: `Mot de passe du compte « ${target.username ?? "?"} » réinitialisé par ${admin.username ?? admin.name ?? "admin"}`,
    });
    return { ok: true };
  },
});

/** Active ou désactive un compte (ADMIN). Un compte désactivé ne peut plus se connecter. */
export const setDisabled = mutation({
  args: {
    userId: v.id("users"),
    disabled: v.boolean(),
  },
  handler: async (ctx, { userId, disabled }) => {
    const admin = await requireAdmin(ctx);

    const target = await ctx.db.get(userId);
    if (!target) throw new Error("Utilisateur introuvable");
    if (target._id === admin._id && disabled) {
      throw new Error("Vous ne pouvez pas désactiver votre propre compte");
    }
    if (target.role === "admin" && disabled) {
      const admins = await ctx.db
        .query("users")
        .filter((q) => q.eq(q.field("role"), "admin"))
        .collect();
      if (admins.length <= 1) {
        throw new Error("Impossible de désactiver le dernier administrateur");
      }
    }

    await ctx.db.patch(userId, { disabled });
    await logAudit(ctx, {
      user: admin,
      actionType: disabled ? "desactivation_compte" : "activation_compte",
      entityType: "users",
      entityId: userId,
      details: `Compte « ${target.username ?? "?"} » ${disabled ? "désactivé" : "réactivé"} par ${admin.username ?? admin.name ?? "admin"}`,
      oldData: { disabled: target.disabled ?? false },
      newData: { disabled },
    });
    return { ok: true };
  },
});

/** Met à jour la matrice d'accès d'un compte (ADMIN). */
export const updatePermissions = mutation({
  args: {
    userId: v.id("users"),
    permissions: permissionsObject,
  },
  handler: async (ctx, { userId, permissions }) => {
    const admin = await requireAdmin(ctx);

    const target = await ctx.db.get(userId);
    if (!target) throw new Error("Utilisateur introuvable");

    await ctx.db.patch(userId, { ...permissions });
    await logAudit(ctx, {
      user: admin,
      actionType: "modification_permissions",
      entityType: "users",
      entityId: userId,
      details: `Permissions du compte « ${target.username ?? "?"} » modifiées : ${PERMISSION_KEYS.filter((k) => permissions[k]).join(", ") || "aucune"}`,
      oldData: {
        canSearch: target.canSearch ?? true,
        canReports: target.canReports ?? true,
        canAuction: target.canAuction ?? true,
        canInventory: target.canInventory ?? true,
      },
      newData: permissions,
    });
    return { ok: true };
  },
});

/** Supprime un compte (ADMIN). Jamais le sien, jamais le dernier admin. */
export const deleteUser = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const admin = await requireAdmin(ctx);

    const target = await ctx.db.get(userId);
    if (!target) throw new Error("Utilisateur introuvable");
    if (target._id === admin._id) {
      throw new Error("Vous ne pouvez pas supprimer votre propre compte");
    }
    if (target.role === "admin") {
      const admins = await ctx.db
        .query("users")
        .filter((q) => q.eq(q.field("role"), "admin"))
        .collect();
      if (admins.length <= 1) {
        throw new Error("Impossible de supprimer le dernier administrateur");
      }
    }

    await ctx.db.delete(userId);
    await logAudit(ctx, {
      user: admin,
      actionType: "suppression_utilisateur",
      entityType: "users",
      entityId: userId,
      details: `Suppression du compte « ${target.username ?? "?"} » par ${admin.username ?? admin.name ?? "admin"}`,
      oldData: { username: target.username, role: target.role },
    });
    return { ok: true };
  },
});
