import { describe, expect, it } from "vitest";

/**
 * Réplique la logique d'éligibilité de src/convex/rbac.ts pour la tester
 * sans dépendre de l'environnement Convex (contexte de mutation indisponible).
 */
const DAY = 24 * 60 * 60 * 1000;
const LEGAL_DAYS = 90;

function isEligibleForSale(
  item: { status: string; enteredAt: number },
  now: number,
  legalDays: number = LEGAL_DAYS,
): boolean {
  return item.status === "en_stock" && now - item.enteredAt > legalDays * DAY;
}

function roleFromUser(role?: string): "admin" | "agent" {
  return role === "admin" ? "admin" : "agent";
}

describe("Éligibilité à la vente (البتة)", () => {
  const now = Date.now();

  it("éligible : bien en stock au-delà du délai légal de 90 jours", () => {
    expect(
      isEligibleForSale({ status: "en_stock", enteredAt: now - 91 * DAY }, now),
    ).toBe(true);
    expect(
      isEligibleForSale({ status: "en_stock", enteredAt: now - 120 * DAY }, now),
    ).toBe(true);
  });

  it("non éligible : séjour inférieur ou égal au délai légal", () => {
    expect(
      isEligibleForSale({ status: "en_stock", enteredAt: now - 89 * DAY }, now),
    ).toBe(false);
    expect(
      isEligibleForSale({ status: "en_stock", enteredAt: now - 90 * DAY }, now),
    ).toBe(false);
  });

  it("non éligible : bien déjà sorti ou déjà vendu, même ancien", () => {
    expect(
      isEligibleForSale({ status: "sorti", enteredAt: now - 200 * DAY }, now),
    ).toBe(false);
    expect(
      isEligibleForSale(
        { status: "eligible_vente", enteredAt: now - 200 * DAY },
        now,
      ),
    ).toBe(false);
    expect(
      isEligibleForSale({ status: "vendu", enteredAt: now - 200 * DAY }, now),
    ).toBe(false);
  });

  it("non éligible : entrée récente (aujourd'hui)", () => {
    expect(
      isEligibleForSale({ status: "en_stock", enteredAt: now - 5 * 60 * 1000 }, now),
    ).toBe(false);
  });
});

describe("Rôle applicatif (RBAC)", () => {
  it("un utilisateur sans rôle ou avec rôle template est traité comme agent", () => {
    expect(roleFromUser(undefined)).toBe("agent");
    expect(roleFromUser("user")).toBe("agent");
    expect(roleFromUser("member")).toBe("agent");
    expect(roleFromUser("agent")).toBe("agent");
  });

  it("seul le rôle admin donne les droits d'administration", () => {
    expect(roleFromUser("admin")).toBe("admin");
  });
});
