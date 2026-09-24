import { describe, expect, it } from "vitest";
import {
  cleanCell,
  inferCategory,
  mapRowsToItems,
  matchHeader,
  parseExcelDate,
} from "@/lib/excel-import";

describe("matchHeader — entêtes arabes et français", () => {
  it("reconnaît les entêtes arabes", () => {
    expect(matchHeader("رقم التسجيل")).toBe("reference");
    expect(matchHeader("نوع المحجوز")).toBe("label");
    expect(matchHeader("صاحب المحجوز")).toBe("ownerName");
    expect(matchHeader("تاريخ الحجز")).toBe("enteredAt");
    expect(matchHeader("الرقم المجمعي")).toBe("plateNumber");
    expect(matchHeader("السلطة التي قامت بالحجز")).toBe("seizingAuthority");
    expect(matchHeader("رقم المحضر")).toBe("seizurePvNumber");
    expect(matchHeader("الحالة")).toBe("notes");
  });

  it("reconnaît les entêtes français", () => {
    expect(matchHeader("N°")).toBe("reference");
    expect(matchHeader("Libellé")).toBe("label");
    expect(matchHeader("Date")).toBe("enteredAt");
    expect(matchHeader("Plaque")).toBe("plateNumber");
  });

  it("retourne null pour un entête inconnu", () => {
    expect(matchHeader("Colonne mystère")).toBeNull();
  });
});

describe("inferCategory — déduction depuis نوع المحجوز", () => {
  it("automobile pour سيارة et شاحنة", () => {
    expect(inferCategory("سيارة Clio")).toBe("automobile");
    expect(inferCategory("شاحنة Volvo")).toBe("automobile");
  });

  it("moto pour دراجة نارية, Vespa, Peugeot 103", () => {
    expect(inferCategory("دراجة نارية Honda")).toBe("moto");
    expect(inferCategory("Vespa 50")).toBe("moto");
    expect(inferCategory("Peugeot 103")).toBe("moto");
  });

  it("velo pour دراجة هوائية", () => {
    expect(inferCategory("دراجة هوائية Btwin")).toBe("velo");
  });

  it("electromenager pour آلات كهرومنزلية", () => {
    expect(inferCategory("آلات كهرومنزلية")).toBe("electromenager");
  });

  it("outil pour آلات ou معدات", () => {
    expect(inferCategory("آلات مع الحديقة")).toBe("outil");
    expect(inferCategory("معدات البناء")).toBe("outil");
  });

  it("autre par défaut", () => {
    expect(inferCategory("Meubles divers")).toBe("autre");
    expect(inferCategory(undefined)).toBe("autre");
  });

  it("priorité : دراجة نارية avant دراجة هوائية", () => {
    // "دراجة" seul est contenu dans les deux — l'ordre des règles décide
    expect(inferCategory("دراجة نارية")).toBe("moto");
    expect(inferCategory("دراجة هوائية")).toBe("velo");
  });
});

describe("parseExcelDate", () => {
  it("accepte une Date native (xlsx cellDates)", () => {
    const d = new Date(2024, 4, 20, 12, 0, 0);
    expect(parseExcelDate(d)).toBe(d.getTime());
  });

  it("parse dd/mm/yyyy", () => {
    const ts = parseExcelDate("20/05/2024");
    expect(ts).toBe(new Date(2024, 4, 20, 12, 0, 0).getTime());
  });

  it("parse yyyy-mm-dd", () => {
    const ts = parseExcelDate("2024-05-20");
    expect(ts).toBe(new Date(2024, 4, 20, 12, 0, 0).getTime());
  });

  it("convertit un serial Excel en timestamp", () => {
    // 45432 = 20/05/2024 en serial Excel
    const ts = parseExcelDate(45432);
    expect(ts).toBe(new Date(2024, 4, 20, 12, 0, 0).getTime());
  });

  it("renvoie undefined pour une cellule vide ou invalide", () => {
    expect(parseExcelDate("")).toBeUndefined();
    expect(parseExcelDate(null)).toBeUndefined();
    expect(parseExcelDate("pas une date")).toBeUndefined();
  });
});

describe("cleanCell", () => {
  it("trimme et stringify", () => {
    expect(cleanCell("  ABC ")).toBe("ABC");
    expect(cleanCell(123)).toBe("123");
  });

  it("renvoie undefined pour vide / tiret", () => {
    expect(cleanCell("")).toBeUndefined();
    expect(cleanCell("-")).toBeUndefined();
    expect(cleanCell(undefined)).toBeUndefined();
  });
});

describe("mapRowsToItems", () => {
  it("mappe une ligne arabe complète", () => {
    const date = new Date(2024, 0, 15, 12, 0, 0);
    const result = mapRowsToItems(
      [
        {
          "رقم التسجيل": "42",
          "نوع المحجوز": "سيارة Isuzu",
          "صاحب المحجوز": "Mohamed Ali",
          "تاريخ الحجز": date,
          "الرقم المجمعي": "123 TU 4567",
          "السلطة التي قامت بالحجز": "الشرطة",
          "رقم المحضر": "PV-99",
          "الحالة": "en bon état",
        },
      ],
      { now: Date.parse("2024-06-01T10:00:00"), currentCount: 0 },
    );

    expect(result.items).toHaveLength(1);
    const item = result.items[0];
    expect(item.reference).toBe("42");
    expect(item.label).toBe("سيارة Isuzu");
    expect(item.category).toBe("automobile");
    expect(item.ownerName).toBe("Mohamed Ali");
    expect(item.enteredAt).toBe(date.getTime());
    expect(item.plateNumber).toBe("123 TU 4567");
    expect(item.seizingAuthority).toBe("الشرطة");
    expect(item.seizurePvNumber).toBe("PV-99");
    expect(item.notes).toBe("en bon état");
  });

  it("met Inconnu si le propriétaire est vide et ignore les lignes vides", () => {
    const result = mapRowsToItems(
      [
        { "نوع المحجوز": "Peugeot 103", "صاحب المحجوز": "" },
        { "نوع المحجوز": "", "صاحب المحجوز": "" },
      ],
      { now: Date.parse("2024-06-01T10:00:00") },
    );

    expect(result.items).toHaveLength(1);
    expect(result.items[0].ownerName).toBe("Inconnu");
    expect(result.items[0].category).toBe("moto");
  });

  it("signale les lignes sans libellé dans skipped", () => {
    const result = mapRowsToItems(
      [{ "رقم التسجيل": "55", "صاحب المحجوز": "X" }],
      { now: Date.parse("2024-06-01T10:00:00") },
    );
    expect(result.items).toHaveLength(0);
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0].row).toBe(2); // entête + ligne 1
  });

  it("génère une référence auto quand la colonne N° est absente", () => {
    const result = mapRowsToItems(
      [{ "نوع المحجوز": "دراجة هوائية" }],
      { now: Date.parse("2024-06-01T10:00:00"), currentCount: 3 },
    );
    expect(result.items[0].reference).toBe("BS-2024-0004");
  });

  it("borne les dates d'entrée au présent", () => {
    const now = Date.parse("2024-06-01T10:00:00");
    const result = mapRowsToItems(
      [{ "نوع المحجوز": "سيارة", "تاريخ الحجز": "01/01/2030" }],
      { now },
    );
    expect(result.items[0].enteredAt).toBe(now);
  });

  it("tombstone : propriétaire par défaut quand صاحب المحجوز est un tiret", () => {
    const result = mapRowsToItems(
      [{ "نوع المحجوز": "معدات", "صاحب المحجوز": "-" }],
      { now: Date.parse("2024-06-01T10:00:00") },
    );
    expect(result.items[0].ownerName).toBe("Inconnu");
  });

  it("historique : les cellules numériques sont converties en texte", () => {
    const result = mapRowsToItems(
      [{ "نوع المحجوز": "سيارة", "رقم التسجيل": 77 }],
      { now: Date.parse("2024-06-01T10:00:00") },
    );
    expect(result.items[0].reference).toBe("77");
  });

  it("structure du registre (tableau 1) : référence composée n°-code-année", () => {
    const result = mapRowsToItems(
      [
        {
          "رقم": 8,
          "رمز الفئة": "CLR",
          "السنة": 2007,
          "رمز الموقع": "00P3",
          "الرقم الفندى": 1,
          "فئة المحجوز": "شاحنة خفيفة",
          "نوع المحجوز": "Estafette",
          "الرقم المنجني": "75 TU 6351",
          "تاريخ الحجز": "01/01/2007",
        },
      ],
      { now: Date.parse("2024-06-01T10:00:00") },
    );
    const item = result.items[0];
    expect(item.reference).toBe("1-CLR-2007"); // الرقم الفندى + رمز الفئة + السنة
    expect(item.category).toBe("automobile"); // فئة المحجوز : شاحنة خفيفة
    expect(item.label).toBe("Estafette");
    expect(item.plateNumber).toBe("75 TU 6351");
    expect(item.locationCode).toBe("00P3");
    expect(item.year).toBe(2007);
    expect(item.enteredAt).toBe(
      new Date(2007, 0, 1, 12, 0, 0).getTime(),
    );
  });

  it("tableau 2 : le code رمز الفئة résout la catégorie (VR → سيارة)", () => {
    const result = mapRowsToItems(
      [{ "رمز الفئة": "VR", "نوع المحجوز": "Estafette" }],
      {
        now: Date.parse("2024-06-01T10:00:00"),
        categoryCodes: { VR: "automobile", CLR: "automobile" },
      },
    );
    expect(result.items[0].category).toBe("automobile");
  });

  it("فئة المحجوز prime sur la désignation pour la catégorie", () => {
    const result = mapRowsToItems(
      [{ "فئة المحجوز": "دراجة نارية", "نوع المحجوز": "Vespa 50" }],
      { now: Date.parse("2024-06-01T10:00:00") },
    );
    expect(result.items[0].category).toBe("moto");
  });

  it("لملاحظات (الملاحظات) et اسم اصاحب المحجوز sont reconnus", () => {
    const result = mapRowsToItems(
      [
        {
          "نوع المحجوز": "PEUGEOT 404",
          "اسم اصاحب المحجوز": "عبد الحجيب بن عمار الميساوي",
          "الملاحظات": "سنة",
        },
      ],
      { now: Date.parse("2024-06-01T10:00:00") },
    );
    expect(result.items[0].ownerName).toBe("عبد الحجيب بن عمار الميساوي");
    expect(result.items[0].notes).toBe("سنة");
  });

  it("toDbItems strippe les champs internes (categoryCode, year…)", async () => {
    const { toDbItems } = await import("@/lib/excel-import");
    const result = mapRowsToItems(
      [
        {
          "الرقم الفندى": 3,
          "رمز الفئة": "VR",
          "السنة": 2007,
          "رمز الموقع": "00P3",
          "فئة المحجوز": "سيارة",
          "نوع المحجوز": "Estafette",
        },
      ],
      { now: Date.parse("2024-06-01T10:00:00") },
    );
    const db = toDbItems(result.items);
    expect(Object.keys(db[0]).sort()).toEqual([
      "category",
      "enteredAt",
      "label",
      "locationCode",
      "ownerName",
      "reference",
    ]);
  });
});
