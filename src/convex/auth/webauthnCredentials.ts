import { ConvexCredentials } from "@convex-dev/auth/providers/ConvexCredentials";
import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { internal } from "../_generated/api";

/**
 * Provider Convex Auth « webauthn » : connexion par empreinte biométrique.
 *
 * Le client appelle signIn("webauthn", { response }) avec la réponse d'assertion
 * obtenue via navigator.credentials.get (format PublicKeyCredentialJSON de
 * @simplewebauthn/browser). Le serveur :
 * 1. retrouve le challenge stocké (à usage unique, 5 min) depuis le clientDataJSON ;
 * 2. retrouve le credential du compte dans la table webauthnCredentials ;
 * 3. vérifie la signature cryptographique + compteur anti-replay + luminosité UV ;
 * 4. ouvre la session de l'utilisateur correspondant (return { userId }).
 */
export const webauthnCredentials: ReturnType<typeof ConvexCredentials> =
  ConvexCredentials({
    id: "webauthn",
    authorize: async (params, ctx) => {
      const response = params?.response as
        | AuthenticationResponseJSON
        | undefined;
      if (!response || typeof response.id !== "string") {
        throw new Error("Assertion biométrique invalide");
      }

      const clientChallenge = challengeFromClientData(response);

      const row = await ctx.runQuery(internal.webauthnInternal.getChallenge, {
        challenge: clientChallenge,
        type: "authentication",
        now: Date.now(),
      });
      if (!row || !row.userId) {
        throw new Error("Session biométrique expirée — réessayez");
      }

      const cred = await ctx.runQuery(internal.webauthnInternal.readCredential, {
        credentialId: response.id,
      });
      if (!cred || cred.userId !== row.userId) {
        throw new Error("Empreinte non reconnue pour ce compte");
      }

      const user = await ctx.runQuery(internal.webauthnInternal.userById, {
        userId: row.userId,
      });
      if (!user || user.disabled) {
        throw new Error("Compte désactivé — contactez l'administrateur");
      }

      let verification;
      try {
        verification = await verifyAuthenticationResponse({
          response,
          expectedChallenge: clientChallenge,
          expectedOrigin: row.origin ?? `https://${row.rpId ?? "localhost"}`,
          expectedRPID: row.rpId ?? expectedRpId(row.origin),
          credential: {
            id: cred.credentialId,
            publicKey: fromBase64Url(cred.publicKey),
            counter: cred.counter,
            transports: cred.transports
              ? cred.transports.split(",")
              : undefined,
          },
          requireUserVerification: true,
        });
      } finally {
        await ctx.runMutation(internal.webauthnInternal.markChallengeConsumed, {
          challengeDocId: row._id,
        });
      }
      if (!verification.verified) {
        throw new Error("Vérification biométrique échouée");
      }

      await ctx.runMutation(
        internal.webauthnInternal.bumpCredentialCounter,
        {
          credentialId: cred.credentialId,
          newCounter: verification.authenticationInfo.newCounter,
        },
      );

      return { userId: row.userId };
    },
  });

/** Extrait le challenge signé du clientDataJSON (base64url). */
function challengeFromClientData(resp: AuthenticationResponseJSON): string {
  const cdj = resp?.response?.clientDataJSON;
  if (typeof cdj !== "string") throw new Error("Assertion invalide");
  const padded = cdj.replace(/-/g, "+").replace(/_/g, "/");
  const json = JSON.parse(
    atob(padded + "===".slice(0, (4 - (padded.length % 4)) % 4)),
  ) as { challenge?: unknown };
  if (typeof json.challenge !== "string") {
    throw new Error("Assertion invalide (challenge manquant)");
  }
  return json.challenge;
}

function expectedRpId(origin: string | null | undefined): string {
  if (!origin) throw new Error("Session biométrique corrompue");
  try {
    return new URL(origin).hostname || "localhost";
  } catch {
    throw new Error("Session biométrique corrompue");
  }
}

function fromBase64Url(b64: string): Uint8Array<ArrayBuffer> {
  const std = b64.replace(/-/g, "+").replace(/_/g, "/");
  const padded = std + "=".repeat((4 - (std.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
