import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

/**
 * Seed de démonstration, exécuté une seule fois.
 * Crée 4 emplacements et 6 biens avec un historique d'entrées/sorties.
 */
export const seedDemoData = internalMutation({
  args: { idempotent: v.optional(v.boolean()) },
  handler: async (ctx) => {
    if ((await ctx.db.query("locations").collect()).length > 0) return;

    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;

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
        note: "Entrée du bien au parc municipal",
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
      plateNumber: "AB-123-CD",
      brand: "Renault",
      model: "Clio IV",
      color: "Gris",
      ownerName: "Diallo Mamadou",
      ownerPhone: "06 12 34 56 78",
      notes: "Pneu avant gauche usé, gyrophare manquant.",
      status: "en_stock",
      locationId: zoneA3,
      enteredAt: 24,
    });
    await mkItem(2, {
      label: "Yamaha MT-07",
      category: "moto",
      plateNumber: "EF-456-GH",
      brand: "Yamaha",
      model: "MT-07",
      color: "Bleu",
      ownerName: "Martin Sophie",
      ownerPhone: "06 98 76 54 32",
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
      ownerName: "Bakayoko Ibrahim",
      status: "en_stock",
      locationId: zoneB12,
      enteredAt: 9,
    });
    await mkItem(4, {
      label: "Réfrigérateur LG 250L",
      category: "electromenager",
      brand: "LG",
      ownerName: "Traoré Awa",
      ownerPhone: "07 45 67 89 01",
      notes: "Porte anti-choc, fonctionne encore.",
      status: "en_stock",
      locationId: zoneB,
      enteredAt: 5,
    });
    await mkItem(5, {
      label: "Peugeot 208",
      category: "automobile",
      plateNumber: "IJ-789-KL",
      brand: "Peugeot",
      model: "208",
      color: "Blanc",
      ownerName: "Dubois Pierre",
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
      ownerName: "Ndiaye Fatou",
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
      plateNumber: "MN-456-OP",
      brand: "Toyota",
      model: "Corolla",
      color: "Blanc",
      ownerName: "Alaoui Karim",
      ownerPhone: "06 55 44 33 22",
      notes: "Saisi pour stationnement gênant, non réclamé.",
      status: "en_stock",
      locationId: zoneA,
      enteredAt: 120,
    });
    await mkItem(8, {
      label: "Honda CB 500",
      category: "moto",
      plateNumber: "QR-789-ST",
      brand: "Honda",
      model: "CB 500",
      color: "Rouge",
      ownerName: "Benali Omar",
      ownerPhone: "06 11 22 33 44",
      notes: "Non réclamé après 3 relances.",
      status: "en_stock",
      locationId: zoneB,
      enteredAt: 105,
    });
    await mkItem(9, {
      label: "Scooter Piaggio Zip",
      category: "moto",
      plateNumber: "UV-123-WX",
      brand: "Piaggio",
      model: "Zip 50",
      color: "Noir",
      ownerName: "Chraibi Nadia",
      status: "en_stock",
      locationId: zoneA3,
      enteredAt: 95,
    });
    await mkItem(10, {
      label: "Groupe électrogène 3kW",
      category: "outil",
      brand: "Kipor",
      ownerName: "Société BTP Atlas",
      status: "en_stock",
      locationId: zoneB12,
      enteredAt: 100,
    });
  },
});
