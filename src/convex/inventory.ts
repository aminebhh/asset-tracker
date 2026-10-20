import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin, requireUser, logAudit } from "./rbac";
import type { Id } from "./_generated/dataModel";

/** Campagne d'inventaire active (s'il y en a une). */
export const getActiveCampaign = query({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    const open = await ctx.db
      .query("inventoryCampaigns")
      .withIndex("status", (s) => s.eq("status", "ouverte"))
      .collect();
    return open[0] ?? null;
  },
});

/** Historique des campagnes (lecture : tous les rôles). */
export const listCampaigns = query({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    const campaigns = await ctx.db.query("inventoryCampaigns").collect();
    campaigns.sort((a, b) => b.startedAt - a.startedAt);
    return campaigns;
  },
});

/**
 * Ouvre une campagne d'inventaire : snapshot de tous les biens attendus
 * physiquement (en stock / éligibles). ADMIN uniquement.
 */
export const openCampaign = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireAdmin(ctx); // 403 si agent
    const open = await ctx.db
      .query("inventoryCampaigns")
      .withIndex("status", (s) => s.eq("status", "ouverte"))
      .collect();
    if (open.length > 0) {
      throw new Error("Une campagne d'inventaire est déjà ouverte");
    }
    const count = (await ctx.db.query("inventoryCampaigns").collect()).length + 1;
    const year = new Date().getFullYear();
    const reference = `INV-${year}-${String(count).padStart(3, "0")}`;

    const campaignId = await ctx.db.insert("inventoryCampaigns", {
      reference,
      startedAt: Date.now(),
      status: "ouverte",
      openedBy: user.name ?? user.email ?? undefined,
    });

    // Snapshot : tous les biens saisis attendus physiquement à la fourrière
    const items = await ctx.db.query("items").collect();
    const expected = items.filter(
      (i) => i.status === "en_stock" || i.status === "eligible_vente",
    );
    for (const item of expected) {
      await ctx.db.insert("inventoryCounts", {
        campaignId,
        itemId: item._id,
        expected: true,
      });
    }
    await logAudit(ctx, {
      user,
      actionType: "ouverture_inventaire",
      entityType: "inventoryCampaigns",
      entityId: campaignId,
      details: `Campagne ${reference} ouverte (${expected.length} biens attendus)`,
      newData: { reference, expectedCount: expected.length },
    });
    return campaignId;
  },
});

/** Lignes de comptage d'une campagne avec les infos des biens (lecture : tous). */
export const getCampaignCounts = query({
  args: { campaignId: v.id("inventoryCampaigns") },
  handler: async (ctx, { campaignId }) => {
    await requireUser(ctx);
    const counts = await ctx.db
      .query("inventoryCounts")
      .withIndex("campaignId", (c) => c.eq("campaignId", campaignId))
      .collect();
    const itemIds = [...new Set(counts.map((c) => c.itemId))] as Array<string>;
    const items = await Promise.all(
      itemIds.map((id) => ctx.db.get(id as Id<"items">)),
    );
    const itemMap = new Map(
      items.filter((i): i is NonNullable<typeof i> => i !== null).map((i) => [i._id, i]),
    );
    // Même ordre de catégories que les états : automobile → moto → vélo →
    // électroménager → outil → autre, puis par référence.
    const categoryOrder: Record<string, number> = {
      automobile: 0,
      moto: 1,
      velo: 2,
      electromenager: 3,
      outil: 4,
      autre: 5,
    };
    return counts
      .map((c) => {
        const item = itemMap.get(c.itemId);
        return {
          _id: c._id,
          itemId: c.itemId,
          expected: c.expected,
          found: c.found,
          countedBy: c.countedBy,
          countedAt: c.countedAt,
          adjusted: c.adjusted,
          reference: item?.reference ?? "?",
          label: item?.label ?? "Bien supprimé",
          category: item?.category,
          plateNumber: item?.plateNumber,
          brand: item?.brand,
          model: item?.model,
          color: item?.color,
          ownerName: item?.ownerName,
          ownerPhone: item?.ownerPhone,
          seizingAuthority: item?.seizingAuthority,
          seizurePvNumber: item?.seizurePvNumber,
          notes: item?.notes,
          enteredAt: item?.enteredAt,
          locationId: item?.locationId,
          itemStatus: item?.status,
        };
      })
      .sort(
        (a, b) =>
          (categoryOrder[a.category ?? "autre"] ?? 99) -
            (categoryOrder[b.category ?? "autre"] ?? 99) ||
          a.reference.localeCompare(b.reference),
      );
  },
});

/** Enregistre le comptage physique d'un bien (présent / absent) — agent ou admin. */
export const recordCount = mutation({
  args: {
    campaignId: v.id("inventoryCampaigns"),
    itemId: v.id("items"),
    found: v.boolean(),
  },
  handler: async (ctx, { campaignId, itemId, found }) => {
    const user = await requireUser(ctx);
    const campaign = await ctx.db.get(campaignId);
    if (!campaign) throw new Error("Campagne introuvable");
    if (campaign.status !== "ouverte") {
      throw new Error("Campagne clôturée : comptage verrouillé");
    }
    const counts = await ctx.db
      .query("inventoryCounts")
      .withIndex("campaignId", (c) => c.eq("campaignId", campaignId))
      .collect();
    const line = counts.find((c) => c.itemId === itemId);
    if (!line) throw new Error("Bien hors périmètre de cette campagne");

    await ctx.db.patch(line._id, {
      found,
      countedBy: user.name ?? user.email ?? undefined,
      countedAt: Date.now(),
    });
    return { ok: true };
  },
});

/** Statistiques d'une campagne (comptés, présents, absents, écarts). */
export const getCampaignStats = query({
  args: { campaignId: v.id("inventoryCampaigns") },
  handler: async (ctx, { campaignId }) => {
    await requireUser(ctx);
    const counts = await ctx.db
      .query("inventoryCounts")
      .withIndex("campaignId", (c) => c.eq("campaignId", campaignId))
      .collect();
    const counted = counts.filter((c) => c.found !== undefined);
    return {
      total: counts.length,
      counted: counted.length,
      present: counted.filter((c) => c.found === true).length,
      missing: counted.filter((c) => c.found === false).length,
      remaining: counts.length - counted.length,
    };
  },
});

/**
 * Clôture la campagne et valide les écarts : les biens non retrouvés passent
 * "sorti" (motif autre) avec trace en mouvement. ADMIN uniquement.
 */
export const closeCampaign = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireAdmin(ctx); // 403 si agent
    const open = await ctx.db
      .query("inventoryCampaigns")
      .withIndex("status", (s) => s.eq("status", "ouverte"))
      .collect();
    const campaign = open[0];
    if (!campaign) throw new Error("Aucune campagne ouverte");

    const counts = await ctx.db
      .query("inventoryCounts")
      .withIndex("campaignId", (c) => c.eq("campaignId", campaign._id))
      .collect();
    const uncounted = counts.filter((c) => c.found === undefined);
    if (uncounted.length > 0) {
      throw new Error(
        `Comptage incomplet : ${uncounted.length} bien(s) restant(s) à vérifier`,
      );
    }

    const missing = counts.filter((c) => c.found === false);
    const now = Date.now();
    for (const line of missing) {
      const item = await ctx.db.get(line.itemId);
      if (!item) continue;
      if (item.status === "en_stock" || item.status === "eligible_vente") {
        await ctx.db.patch(line.itemId, {
          status: "sorti",
          exitedAt: now,
          exitReason: "autre",
        });
        await ctx.db.insert("movements", {
          itemId: line.itemId,
          type: "sortie",
          at: now,
          exitReason: "autre",
          note: `Écart d'inventaire (${campaign.reference}) : bien non retrouvé`,
        });
      }
      await ctx.db.patch(line._id, { adjusted: true });
    }

    await ctx.db.patch(campaign._id, {
      status: "cloturee",
      closedAt: now,
      closedBy: user.name ?? user.email ?? undefined,
    });
    await logAudit(ctx, {
      user,
      actionType: "ajustement_inventaire",
      entityType: "inventoryCampaigns",
      entityId: campaign._id,
      details: `Campagne ${campaign.reference} clôturée : ${missing.length} écart(s) ajusté(s)`,
      newData: { missing: missing.length },
    });
    return { ok: true, missing: missing.length };
  },
});
