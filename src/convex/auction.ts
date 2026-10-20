import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin, requireUser, logAudit } from "./rbac";
import type { Id } from "./_generated/dataModel";

const LEGAL_DAYS = 90; // délai légal de garde en fourrière

function pad(n: number, w = 3): string {
  return String(n).padStart(w, "0");
}

// ============================================================
// A. ÉLIGIBILITÉ DES BIENS À LA VENTE (البتة)
// ============================================================

/** Liste les biens "en fourrière" dont le délai légal est dépassé (lecture : tous). */
export const listSaleCandidates = query({
  args: { legalDays: v.optional(v.number()) },
  handler: async (ctx, { legalDays }) => {
    await requireUser(ctx);
    const days = legalDays ?? LEGAL_DAYS;
    const items = await ctx.db
      .query("items")
      .withIndex("status", (i) => i.eq("status", "en_stock"))
      .collect();
    const threshold = Date.now() - days * 24 * 60 * 60 * 1000;
    return items
      .filter((i) => i.enteredAt < threshold)
      .sort((a, b) => a.enteredAt - b.enteredAt)
      .map((i) => ({ ...i, daysInPark: Math.floor((Date.now() - i.enteredAt) / (24 * 60 * 60 * 1000)) }));
  },
});

/** Liste les biens validés "éligibles à la vente" et pas encore vendus (export expert / commissaire-priseur). */
export const listEligibleItems = query({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    const items = await ctx.db
      .query("items")
      .withIndex("status", (i) => i.eq("status", "eligible_vente"))
      .collect();
    items.sort((a, b) => a.reference.localeCompare(b.reference));
    return items;
  },
});

/** Validation administrative : "En fourrière" → "Éligible à la vente" (ADMIN uniquement). */
export const approveForSale = mutation({
  args: { itemId: v.id("items") },
  handler: async (ctx, { itemId }) => {
    const user = await requireAdmin(ctx); // 403 si agent

    const item = await ctx.db.get(itemId);
    if (!item) throw new Error("Bien introuvable");
    if (item.status !== "en_stock") {
      throw new Error(
        "Seul un bien en fourrière (en stock) peut être déclaré éligible à la vente",
      );
    }
    const threshold = Date.now() - LEGAL_DAYS * 24 * 60 * 60 * 1000;
    if (item.enteredAt >= threshold) {
      throw new Error(
        `Délai légal non dépassé : ${LEGAL_DAYS} jours de garde minimum requis`,
      );
    }

    await ctx.db.patch(itemId, {
      status: "eligible_vente",
      saleEligibleAt: Date.now(),
      legalDays: LEGAL_DAYS,
    });
    await logAudit(ctx, {
      user,
      actionType: "validation_vente",
      entityType: "items",
      entityId: itemId,
      details: `Bien ${item.reference} déclaré éligible à la vente (البتة)`,
      oldData: { status: item.status },
      newData: { status: "eligible_vente" },
    });
    return { ok: true };
  },
});

// ============================================================
// B. SESSIONS DE VENTE
// ============================================================

/** Liste des sessions d'enchères (lecture : tous les rôles). */
export const listSessions = query({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    const sessions = await ctx.db.query("auctionSessions").collect();
    sessions.sort((a, b) => b.saleDate - a.saleDate);
    const lots = await ctx.db.query("auctionLots").collect();
    return sessions.map((s) => {
      const sessionLots = lots.filter((l) => l.sessionId === s._id);
      return {
        ...s,
        lotsCount: sessionLots.length,
        adjugedCount: sessionLots.filter((l) => l.status === "adjuge").length,
        totalStarting: sessionLots.reduce((acc, l) => acc + l.startingPrice, 0),
        totalSale: sessionLots.reduce(
          (acc, l) => acc + (l.salePrice ?? 0),
          0,
        ),
      };
    });
  },
});

/** Détail d'une session avec ses lots (lecture : tous les rôles). */
export const getSession = query({
  args: { sessionId: v.id("auctionSessions") },
  handler: async (ctx, { sessionId }) => {
    await requireUser(ctx);
    const session = await ctx.db.get(sessionId);
    if (!session) return null;
    const lots = await ctx.db
      .query("auctionLots")
      .withIndex("sessionId", (l) => l.eq("sessionId", sessionId))
      .collect();
    lots.sort((a, b) => a.lotNumber - b.lotNumber);

    const itemIds = [...new Set(lots.map((l) => l.itemId))] as Array<string>;
    const items = await Promise.all(
      itemIds.map((id) => ctx.db.get(id as Id<"items">)),
    );
    const itemMap = new Map(items.map((i) => (i ? [i._id, i] : null)).filter(Boolean) as Array<[Id<"items">, NonNullable<typeof items[number]>]>);

    const bidderIds = [
      ...new Set(lots.map((l) => l.bidderId).filter(Boolean)),
    ] as Array<string>;
    const bidders = await Promise.all(
      bidderIds.map((id) => ctx.db.get(id as Id<"bidders">)),
    );
    const bidderMap = new Map(
      bidders.map((b) => (b ? [b._id, b] : null)).filter(Boolean) as Array<
        [Id<"bidders">, NonNullable<typeof bidders[number]>]
      >,
    );

    return {
      session,
      lots: lots.map((l) => ({
        ...l,
        item: itemMap.get(l.itemId)
          ? {
              reference: itemMap.get(l.itemId)!.reference,
              label: itemMap.get(l.itemId)!.label,
              plateNumber: itemMap.get(l.itemId)!.plateNumber,
              brand: itemMap.get(l.itemId)!.brand,
              model: itemMap.get(l.itemId)!.model,
              category: itemMap.get(l.itemId)!.category,
              color: itemMap.get(l.itemId)!.color,
              ownerName: itemMap.get(l.itemId)!.ownerName,
              ownerPhone: itemMap.get(l.itemId)!.ownerPhone,
              seizingAuthority: itemMap.get(l.itemId)!.seizingAuthority,
              seizurePvNumber: itemMap.get(l.itemId)!.seizurePvNumber,
              notes: itemMap.get(l.itemId)!.notes,
              enteredAt: itemMap.get(l.itemId)!.enteredAt,
              status: itemMap.get(l.itemId)!.status,
            }
          : null,
        bidder: l.bidderId ? bidderMap.get(l.bidderId) ?? null : null,
      })),
    };
  },
});

/** Crée une session de vente (ADMIN uniquement). */
export const createSession = mutation({
  args: {
    referencePv: v.string(), // référence du PV / arrêté municipal
    saleDate: v.string(), // ISO datetime local (yyyy-mm-ddThh:mm)
    location: v.string(),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, { referencePv, saleDate, location, notes }) => {
    const user = await requireAdmin(ctx); // 403 si agent
    if (!referencePv.trim() || !saleDate || !location.trim()) {
      throw new Error("Date, lieu et référence du PV sont obligatoires");
    }
    const ts = new Date(saleDate).getTime();
    if (Number.isNaN(ts)) throw new Error("Date de vente invalide");

    const count = (await ctx.db.query("auctionSessions").collect()).length + 1;
    const year = new Date(ts).getFullYear();
    const reference = `ENCH-${year}-${pad(count)}`;

    const sessionId = await ctx.db.insert("auctionSessions", {
      reference,
      referencePv: referencePv.trim(),
      saleDate: ts,
      location: location.trim(),
      status: "planifiee",
      notes,
      createdBy: user.name ?? user.email ?? undefined,
      createdAt: Date.now(),
    });
    await logAudit(ctx, {
      user,
      actionType: "creation_session",
      entityType: "auctionSessions",
      entityId: sessionId,
      details: `Session ${reference} créée (PV ${referencePv})`,
      newData: { reference, referencePv, saleDate: ts, location },
    });
    return sessionId;
  },
});

/** Associe un lot (bien éligible) à une session avec sa mise à prix (ADMIN uniquement). */
export const addLot = mutation({
  args: {
    sessionId: v.id("auctionSessions"),
    itemId: v.id("items"),
    startingPrice: v.number(),
  },
  handler: async (ctx, { sessionId, itemId, startingPrice }) => {
    const user = await requireAdmin(ctx); // 403 si agent
    if (!Number.isFinite(startingPrice) || startingPrice < 0) {
      throw new Error("Mise à prix invalide");
    }
    const session = await ctx.db.get(sessionId);
    if (!session) throw new Error("Session introuvable");
    if (session.status !== "planifiee") {
      throw new Error(
        "Impossible d'ajouter des lots : la session n'est plus planifiée",
      );
    }
    const item = await ctx.db.get(itemId);
    if (!item) throw new Error("Bien introuvable");
    if (item.status !== "eligible_vente") {
      throw new Error(
        "Le bien doit être validé « Éligible à la vente » avant d'être mis aux enchères",
      );
    }
    const existing = await ctx.db
      .query("auctionLots")
      .withIndex("itemId", (l) => l.eq("itemId", itemId))
      .collect();
    if (existing.length > 0) {
      throw new Error("Ce bien est déjà associé à un lot de vente");
    }
    const sessionLots = await ctx.db
      .query("auctionLots")
      .withIndex("sessionId", (l) => l.eq("sessionId", sessionId))
      .collect();

    const lotId = await ctx.db.insert("auctionLots", {
      sessionId,
      itemId,
      lotNumber: sessionLots.length + 1,
      startingPrice,
      status: "en_vente",
    });
    await logAudit(ctx, {
      user,
      actionType: "ajout_lot",
      entityType: "auctionLots",
      entityId: lotId,
      details: `Lot ${sessionLots.length + 1} (bien ${item.reference}) ajouté à ${session.reference}`,
      newData: { startingPrice, itemId },
    });
    return lotId;
  },
});

/** Retire un lot d'une session planifiée (ADMIN uniquement). */
export const removeLot = mutation({
  args: { lotId: v.id("auctionLots") },
  handler: async (ctx, { lotId }) => {
    const user = await requireAdmin(ctx); // 403 si agent
    const lot = await ctx.db.get(lotId);
    if (!lot) throw new Error("Lot introuvable");
    const session = await ctx.db.get(lot.sessionId);
    if (session && session.status !== "planifiee") {
      throw new Error("Impossible de retirer un lot : session déjà lancée");
    }
    await ctx.db.delete(lotId);
    await logAudit(ctx, {
      user,
      actionType: "suppression",
      entityType: "auctionLots",
      entityId: lotId,
      details: `Lot ${lot.lotNumber} retiré de la session`,
      oldData: lot,
    });
    return { ok: true };
  },
});

/** Change le statut d'une session (ADMIN uniquement). */
export const setSessionStatus = mutation({
  args: {
    sessionId: v.id("auctionSessions"),
    status: v.union(
      v.literal("planifiee"),
      v.literal("en_cours"),
      v.literal("cloturee"),
    ),
  },
  handler: async (ctx, { sessionId, status }) => {
    const user = await requireAdmin(ctx); // 403 si agent
    const session = await ctx.db.get(sessionId);
    if (!session) throw new Error("Session introuvable");
    await ctx.db.patch(sessionId, { status });
    await logAudit(ctx, {
      user,
      actionType: "validation_vente",
      entityType: "auctionSessions",
      entityId: sessionId,
      details: `Session ${session.reference} : statut → ${status}`,
      oldData: { status: session.status },
      newData: { status },
    });
    return { ok: true };
  },
});

// ============================================================
// C. ADJUDICATAIRES & RÉSULTATS
// ============================================================

/** Liste des adjudicataires (lecture : tous les rôles). */
export const listBidders = query({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    const bidders = await ctx.db.query("bidders").collect();
    bidders.sort((a, b) => a.fullName.localeCompare(b.fullName));
    return bidders;
  },
});

/**
 * Enregistre le résultat d'un lot le jour de la vente (ADMIN uniquement).
 * - adjudué : prix final + adjudicataire (créé/réutilisé par CIN)
 * - invendu / retiré : sans adjudicataire
 */
export const recordLotResult = mutation({
  args: {
    lotId: v.id("auctionLots"),
    outcome: v.union(
      v.literal("adjuge"),
      v.literal("invendu"),
      v.literal("retire"),
    ),
    salePrice: v.optional(v.number()),
    bidderFullName: v.optional(v.string()),
    bidderCin: v.optional(v.string()),
    bidderPhone: v.optional(v.string()),
    bidderAddress: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { lotId, outcome, salePrice, bidderFullName, bidderCin, bidderPhone, bidderAddress },
  ) => {
    const user = await requireAdmin(ctx); // 403 si agent
    const lot = await ctx.db.get(lotId);
    if (!lot) throw new Error("Lot introuvable");
    const session = await ctx.db.get(lot.sessionId);
    if (!session) throw new Error("Session introuvable");
    if (session.status === "cloturee") {
      throw new Error("Session clôturée : résultats verrouillés");
    }

    if (outcome === "adjuge") {
      if (salePrice === undefined || salePrice <= 0) {
        throw new Error("Le prix d'adjudication est obligatoire pour un lot adjudiqué");
      }
      if (!bidderFullName?.trim() || !bidderCin?.trim()) {
        throw new Error("Nom et CIN/Passeport de l'adjudicataire obligatoires");
      }
      // Réutilise l'adjudicataire existant par CIN, sinon le crée
      const cinNorm = bidderCin.trim().toUpperCase();
      const existing = await ctx.db
        .query("bidders")
        .withIndex("cin", (b) => b.eq("cin", cinNorm))
        .collect();
      let bidderId: Id<"bidders">;
      if (existing.length > 0) {
        bidderId = existing[0]._id;
        await ctx.db.patch(bidderId, {
          fullName: bidderFullName.trim(),
          phone: bidderPhone?.trim() || existing[0].phone,
          address: bidderAddress?.trim() || existing[0].address,
        });
      } else {
        bidderId = await ctx.db.insert("bidders", {
          fullName: bidderFullName.trim(),
          cin: cinNorm,
          phone: bidderPhone?.trim(),
          address: bidderAddress?.trim(),
          createdAt: Date.now(),
        });
      }

      await ctx.db.patch(lotId, {
        status: "adjuge",
        salePrice,
        bidderId,
        resultRecordedAt: Date.now(),
      });
      await logAudit(ctx, {
        user,
        actionType: "validation_vente",
        entityType: "auctionLots",
        entityId: lotId,
        details: `Lot ${lot.lotNumber} adjudiqué au prix de ${salePrice} (CIN ${cinNorm})`,
        oldData: { status: lot.status },
        newData: { status: "adjuge", salePrice, bidderId },
      });
      return { ok: true };
    }

    // invendu / retiré
    await ctx.db.patch(lotId, {
      status: outcome,
      salePrice: undefined,
      bidderId: undefined,
      resultRecordedAt: Date.now(),
    });
    await logAudit(ctx, {
      user,
      actionType: "validation_vente",
      entityType: "auctionLots",
      entityId: lotId,
      details: `Lot ${lot.lotNumber} : ${outcome}`,
      oldData: { status: lot.status },
      newData: { status: outcome },
    });
    return { ok: true };
  },
});

/** Justifie le paiement d'un lot adjudgé → débloque le bon de sortie (ADMIN uniquement). */
export const justifyPayment = mutation({
  args: { lotId: v.id("auctionLots") },
  handler: async (ctx, { lotId }) => {
    const user = await requireAdmin(ctx); // 403 si agent
    const lot = await ctx.db.get(lotId);
    if (!lot) throw new Error("Lot introuvable");
    if (lot.status !== "adjuge") {
      throw new Error("Seul un lot adjudgé peut être encaissé");
    }
    await ctx.db.patch(lotId, { paymentJustified: true });
    await logAudit(ctx, {
      user,
      actionType: "validation_paiement",
      entityType: "auctionLots",
      entityId: lotId,
      details: `Paiement justifié pour le lot ${lot.lotNumber} (bon de sortie débloqué)`,
      newData: { paymentJustified: true },
    });
    return { ok: true };
  },
});

/**
 * Sortie de fourrière après adjudication + paiement justifié (ADMIN uniquement).
 * Passe le bien en "vendu" (مباع بالبتة) et le retire du stock.
 */
export const releaseSoldItem = mutation({
  args: { lotId: v.id("auctionLots") },
  handler: async (ctx, { lotId }) => {
    const user = await requireAdmin(ctx); // 403 si agent
    const lot = await ctx.db.get(lotId);
    if (!lot) throw new Error("Lot introuvable");
    if (lot.status !== "adjuge" || !lot.bidderId) {
      throw new Error("Lot non adjudgé");
    }
    if (!lot.paymentJustified) {
      throw new Error(
        "Le paiement doit être justifié avant la délivrance du bon de sortie",
      );
    }
    const item = await ctx.db.get(lot.itemId);
    if (!item) throw new Error("Bien introuvable");
    const now = Date.now();

    await ctx.db.patch(lot.itemId, {
      status: "vendu",
      exitedAt: now,
      exitReason: "autre",
      exitPvNumber: `ADJ-${item.reference}`,
      locationId: undefined,
    });
    await ctx.db.patch(lotId, { releasedAt: now });
    await ctx.db.insert("movements", {
      itemId: lot.itemId,
      type: "sortie",
      at: now,
      exitDate: now,
      exitReason: "autre",
      pvNumber: `ADJ-${item.reference}`,
      note: "Sortie après adjudication (البتة)",
    });
    await logAudit(ctx, {
      user,
      actionType: "sortie_vente",
      entityType: "items",
      entityId: lot.itemId,
      details: `Bien ${item.reference} vendu par adjudication — bon de sortie émis`,
      oldData: { status: item.status },
      newData: { status: "vendu" },
    });
    return { ok: true };
  },
});

// ============================================================
// DOCUMENTS : PV d'adjudication & bon de sortie
// ============================================================

/** Données du PV d'adjudication d'une session (généré côté client, impression). */
export const getAuctionPv = query({
  args: { sessionId: v.id("auctionSessions") },
  handler: async (ctx, { sessionId }) => {
    await requireUser(ctx);
    const session = await ctx.db.get(sessionId);
    if (!session) return null;
    const lots = await ctx.db
      .query("auctionLots")
      .withIndex("sessionId", (l) => l.eq("sessionId", sessionId))
      .collect();
    lots.sort((a, b) => a.lotNumber - b.lotNumber);
    const itemIds = [...new Set(lots.map((l) => l.itemId))] as Array<string>;
    const items = await Promise.all(
      itemIds.map((id) => ctx.db.get(id as Id<"items">)),
    );
    const itemMap = new Map(
      items.filter(Boolean).map((i) => [i!._id, i!]),
    );
    const bidderIds = [
      ...new Set(lots.map((l) => l.bidderId).filter(Boolean)),
    ] as Array<string>;
    const bidders = await Promise.all(
      bidderIds.map((id) => ctx.db.get(id as Id<"bidders">)),
    );
    const bidderMap = new Map(
      bidders.filter(Boolean).map((b) => [b!._id, b!]),
    );
    return {
      session,
      lots: lots.map((l) => ({
        lotNumber: l.lotNumber,
        startingPrice: l.startingPrice,
        salePrice: l.salePrice,
        status: l.status,
        bidder: l.bidderId ? bidderMap.get(l.bidderId) ?? null : null,
        item: itemMap.get(l.itemId) ?? null,
      })),
    };
  },
});

// ============================================================
// JOURNAL D'AUDIT (lecture admin ; les agents n'y ont pas accès)
// ============================================================

export const listAuditLogs = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    await requireAdmin(ctx); // 403 si agent
    const logs = await ctx.db
      .query("auditLogs")
      .withIndex("timestamp")
      .order("desc")
      .take(limit ?? 100);
    return logs;
  },
});
