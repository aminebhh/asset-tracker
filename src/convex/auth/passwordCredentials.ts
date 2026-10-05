import { ConvexCredentials } from "@convex-dev/auth/providers/ConvexCredentials";
import { Scrypt } from "lucia";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";

/**
 * Provider identifiant + mot de passe pour le module Utilisateurs.
 * - Les comptes sont créés par l'ADMIN depuis la page /users (hash Scrypt stocké
 *   dans users.passwordHash) — pas d'auto-inscription.
 * - Le compte "admin" initial est semé par le seed (mot de passe défini
 *   dans seed.ts, ADMIN_PASSWORD).
 * - Un compte `disabled` ne peut pas se connecter.
 *
 * Le contexte authorize est un ActionCtx : accès base via ctx.runQuery.
 */
export const passwordCredentials: ReturnType<typeof ConvexCredentials> =
  ConvexCredentials({
    id: "password-username",
    authorize: async (params, ctx) => {
      const usernameRaw = params.username;
      const passwordRaw = params.password;
      if (typeof usernameRaw !== "string" || typeof passwordRaw !== "string") {
        throw new Error("Identifiant et mot de passe requis");
      }
      const username = usernameRaw.trim().toLowerCase();
      const password = passwordRaw;

      const user: Doc<"users"> | null = await ctx.runQuery(
        internal.usersAdmin.getByUsername,
        { username },
      );
      if (!user?.passwordHash) {
        throw new Error("Identifiants incorrects");
      }
      if (user.disabled) {
        throw new Error("Compte désactivé — contactez l'administrateur");
      }

      const valid: boolean = await new Scrypt().verify(
        user.passwordHash,
        password,
      );
      if (!valid) {
        throw new Error("Identifiants incorrects");
      }

      return { userId: user._id };
    },
  });
