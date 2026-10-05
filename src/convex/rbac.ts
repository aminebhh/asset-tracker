import { getAuthUserId } from "@convex-dev/auth/server";
import { QueryCtx, MutationCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";

/**
 * RBAC — contrôle d'accès basé sur les rôles.
 * Rôles : "admin" (superviseur de la fourrière) et "agent" (agent de saisie).
 * Les rôles hérités du template ("user"/"member") sont traités comme "agent".
 */

export type AppRole = "admin" | "agent";

export function roleFromUser(user: Doc<"users"> | null): AppRole {
  if (!user) return "agent";
  return user.role === "admin" ? "admin" : "agent";
}

/** Récupère l'utilisateur courant (ou null si session anonyme/absente). */
export async function getCurrentUserAny(ctx: QueryCtx) {
  const userId = await getAuthUserId(ctx);
  if (userId === null) return null;
  return await ctx.db.get(userId);
}

/** Récupère l'utilisateur courant — lève 401 si non connecté. */
export async function requireUser(ctx: QueryCtx | MutationCtx) {
  const user = await getCurrentUserAny(ctx);
  if (!user) {
    throw new Error("401: Authentification requise");
  }
  return user;
}

/** Récupère l'utilisateur courant — lève 401 si non connecté, 403 si non admin. */
export async function requireAdmin(ctx: QueryCtx | MutationCtx) {
  const user = await requireUser(ctx);
  if (roleFromUser(user) !== "admin") {
    throw new Error("403: Action réservée à l'administrateur");
  }
  return user;
}

/** Journalise une opération sensible dans la table audit_logs (append-only). */
export async function logAudit(
  ctx: MutationCtx,
  params: {
    user: Doc<"users"> | null;
    actionType: string;
    entityType: string;
    entityId?: string;
    details?: string;
    oldData?: unknown;
    newData?: unknown;
  },
) {
  await ctx.db.insert("auditLogs", {
    userId: params.user?._id,
    userName: params.user?.name ?? params.user?.email ?? undefined,
    actionType: params.actionType,
    entityType: params.entityType,
    entityId: params.entityId,
    details: params.details,
    oldData:
      params.oldData !== undefined ? JSON.stringify(params.oldData) : undefined,
    newData:
      params.newData !== undefined ? JSON.stringify(params.newData) : undefined,
    ipAddress: undefined, // non disponible côté Convex (sans composant HTTP dédié)
    timestamp: Date.now(),
  });
}

/** Helper : l'item est-il éligible à la vente (délai légal dépassé) ? */
export function isEligibleForSale(item: Doc<"items">, legalDays = 90) {
  return (
    item.status === "en_stock" &&
    Date.now() - item.enteredAt > legalDays * 24 * 60 * 60 * 1000
  );
}

export type { Id };
