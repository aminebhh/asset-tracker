import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { exitReasonValidator } from "./schema";
import { requireAdmin, logAudit } from "./rbac";
import type { Id } from "./_generated/dataModel";

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * NB : la recherche renvoie TOUS les biens correspondants (aucune limite)
 * — le registre doit afficher l'intégralité des données saisies.
 */

/** Filtre côté serveur par référence / plaque / désignation / propriétaire. */
function matches(item: Record<string, unknown>, q: string): boolean {
  const needle = norm(q);
  const fields = [
    item.reference,
    item.label,
    item.ownerName,
    item.plateNumber,
    item.seizingAuthority,
    item.seizurePvNumber,
    item.brand,
    item.model,
    item.color,
    item.notes,
  ];
  return fields.some((f) => typeof f === "string" && norm(f).includes(needle));
}

/** Recherche d'un bien (écran principal). Statut + catégorie optionnels. */
export const searchItems = query({
  args: {
    q: v.optional(v.string()),
    status: v.optional(v.union(v.literal("en_stock"), v.literal("sorti"))),
    category: v.optional(
      v.union(
        v.literal("automobile"),
        v.literal("moto"),
        v.literal("velo"),
        v.literal("electromenager"),
        v.literal("outil"),
        v.literal("autre"),
      ),
    ),
  },
  handler: async (ctx, { q, status, category }) => {
    let items;
    if (status) {
      items = await ctx.db
        .query("items")
        .withIndex("status", (i) => i.eq("status", status))
        .collect();
    } else {
      items = await ctx.db.query("items").collect();
    }
    if (category) items = items.filter((i) => i.category === category);
    if (q && q.trim()) items = items.filter((i) => matches(i, q));
    items.sort((a, b) => b.enteredAt - a.enteredAt);

    const locationIds = [
      ...new Set(items.map((i) => i.locationId).filter(Boolean)),
    ] as Array<string>;
    const locations = await Promise.all(
      locationIds.map((id) => ctx.db.get(id as Id<"locations">)),
    );
    const locMap = new Map(
      locations.map((l) => [l?._id, l ? `${l.code} — ${l.label}` : null]),
    );

    return items.map((i) => ({
      ...i,
      locationLabel: i.locationId ? locMap.get(i.locationId) ?? null : null,
    }));
  },
});

/**
 * Recherche exacte par référence ou plaque (scan QR / raccourci mobile).
 * Indépendante des filtres et de la limite de `searchItems` : le scan doit
 * toujours retrouver le bien scanné, même hors des 60 premiers résultats.
 */
export const getByReferenceOrPlate = query({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const needle = norm(code);
    if (!needle) return null;
    const items = await ctx.db.query("items").collect();
    const found = items.find(
      (i) =>
        norm(i.reference) === needle ||
        (i.plateNumber ? norm(i.plateNumber) === needle : false),
    );
    if (!found) return null;
    const location = found.locationId
      ? await ctx.db.get(found.locationId)
      : null;
    return {
      ...found,
      locationLabel: location ? `${location.code} — ${location.label}` : null,
    };
  },
});

/** Détail d'un bien avec son historique d'entrées/sorties. */
export const getItem = query({
  args: { id: v.id("items") },
  handler: async (ctx, { id }) => {
    const item = await ctx.db.get(id);
    if (!item) return null;
    const location = item.locationId
      ? await ctx.db.get(item.locationId)
      : null;
    const movements = (
      await ctx.db
        .query("movements")
        .withIndex("itemId", (m) => m.eq("itemId", id))
        .collect()
    ).sort((a, b) => b.at - a.at);
    return { item, location, movements };
  },
});

export const listLocations = query({
  args: {},
  handler: async (ctx) => {
    const locations = await ctx.db.query("locations").collect();
    return locations.sort((a, b) => a.code.localeCompare(b.code));
  },
});

/** Statistiques simples pour l'en-tête de la fourrière. */
export const getStats = query({
  args: {},
  handler: async (ctx) => {
    const items = await ctx.db.query("items").collect();
    const enStock = items.filter((i) => i.status === "en_stock").length;
    const sortis = items.filter((i) => i.status === "sorti").length;
    const automobiles = items.filter(
      (i) => i.category === "automobile" || i.category === "moto",
    ).length;
    return { total: items.length, enStock, sortis, automobiles };
  },
});

/** Supprime définitivement un bien et son historique (ADMIN uniquement). */
export const deleteItem = mutation({
  args: { itemId: v.id("items") },
  handler: async (ctx, { itemId }) => {
    const user = await requireAdmin(ctx); // 403 si agent

    const item = await ctx.db.get(itemId);
    if (!item) throw new Error("Bien introuvable");

    // Nettoyage des données liées
    const movements = await ctx.db
      .query("movements")
      .withIndex("itemId", (m) => m.eq("itemId", itemId))
      .collect();
    for (const m of movements) await ctx.db.delete(m._id);

    const lots = await ctx.db
      .query("auctionLots")
      .withIndex("itemId", (l) => l.eq("itemId", itemId))
      .collect();
    for (const l of lots) await ctx.db.delete(l._id);

    const counts = await ctx.db
      .query("inventoryCounts")
      .withIndex("itemId", (c) => c.eq("itemId", itemId))
      .collect();
    for (const c of counts) await ctx.db.delete(c._id);

    // Photos du bien : suppression du document + du fichier Storage
    const photos = await ctx.db
      .query("itemPhotos")
      .withIndex("itemId", (p) => p.eq("itemId", itemId))
      .collect();
    for (const p of photos) {
      await ctx.storage.delete(p.storageId);
      await ctx.db.delete(p._id);
    }

    await ctx.db.delete(itemId);

    await logAudit(ctx, {
      user,
      actionType: "suppression",
      entityType: "items",
      entityId: itemId,
      details: `Suppression du bien ${item.reference} (${item.label})`,
      oldData: item,
    });
    return { ok: true };
  },
});

/**
 * MODIFICATION DES DATES D'ENTRÉE/SORTIE — ADMIN uniquement.
 * Journalisée dans audit_logs (old_data/new_data). La date de sortie ne peut
 * précéder la date d'entrée ; l'entrée ne peut être future.
 */
export const updateItemDates = mutation({
  args: {
    itemId: v.id("items"),
    enteredAt: v.number(), // timestamp ms
    exitedAt: v.optional(v.number()),
  },
  handler: async (ctx, { itemId, enteredAt, exitedAt }) => {
    const user = await requireAdmin(ctx); // 403 si agent

    const item = await ctx.db.get(itemId);
    if (!item) throw new Error("Bien introuvable");
    const now = Date.now();
    if (enteredAt > now) throw new Error("La date d'entrée ne peut pas être future");
    if (exitedAt !== undefined) {
      if (exitedAt > now) throw new Error("La date de sortie ne peut pas être future");
      if (exitedAt < enteredAt) {
        throw new Error("La date de sortie doit suivre la date d'entrée");
      }
    }

    const patch: { enteredAt: number; exitedAt?: number } = { enteredAt };
    if (exitedAt !== undefined) patch.exitedAt = exitedAt;
    await ctx.db.patch(itemId, patch);

    // Réaligne le mouvement d'entrée avec la date corrigée
    const movements = await ctx.db
      .query("movements")
      .withIndex("itemId", (m) => m.eq("itemId", itemId))
      .collect();
    const entryMove = movements.find((m) => m.type === "entree");
    if (entryMove) await ctx.db.patch(entryMove._id, { at: enteredAt });
    const exitMove = movements.find((m) => m.type === "sortie");
    if (exitMove && exitedAt !== undefined) {
      await ctx.db.patch(exitMove._id, { at: exitedAt, exitDate: exitedAt });
    }

    await logAudit(ctx, {
      user,
      actionType: "modification_dates",
      entityType: "items",
      entityId: itemId,
      details: `Dates modifiées pour ${item.reference} : entrée ${new Date(enteredAt).toISOString()}${exitedAt !== undefined ? `, sortie ${new Date(exitedAt).toISOString()}` : ""}`,
      oldData: { enteredAt: item.enteredAt, exitedAt: item.exitedAt },
      newData: { enteredAt, exitedAt },
    });
    return { ok: true };
  },
});

/**
 * MODIFICATION DE TOUTES LES INFORMATIONS D'UN BIEN — ADMIN uniquement.
 * La référence (clé QR du registre) et le statut (gérés par les flux
 * entrée/sortie) ne sont pas modifiables ici ; les dates ont leur mutation
 * dédiée `updateItemDates`. Journalisé dans audit_logs (old_data/new_data).
 * Un champ laissé vide est retiré du document (non renseigné).
 */
export const updateItem = mutation({
  args: {
    itemId: v.id("items"),
    label: v.string(),
    category: v.union(
      v.literal("automobile"),
      v.literal("moto"),
      v.literal("velo"),
      v.literal("electromenager"),
      v.literal("outil"),
      v.literal("autre"),
    ),
    ownerName: v.string(),
    plateNumber: v.optional(v.string()),
    brand: v.optional(v.string()),
    model: v.optional(v.string()),
    color: v.optional(v.string()),
    notes: v.optional(v.string()),
    ownerPhone: v.optional(v.string()),
    seizingAuthority: v.optional(v.string()),
    seizurePvNumber: v.optional(v.string()),
    locationId: v.optional(v.id("locations")),
  },
  handler: async (ctx, { itemId, label, ownerName, category, ...rest }) => {
    const user = await requireAdmin(ctx); // 403 si agent

    const item = await ctx.db.get(itemId);
    if (!item) throw new Error("Bien introuvable");
    if (!label.trim()) throw new Error("La désignation est obligatoire");
    if (!ownerName.trim()) {
      throw new Error("Le nom du propriétaire / détenteur est obligatoire");
    }

    // undefined retire le champ optionnel du document (champ non renseigné)
    const val = (s?: string) => {
      const trimmed = s?.trim();
      return trimmed ? trimmed : undefined;
    };
    const patch = {
      label: label.trim(),
      category,
      ownerName: ownerName.trim(),
      plateNumber: val(rest.plateNumber),
      brand: val(rest.brand),
      model: val(rest.model),
      color: val(rest.color),
      notes: val(rest.notes),
      ownerPhone: val(rest.ownerPhone),
      seizingAuthority: val(rest.seizingAuthority),
      seizurePvNumber: val(rest.seizurePvNumber),
      locationId: rest.locationId,
    };
    await ctx.db.patch(itemId, patch);

    await logAudit(ctx, {
      user,
      actionType: "modification",
      entityType: "items",
      entityId: itemId,
      details: `Informations du bien ${item.reference} modifiées`,
      oldData: item,
      newData: { ...item, ...patch },
    });
    return { ok: true };
  },
});

function makeReference(now: number): string {
  const year = new Date(now).getFullYear();
  return `BS-${year}-`;
}

/** Enregistre une ENTRÉE de bien saisi (création ou re-entrée après sortie). */
export const registerEntry = mutation({
  args: {
    label: v.string(),
    category: v.union(
      v.literal("automobile"),
      v.literal("moto"),
      v.literal("velo"),
      v.literal("electromenager"),
      v.literal("outil"),
      v.literal("autre"),
    ),
    ownerName: v.string(),
    plateNumber: v.optional(v.string()),
    seizingAuthority: v.optional(v.string()), // الجهة التي قامت بالحجز
    seizurePvNumber: v.optional(v.string()), // رقم محضر الحجز
    brand: v.optional(v.string()),
    model: v.optional(v.string()),
    color: v.optional(v.string()),
    notes: v.optional(v.string()),
    ownerPhone: v.optional(v.string()),
    locationId: v.optional(v.id("locations")),
    entryDate: v.optional(v.string()), // ISO yyyy-mm-dd — défaut : aujourd'hui (rétrodatation réservée ADMIN)
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const { entryDate, ...fields } = args;

    let entryTs = now;
    if (entryDate !== undefined) {
      const requested = new Date(`${entryDate}T12:00:00`).getTime();
      if (Number.isNaN(requested)) throw new Error("Date d'entrée invalide");
      if (requested > now + 24 * 60 * 60 * 1000) {
        throw new Error("La date d'entrée ne peut pas être dans le futur");
      }
      // Saisie du jour : tout utilisateur. Date antérieure : réservée à l'ADMIN.
      if (requested < now - 36 * 60 * 60 * 1000) {
        await requireAdmin(ctx);
      }
      entryTs = requested;
    }

    const count = (await ctx.db.query("items").collect()).length + 1;
    const reference = `${makeReference(now)}${String(count).padStart(4, "0")}`;

    const itemId = await ctx.db.insert("items", {
      ...fields,
      reference,
      status: "en_stock",
      enteredAt: entryTs,
    });
    await ctx.db.insert("movements", {
      itemId,
      type: "entree",
      at: entryTs,
      locationId: fields.locationId,
      note: "Entrée du bien saisi à la fourrière municipale",
    });
    return itemId;
  },
});

/** Enregistre une SORTIE (restitution, enlèvement, transfert...).
 *  La date de sortie, le n° de PV et le n° de reçu sont OBLIGATOIRES. */
export const registerExit = mutation({
  args: {
    itemId: v.id("items"),
    reason: exitReasonValidator,
    exitDate: v.string(), // format ISO (yyyy-mm-dd) — obligatoire
    pvNumber: v.string(), // obligatoire
    receiptNumber: v.string(), // obligatoire
    note: v.optional(v.string()),
  },
  handler: async (ctx, { itemId, reason, exitDate, pvNumber, receiptNumber, note }) => {
    const now = Date.now();
    const item = await ctx.db.get(itemId);
    if (!item) throw new Error("Bien introuvable");
    if (item.status === "sorti") {
      throw new Error("Ce bien saisi est déjà sorti de la fourrière");
    }
    if (!exitDate?.trim() || !pvNumber?.trim() || !receiptNumber?.trim()) {
      throw new Error(
        "Date, numéro de PV et numéro de reçu sont obligatoires pour une sortie",
      );
    }
    const exitTs = new Date(`${exitDate}T12:00:00`).getTime();
    if (Number.isNaN(exitTs)) throw new Error("Date de sortie invalide");
    if (exitTs > now + 24 * 60 * 60 * 1000) {
      throw new Error("La date de sortie ne peut pas être dans le futur");
    }
    // Date de sortie antérieure à aujourd'hui : réservée à l'ADMIN
    // (les agents saisissent la sortie du jour).
    if (exitTs < now - 36 * 60 * 60 * 1000) {
      await requireAdmin(ctx);
    }

    await ctx.db.patch(itemId, {
      status: "sorti",
      exitedAt: exitTs,
      exitReason: reason,
      exitPvNumber: pvNumber.trim(),
      exitReceiptNumber: receiptNumber.trim(),
      locationId: undefined,
    });
    await ctx.db.insert("movements", {
      itemId,
      type: "sortie",
      at: now,
      exitDate: exitTs,
      exitReason: reason,
      pvNumber: pvNumber.trim(),
      receiptNumber: receiptNumber.trim(),
      note,
    });
  },
});

/** Annule une opération de sortie (ADMIN) : supprime le mouvement de sortie
 *  et remet le bien en stock. Opération journalisée dans l'audit. */
export const cancelExit = mutation({
  args: { itemId: v.id("items") },
  handler: async (ctx, { itemId }) => {
    const admin = await requireAdmin(ctx); // 403 si agent

    const item = await ctx.db.get(itemId);
    if (!item) throw new Error("Bien introuvable");
    if (item.status !== "sorti") {
      throw new Error("Ce bien saisi n'est pas sorti de la fourrière");
    }

    // Supprime le(s) mouvement(s) de sortie lié(s) à ce séjour
    const movements = await ctx.db
      .query("movements")
      .withIndex("itemId", (m) => m.eq("itemId", itemId))
      .collect();
    for (const m of movements) {
      if (m.type === "sortie") await ctx.db.delete(m._id);
    }

    // Remet le bien en stock (l'emplacement sera à réaffecter)
    await ctx.db.patch(itemId, {
      status: "en_stock",
      exitedAt: undefined,
      exitReason: undefined,
      exitPvNumber: undefined,
      exitReceiptNumber: undefined,
    });

    await logAudit(ctx, {
      user: admin,
      actionType: "annulation_sortie",
      entityType: "items",
      entityId: itemId,
      details: `Sortie annulée pour ${item.reference} — bien remis en stock par ${admin.username ?? admin.name ?? "admin"}`,
      oldData: {
        status: item.status,
        exitedAt: item.exitedAt,
        exitReason: item.exitReason,
        exitPvNumber: item.exitPvNumber,
        exitReceiptNumber: item.exitReceiptNumber,
      },
      newData: { status: "en_stock" },
    });
    return { ok: true };
  },
});

/** Rapport : liste des mouvements (entree/sortie) avec filtres globaux ou par catégorie. */
export const getMovementsReport = query({
  args: {
    category: v.optional(
      v.union(
        v.literal("automobile"),
        v.literal("moto"),
        v.literal("velo"),
        v.literal("electromenager"),
        v.literal("outil"),
        v.literal("autre"),
      ),
    ),
    type: v.optional(v.union(v.literal("entree"), v.literal("sortie"))),
  },
  handler: async (ctx, { category, type }) => {
    const items = await ctx.db.query("items").collect();
    const byId = new Map(items.map((i) => [i._id, i]));
    const filteredItems = category
      ? items.filter((i) => i.category === category)
      : items;
    const allowed = new Set(filteredItems.map((i) => i._id));

    let movements = await ctx.db.query("movements").collect();
    movements = movements.filter((m) => allowed.has(m.itemId));
    if (type) movements = movements.filter((m) => m.type === type);
    movements.sort((a, b) => b.at - a.at);

    const locationIds = [
      ...new Set(filteredItems.map((i) => i.locationId).filter(Boolean)),
    ] as Array<string>;
    const locations = await Promise.all(
      locationIds.map((id) => ctx.db.get(id as Id<"locations">)),
    );
    const locMap = new Map(
      locations.map((l) => [l?._id, l ? `${l.code} — ${l.label}` : null]),
    );

    return movements.map((m) => {
      const item = byId.get(m.itemId);
      return {
        _id: m._id,
        type: m.type,
        at: m.at,
        exitDate: m.exitDate,
        exitReason: m.exitReason,
        pvNumber: m.pvNumber,
        receiptNumber: m.receiptNumber,
        note: m.note,
        itemReference: item?.reference ?? "—",
        itemLabel: item?.label ?? "—",
        itemCategory: item?.category,
        itemPlate: item?.plateNumber,
        ownerName: item?.ownerName,
        seizingAuthority: item?.seizingAuthority,
        seizurePvNumber: item?.seizurePvNumber,
        locationLabel:
          item?.locationId && locMap.has(item.locationId)
            ? locMap.get(item.locationId)
            : null,
      };
    });
  },
});

/**
 * Insertion en lot de biens importés depuis un fichier Excel (mapping
 * client → schéma `items`). Réservée à l'ADMIN (403 si agent) et
 * journalisée dans l'audit.
 */
export const insertBatch = mutation({
  args: {
    items: v.array(
      v.object({
        reference: v.string(),
        label: v.string(),
        category: v.union(
          v.literal("automobile"),
          v.literal("moto"),
          v.literal("velo"),
          v.literal("electromenager"),
          v.literal("outil"),
          v.literal("autre"),
        ),
        ownerName: v.string(),
        plateNumber: v.optional(v.string()),
        brand: v.optional(v.string()),
        model: v.optional(v.string()),
        color: v.optional(v.string()),
        notes: v.optional(v.string()),
        ownerPhone: v.optional(v.string()),
        seizingAuthority: v.optional(v.string()),
        seizurePvNumber: v.optional(v.string()),
        enteredAt: v.number(), // timestamp ms
        locationCode: v.optional(v.string()), // code magasin (tableau 3)
      }),
    ),
  },
  handler: async (ctx, { items }) => {
    const user = await requireAdmin(ctx); // 403 si agent

    if (items.length === 0) {
      throw new Error("Aucun bien à importer");
    }

    // Garde-fou : une date d'entrée ne peut pas être dans le futur.
    const now = Date.now();
    for (const item of items) {
      if (item.enteredAt > now) {
        throw new Error(`Date d'entrée future refusée pour « ${item.label} »`);
      }
    }

    // Résolution des emplacements : cache code → locationId, avec
    // création automatique des magasins manquants (tableau 3 du classeur).
    const locationCache = new Map<string, Id<"locations">>();
    const resolveLocation = async (
      code: string | undefined,
    ): Promise<Id<"locations"> | undefined> => {
      if (!code) return undefined;
      const normalized = code.trim().toUpperCase();
      const cached = locationCache.get(normalized);
      if (cached) return cached;
      const existing = await ctx.db
        .query("locations")
        .withIndex("code", (l) => l.eq("code", normalized))
        .first();
      if (existing) {
        locationCache.set(normalized, existing._id);
        return existing._id;
      }
      const newId = await ctx.db.insert("locations", {
        code: normalized,
        label: `Magasin ${normalized}`,
        zone: "import",
      });
      locationCache.set(normalized, newId);
      return newId;
    };

    const ids: Array<Id<"items">> = [];
    for (const item of items) {
      const { locationCode, ...fields } = item;
      const locationId = await resolveLocation(locationCode);
      const itemId = await ctx.db.insert("items", {
        ...fields,
        locationId,
        status: "en_stock",
      });
      ids.push(itemId);
      await ctx.db.insert("movements", {
        itemId,
        type: "entree",
        at: item.enteredAt,
        locationId,
        note: "Import Excel",
      });
    }

    await logAudit(ctx, {
      user,
      actionType: "import_excel",
      entityType: "items",
      details: `Import Excel de ${items.length} bien(s)`,
      newData: { count: items.length, references: items.map((i) => i.reference) },
    });
    return { ok: true, inserted: ids.length };
  },
});

/** Inventaire : biens actuellement en stock, éventuellement par catégorie, avec emplacement. */
export const getInventory = query({
  args: {
    category: v.optional(
      v.union(
        v.literal("automobile"),
        v.literal("moto"),
        v.literal("velo"),
        v.literal("electromenager"),
        v.literal("outil"),
        v.literal("autre"),
      ),
    ),
  },
  handler: async (ctx, { category }) => {
    const items = await ctx.db
      .query("items")
      .withIndex("status", (i) => i.eq("status", "en_stock"))
      .collect();
    const filtered = category
      ? items.filter((i) => i.category === category)
      : items;
    filtered.sort((a, b) => a.reference.localeCompare(b.reference));

    const locationIds = [
      ...new Set(filtered.map((i) => i.locationId).filter(Boolean)),
    ] as Array<string>;
    const locations = await Promise.all(
      locationIds.map((id) => ctx.db.get(id as Id<"locations">)),
    );
    const locMap = new Map(
      locations.map((l) => [l?._id, l ? `${l.code} — ${l.label}` : null]),
    );

    return filtered.map((i) => ({
      _id: i._id,
      reference: i.reference,
      label: i.label,
      category: i.category,
      plateNumber: i.plateNumber,
      brand: i.brand,
      model: i.model,
      color: i.color,
      ownerName: i.ownerName,
      ownerPhone: i.ownerPhone,
      seizingAuthority: i.seizingAuthority,
      seizurePvNumber: i.seizurePvNumber,
      notes: i.notes,
      enteredAt: i.enteredAt,
      locationLabel: i.locationId ? locMap.get(i.locationId) ?? null : null,
    }));
  },
});

/** Remet un bien sorti en stock (nouvelle entrée). */
export const reenterItem = mutation({
  args: {
    itemId: v.id("items"),
    locationId: v.optional(v.id("locations")),
    entryDate: v.optional(v.string()), // ISO yyyy-mm-dd — défaut : aujourd'hui (rétrodatation réservée ADMIN)
  },
  handler: async (ctx, { itemId, locationId, entryDate }) => {
    const now = Date.now();

    let entryTs = now;
    if (entryDate !== undefined) {
      const requested = new Date(`${entryDate}T12:00:00`).getTime();
      if (Number.isNaN(requested)) throw new Error("Date d'entrée invalide");
      if (requested > now + 24 * 60 * 60 * 1000) {
        throw new Error("La date d'entrée ne peut pas être dans le futur");
      }
      if (requested < now - 36 * 60 * 60 * 1000) {
        await requireAdmin(ctx);
      }
      entryTs = requested;
    }

    const item = await ctx.db.get(itemId);
    if (!item) throw new Error("Bien introuvable");
    if (item.status === "en_stock") {
      throw new Error("Ce bien saisi est déjà à la fourrière");
    }
    await ctx.db.patch(itemId, {
      status: "en_stock",
      enteredAt: entryTs,
      exitedAt: undefined,
      exitReason: undefined,
      locationId,
    });
    await ctx.db.insert("movements", {
      itemId,
      type: "entree",
      at: entryTs,
      locationId,
      note: "Ré-entrée du bien saisi à la fourrière",
    });
  },
});
