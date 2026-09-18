import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { Infer, v } from "convex/values";

// default user roles. can add / remove based on the project as needed
export const ROLES = {
  ADMIN: "admin",
  USER: "user",
  MEMBER: "member",
} as const;

export const roleValidator = v.union(
  v.literal(ROLES.ADMIN),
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
    }).index("email", ["email"]), // index for the email. do not remove or modify

    // Emplacements physiques du parc municipal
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
      status: statusValidator, // en_stock | sorti
      locationId: v.optional(v.id("locations")),
      enteredAt: v.number(), // date d'entrée (dernier séjour)
      exitedAt: v.optional(v.number()),
      exitReason: v.optional(exitReasonValidator),
      exitPvNumber: v.optional(v.string()), // n° PV de sortie (obligatoire)
      exitReceiptNumber: v.optional(v.string()), // n° reçu de sortie (obligatoire)
    })
      .index("reference", ["reference"])
      .index("status", ["status"])
      .index("enteredAt", ["enteredAt"]),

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
  },
  {
    schemaValidation: false,
  },
);

export default schema;
