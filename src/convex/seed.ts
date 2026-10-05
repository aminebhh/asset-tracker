import { v } from "convex/values";
import { Scrypt } from "lucia";
import { internalMutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

/**
 * Seed de démonstration, exécuté une seule fois.
 * Crée 4 emplacements, 10 biens saisis avec historique, et le compte admin initial
 * (identifiant « admin »). L'accès est réservé : seule la connexion par
 * identifiant + mot de passe créée par le seed ou par l'ADMIN (/users) est
 * possible.
 */

/** Mot de passe du compte administrateur initial. */
const ADMIN_PASSWORD = "73280123Sh";

/** Ancien mot de passe du seed — sert uniquement à la migration du compte. */
const LEGACY_ADMIN_PASSWORD = "admin";
export const seedDemoData = internalMutation({
  args: { idempotent: v.optional(v.boolean()) },
  handler: async (ctx) => {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;

    // ===== Compte administrateur initial (admin / 73280123Sh) =====
    const adminExists = await ctx.db
      .query("users")
      .withIndex("username", (q) => q.eq("username", "admin"))
      .unique();
    if (!adminExists) {
      const passwordHash = await new Scrypt().hash(ADMIN_PASSWORD);
      await ctx.db.insert("users", {
        username: "admin",
        name: "Administrateur",
        role: "admin",
        passwordHash,
        disabled: false,
        createdAt: now,
        createdBy: "seed",
        canSearch: true,
        canReports: true,
        canAuction: true,
        canInventory: true,
      });
    } else if (adminExists.passwordHash) {
      // Migration unique : si le compte porte encore l'ancien mot de passe
      // du seed (« admin »), on le remplace par le nouveau. Les mots de
      // passe modifiés ensuite par l'ADMIN (page /users) ne sont jamais
      // écrasés.
      const stillLegacy = await new Scrypt().verify(
        adminExists.passwordHash,
        LEGACY_ADMIN_PASSWORD,
      );
      if (stillLegacy) {
        const passwordHash = await new Scrypt().hash(ADMIN_PASSWORD);
        await ctx.db.patch(adminExists._id, { passwordHash });
      }
    }

    // ===== Données de démonstration de la fourrière =====
    if ((await ctx.db.query("locations").collect()).length > 0) return;

    const zoneA: Id<"locations"> = await ctx.db.insert("locations", {
      code: "A1",
      label: "Zone A · Travée 1",
      zone: "Zone A",
    });
    const zoneA3: Id<"locations"> = await ctx.db.insert("locations", {
      code: "A3",
      label: "Zone A · Travée 3",
      zone: "Zone A",
    });
    const zoneB: Id<"locations"> = await ctx.db.insert("locations", {
      code: "B2",
      label: "Zone B · Casier 2",
      zone: "Zone B",
    });
    const zoneB12: Id<"locations"> = await ctx.db.insert("locations", {
      code: "B12",
      label: "Zone B · Casier 12",
      zone: "Zone B",
    });

    const mkItem = async (
      n: number,
      data: {
        label: string;
        category:
          | "automobile"
          | "moto"
          | "velo"
          | "electromenager"
          | "outil"
          | "autre";
        plateNumber?: string;
        brand?: string;
        model?: string;
        color?: string;
        ownerName: string;
        ownerPhone?: string;
        notes?: string;
        seizingAuthority?: string;
        seizurePvNumber?: string;
        status: "en_stock" | "sorti";
        locationId?: Id<"locations">;
        enteredAt: number;
        exitedAt?: number;
        exitReason?:
          | "restitution"
          | "enlevement"
          | "transfert"
          | "autre";
        exitPvNumber?: string;
        exitReceiptNumber?: string;
      },
    ) => {
      const reference = `BS-2026-${String(n).padStart(4, "0")}`;
      const itemId: Id<"items"> = await ctx.db.insert("items", {
        ...data,
        reference,
        enteredAt: now - data.enteredAt * day,
        exitedAt: data.exitedAt !== undefined ? now - data.exitedAt * day : undefined,
        exitReason: data.exitReason,
      });
      await ctx.db.insert("movements", {
        itemId,
        type: "entree",
        at: now - data.enteredAt * day,
        locationId: data.locationId,
        note: "Entrée du bien saisi à la fourrière municipale",
      });
      if (data.status === "sorti" && data.exitedAt !== undefined) {
        await ctx.db.insert("movements", {
          itemId,
          type: "sortie",
          at: now - data.exitedAt * day,
          exitDate: now - data.exitedAt * day,
          exitReason: data.exitReason ?? "autre",
          pvNumber: data.exitPvNumber,
          receiptNumber: data.exitReceiptNumber,
          note: "Sortie enregistrée à la création du registre",
        });
      }
    };

    await mkItem(1, {
      label: "Renault Clio IV",
      category: "automobile",
      plateNumber: "234 TU 2019",
      brand: "Renault",
      model: "Clio IV",
      color: "Gris",
      ownerName: "Ben Salah Mohamed",
      ownerPhone: "20 123 456",
      seizingAuthority: "البلدية — أمن البلدية",
      seizurePvNumber: "م.ح 2026/0011",
      notes: "Pneu avant gauche usé, gyrophare manquant.",
      status: "en_stock",
      locationId: zoneA3,
      enteredAt: 24,
    });
    await mkItem(2, {
      label: "Yamaha MT-07",
      category: "moto",
      plateNumber: "812 TU 2021",
      brand: "Yamaha",
      model: "MT-07",
      color: "Bleu",
      ownerName: "Trabelsi Ahmed",
      ownerPhone: "22 987 654",
      seizingAuthority: "البلدية — أمن البلدية",
      seizurePvNumber: "م.ح 2026/0012",
      notes: "Casque rangé dans le top-case.",
      status: "en_stock",
      locationId: zoneA,
      enteredAt: 15,
    });
    await mkItem(3, {
      label: "Tondeuse Stihl RM 443",
      category: "outil",
      brand: "Stihl",
      model: "RM 443",
      ownerName: "Gharbi Amel",
      seizingAuthority: "حرس الوطني — نقطة المرور",
      seizurePvNumber: "م.ح 2026/0033",
      status: "en_stock",
      locationId: zoneB12,
      enteredAt: 9,
    });
    await mkItem(4, {
      label: "Réfrigérateur LG 250L",
      category: "electromenager",
      brand: "LG",
      ownerName: "Ben Ammar Ali",
      ownerPhone: "54 456 789",
      seizingAuthority: "حرس الوطني — نقطة المرور",
      seizurePvNumber: "م.ح 2026/0041",
      notes: "Porte anti-choc, fonctionne encore.",
      status: "en_stock",
      locationId: zoneB,
      enteredAt: 5,
    });
    await mkItem(5, {
      label: "Peugeot 208",
      category: "automobile",
      plateNumber: "671 TU 2018",
      brand: "Peugeot",
      model: "208",
      color: "Blanc",
      ownerName: "Jebali Fatma",
      seizingAuthority: "البلدية — أمن البلدية",
      seizurePvNumber: "م.ح 2026/0015",
      status: "sorti",
      locationId: undefined,
      enteredAt: 40,
      exitedAt: 3,
      exitReason: "restitution",
      exitPvNumber: "PV-2026-0089",
      exitReceiptNumber: "REC-2026-0154",
    });
    await mkItem(6, {
      label: "VTT B'Twin Rockrider",
      category: "velo",
      brand: "B'Twin",
      ownerName: "Bouazizi Karim",
      seizingAuthority: "البلدية — أمن البلدية",
      seizurePvNumber: "م.ح 2026/0021",
      status: "sorti",
      enteredAt: 30,
      exitedAt: 12,
      exitReason: "enlevement",
      exitPvNumber: "PV-2026-0102",
      exitReceiptNumber: "REC-2026-0163",
    });

    // Biens anciens pour démontrer l'éligibilité à la vente (البتة)
    await mkItem(7, {
      label: "Toyota Corolla",
      category: "automobile",
      plateNumber: "105 TU 2015",
      brand: "Toyota",
      model: "Corolla",
      color: "Blanc",
      ownerName: "Hammami Nabil",
      ownerPhone: "97 554 433",
      seizingAuthority: "وحدة الحراسة البلدية",
      seizurePvNumber: "م.ح 2026/0055",
      notes: "Saisi pour stationnement gênant, non réclamé.",
      status: "en_stock",
      locationId: zoneA,
      enteredAt: 120,
    });
    await mkItem(8, {
      label: "Honda CB 500",
      category: "moto",
      plateNumber: "920 TU 2017",
      brand: "Honda",
      model: "CB 500",
      color: "Rouge",
      ownerName: "Saidi Nadia",
      ownerPhone: "95 112 233",
      seizingAuthority: "وحدة الحراسة البلدية",
      seizurePvNumber: "م.ح 2026/0061",
      notes: "Non réclamé après 3 relances.",
      status: "en_stock",
      locationId: zoneB,
      enteredAt: 105,
    });
    await mkItem(9, {
      label: "Scooter Piaggio Zip",
      category: "moto",
      plateNumber: "448 TU 2022",
      brand: "Piaggio",
      model: "Zip 50",
      color: "Noir",
      ownerName: "Ben Ali Mongi",
      seizingAuthority: "وحدة الحراسة البلدية",
      seizurePvNumber: "م.ح 2026/0070",
      status: "en_stock",
      locationId: zoneA3,
      enteredAt: 95,
    });
    await mkItem(10, {
      label: "Groupe électrogène 3kW",
      category: "outil",
      brand: "Kipor",
      ownerName: "Société BTP Chaabane",
      seizingAuthority: "البلدية — أمن البلدية",
      seizurePvNumber: "م.ح 2026/0081",
      status: "en_stock",
      locationId: zoneB12,
      enteredAt: 100,
    });
  },
});
