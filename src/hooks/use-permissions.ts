import { useConvexAuth, useQuery } from "convex/react";

import { api } from "@/convex/_generated/api";

export type FeatureKey = "canSearch" | "canReports" | "canAuction" | "canInventory";

const FEATURES: FeatureKey[] = ["canSearch", "canReports", "canAuction", "canInventory"];

/**
 * Matrice d'accès de l'utilisateur connecté.
 * - ADMIN : accès complet à toutes les fonctionnalités.
 * - AGENT : permissions configurées par l'administrateur dans /users
 *   (par défaut tout est autorisé si aucune préférence n'est enregistrée).
 */
export function usePermissions() {
  const { isAuthenticated } = useConvexAuth();
  const user = useQuery(api.users.currentUser);

  const isAdmin = user?.role === "admin";
  // Tant que le profil n'est pas résolu, on considère les accès ouverts
  // (évite un écran « interdit » fugace pendant le chargement).
  const ready = isAuthenticated && user !== undefined;

  const can: Record<FeatureKey, boolean> = {
    canSearch: true,
    canReports: true,
    canAuction: true,
    canInventory: true,
  };

  if (ready && !isAdmin) {
    for (const key of FEATURES) {
      can[key] = user?.[key] ?? true;
    }
  }

  return { ready, isAdmin, can };
}
