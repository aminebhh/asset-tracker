import { describe, expect, it } from "vitest";
import { translations, type TranslationKey } from "@/i18n/translations";

function keysOf(obj: Record<string, string>): string[] {
  return Object.keys(obj).sort();
}

describe("Traductions FR/AR", () => {
  it("couvrent exactement les mêmes clés", () => {
    expect(keysOf(translations.ar)).toEqual(keysOf(translations.fr));
  });

  it("n'ont aucune valeur vide", () => {
    for (const lang of ["fr", "ar"] as const) {
      for (const [key, value] of Object.entries(translations[lang])) {
        expect(value.trim(), `${lang}:${key} est vide`).not.toBe("");
      }
    }
  });

  it("exposent les clés métier des nouveaux modules", () => {
    const required: TranslationKey[] = [
      "navAuction",
      "navInventory",
      "navAudit",
      "auctionEligible",
      "auctionSold",
      "roleAdmin",
      "roleAgent",
    ];
    for (const key of required) {
      expect(translations.fr[key], `fr:${key} manquant`).toBeTruthy();
      expect(translations.ar[key], `ar:${key} manquant`).toBeTruthy();
    }
  });
});
