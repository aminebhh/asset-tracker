import { api } from "@/convex/_generated/api";
import { useConvexAuth, useQuery } from "convex/react";

/**
 * Expose le rôle de l'utilisateur connecté pour l'affichage conditionnel
 * (les agents ne voient pas les actions réservées à l'admin).
 */
export function useUserRole() {
  const { isAuthenticated } = useConvexAuth();
  const user = useQuery(api.users.currentUser);

  // Tant que l'auth ou le profil n'est pas résolu, l'UI ne doit pas
  // afficher ni masquer d'actions sensibles (évite le flash de contenu).
  const ready = isAuthenticated && user !== undefined;

  return {
    user,
    ready: ready && isAuthenticated,
    role: user?.role,
    isAdmin: user?.role === "admin",
    isAgent: user?.role === "agent",
  };
}
