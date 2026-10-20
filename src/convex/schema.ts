import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { Infer, v } from "convex/values";

// default user roles. can add / remove based on the project as needed
export const ROLES = {
  ADMIN: "admin",
  AGENT: "agent",
  USER: "user",
  MEMBER: "member",
} as const;

export const roleValidator = v.union(
  v.literal(ROLES.ADMIN),
  v.literal(ROLES.AGENT),
  v.literal(ROLES.USER),
  v.literal(ROLES.MEMBER),
);
export type Role = Infer<typeof roleValidator>;

export const categoryValidator = v.union(
  v.literal("automobile"),
  v.literal("moto"),
  v.literal("velo"),
  v.literal("electromenager"),
  v.literal("outil"),
  v.literal("autre"),
);
export type Category = Infer<typeof categoryValidator>;

export const statusValidator = v.union(
  v.literal("en_stock"),
  v.literal("sorti"),
  v.literal("eligible_vente"),
  v.literal("vendu"),
);
export type AssetStatus = Infer<typeof statusValidator>;

export const exitReasonValidator = v.union(
  v.literal("restitution"),
  v.literal("enlevement"),
  v.literal("transfert"),
  v.literal("autre"),
);
export type ExitReason = Infer<typeof exitReasonValidator>;

const schema = defineSchema(
  {
    // default auth tables using convex auth.
    ...authTables, // do not remove or modify

    // the users table is the default users table that is brought in by the authTables
    users: defineTable({
      name: v.optional(v.string()), // name of the user. do not remove
      image: v.optional(v.string()), // image of the user. do not remove
      email: v.optional(v.string()), // email of the user. do not remove
      emailVerificationTime: v.optional(v.number()), // email verification time. do not remove
      isAnonymous: v.optional(v.boolean()), // is the user anonymous. do not remove

      role: v.optional(roleValidator), // role of the user. do not remove

      // ===== Module Utilisateurs (gestion admin) =====
      username: v.optional(v.string()), // identifiant de connexion (admin/agents)
      passwordHash: v.optional(v.string()), // hash Scrypt du mot de passe
      /** Matrice d'accès (agent) : true = autorisé. Admin a toujours tout. */
      canSearch: v.optional(v.boolean()),
      canReports: v.optional(v.boolean()),
      canAuction: v.optional(v.boolean()),
      canInventory: v.optional(v.boolean()),
      /** Compte désactivé : connexion refusée. */
      disabled: v.optional(v.boolean()),
      createdAt: v.optional(v.number()),
      createdBy: v.optional(v.string()), // username de l'admin créateur
    }).index("email", ["email"]).index("username", ["username"]), // index for the email. do not remove or modify

    // Emplacements physiques de la fourrière municipale (مستودع الحجز)
    locations: defineTable({
      code: v.string(),
      label: v.string(),
      zone: v.string(),
    }).index("code", ["code"]),

    // Biens saisis
    items: defineTable({
      reference: v.string(), // ex: BS-2026-0001
      label: v.string(), // désignation du bien
      category: categoryValidator,
      plateNumber: v.optional(v.string()), // pour les véhicules
      brand: v.optional(v.string()),
      model: v.optional(v.string()),
      color: v.optional(v.string()),
      notes: v.optional(v.string()),
      ownerName: v.string(), // propriétaire / détenteur
      ownerPhone: v.optional(v.string()),
      seizingAuthority: v.optional(v.string()), // الجهة التي قامت بالحجز
      seizurePvNumber: v.optional(v.string()), // رقم محضر الحجز
      status: statusValidator, // en_stock | sorti
      locationId: v.optional(v.id("locations")),
      enteredAt: v.number(), // date d'entrée (dernier séjour)
      exitedAt: v.optional(v.number()),
      exitReason: v.optional(exitReasonValidator),
      exitPvNumber: v.optional(v.string()), // n° PV de sortie (obligatoire)
      exitReceiptNumber: v.optional(v.string()), // n° reçu de sortie (obligatoire)
      legalDays: v.optional(v.number()), // délai légal de garde dépassé (info)
      saleEligibleAt: v.optional(v.number()), // date de validation d'éligibilité à la vente
    })
      .index("reference", ["reference"])
      .index("status", ["status"])
      .index("enteredAt", ["enteredAt"]),

    // ===== Vente aux enchères (البتة) =====

    // Adjudicataires (المبتّت له)
    bidders: defineTable({
      fullName: v.string(), // nom et prénom
      cin: v.string(), // CIN / Passeport
      phone: v.optional(v.string()),
      address: v.optional(v.string()),
      createdAt: v.number(),
    }).index("cin", ["cin"]),

    // Sessions d'enchères
    auctionSessions: defineTable({
      reference: v.string(), // ex: ENCH-2026-001
      referencePv: v.string(), // référence du PV / arrêté municipal
      saleDate: v.number(), // date + heure de la vente
      location: v.string(), // lieu de la vente
      status: v.union(
        v.literal("planifiee"),
        v.literal("en_cours"),
        v.literal("cloturee"),
      ),
      notes: v.optional(v.string()),
      createdBy: v.optional(v.string()),
      createdAt: v.number(),
    })
      .index("status", ["status"])
      .index("saleDate", ["saleDate"]),

    // Lots de vente (association bien ↔ session)
    auctionLots: defineTable({
      sessionId: v.id("auctionSessions"),
      itemId: v.id("items"),
      lotNumber: v.number(), // n° du lot dans la session
      startingPrice: v.number(), // mise à prix (prix de départ)
      salePrice: v.optional(v.number()), // prix d'adjudication
      status: v.union(
        v.literal("en_vente"),
        v.literal("adjuge"),
        v.literal("invendu"),
        v.literal("retire"),
      ),
      bidderId: v.optional(v.id("bidders")),
      paymentJustified: v.optional(v.boolean()), // paiement justifié (débloque bon de sortie)
      releasedAt: v.optional(v.number()), // date de sortie de fourrière
      resultRecordedAt: v.optional(v.number()),
    })
      .index("sessionId", ["sessionId"])
      .index("itemId", ["itemId"]),

    // ===== Inventaire physique (الإحصاء) =====

    // Campagnes d'inventaire
    inventoryCampaigns: defineTable({
      reference: v.string(), // ex: INV-2026-001
      startedAt: v.number(),
      closedAt: v.optional(v.number()),
      status: v.union(
        v.literal("ouverte"),
        v.literal("cloturee"),
      ),
      openedBy: v.optional(v.string()),
      closedBy: v.optional(v.string()),
    }).index("status", ["status"]),

    // Lignes de comptage : état système vs comptage physique
    inventoryCounts: defineTable({
      campaignId: v.id("inventoryCampaigns"),
      itemId: v.id("items"),
      expected: v.boolean(), // attendu physiquement (système : en stock/éligible)
      found: v.optional(v.boolean()), // trouvé physiquement ?
      countedBy: v.optional(v.string()),
      countedAt: v.optional(v.number()),
      adjusted: v.optional(v.boolean()), // écart ajusté par un admin
    })
      .index("campaignId", ["campaignId"])
      .index("itemId", ["itemId"]),

    // ===== Journal d'audit (inaltérable) =====
    auditLogs: defineTable({
      userId: v.optional(v.id("users")),
      userName: v.optional(v.string()),
      actionType: v.string(), // ex: suppression, validation_vente, ajustement_inventaire
      entityType: v.string(), // ex: items, auctionLots, inventoryCampaigns
      entityId: v.optional(v.string()),
      details: v.optional(v.string()),
      oldData: v.optional(v.string()), // JSON sérialisé
      newData: v.optional(v.string()), // JSON sérialisé
      ipAddress: v.optional(v.string()),
      timestamp: v.number(),
    }).index("timestamp", ["timestamp"]),

    // Photos des biens (max 4 par bien) — stockées dans Convex Storage
    itemPhotos: defineTable({
      itemId: v.id("items"),
      storageId: v.id("_storage"),
      order: v.number(), // 0..3
      createdAt: v.optional(v.number()),
      createdBy: v.optional(v.string()),
    }).index("itemId", ["itemId"]),

    // Historique des entrées / sorties
    movements: defineTable({
      itemId: v.id("items"),
      type: v.union(v.literal("entree"), v.literal("sortie")),
      at: v.number(),
      locationId: v.optional(v.id("locations")),
      note: v.optional(v.string()),
      exitReason: v.optional(exitReasonValidator),
      exitDate: v.optional(v.number()), // date de sortie saisie (obligatoire)
      pvNumber: v.optional(v.string()), // n° PV (obligatoire pour les sorties)
      receiptNumber: v.optional(v.string()), // n° reçu (obligatoire pour les sorties)
      doneBy: v.optional(v.string()),
    }).index("itemId", ["itemId"]),

    // ===== Biométrie WebAuthn (المصادقة بالبصمة) =====

    // Identifiants (clés publiques) enregistrés par utilisateur
    webauthnCredentials: defineTable({
      userId: v.id("users"),
      credentialId: v.string(), // base64url
      publicKey: v.string(), // base64url
      counter: v.number(),
      transports: v.optional(v.string()), // transports séparés par des virgules
      deviceType: v.optional(v.string()),
      backedUp: v.optional(v.boolean()),
      rpId: v.optional(v.string()),
      createdAt: v.number(),
    })
      .index("userId", ["userId"])
      .index("credentialId", ["credentialId"]),

    // Challenges et codes d'enregistrement (à usage unique)
    webauthnChallenges: defineTable({
      challenge: v.string(),
      type: v.union(
        v.literal("enroll"),
        v.literal("registration"),
        v.literal("authentication"),
      ),
      userId: v.optional(v.id("users")),
      origin: v.optional(v.string()),
      rpId: v.optional(v.string()),
      expiresAt: v.number(),
      consumed: v.optional(v.boolean()),
    }).index("challenge", ["challenge"]),
  },
  {
    schemaValidation: false,
  },
);

export default schema;
