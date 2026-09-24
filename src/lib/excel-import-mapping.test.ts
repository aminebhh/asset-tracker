import { describe, expect, it } from "vitest";
import {
  applyColumnMapping,
  mapRowsToItems,
  toDbItems,
} from "@/lib/excel-import";
import { parseQrPayload, qrPayload, searchColumns } from "@/lib/qr";

describe("applyColumnMapping — mappage manuel admin", () => {
  it("recopie les colonnes choisies sous leur entête canonique", () => {
    const rows = [
      { "Column A": "12", "Column B": "Toyota Hilux", "Column C": "12/05/2023" },
    ];
    const mapped = applyColumnMapping(rows, {
      reference: "Column A",
      label: "Column B",
      enteredAt: "Column C",
    });

    expect(mapped[0]["الرقم الفندى"]).toBe("12");
    expect(mapped[0]["نوع المحجوز"]).toBe("Toyota Hilux");
    expect(mapped[0]["تاريخ الحجز"]).toBe("12/05/2023");
    // Les colonnes mappées ne sont plus passées en clair
    expect(mapped[0]["Column B"]).toBeUndefined();
  });

  it("sans mapping, les lignes sont intactes", () => {
    const rows = [{ "نوع المحجوز": "سيارة" }];
    expect(applyColumnMapping(rows, {})).toEqual(rows);
    expect(applyColumnMapping(rows, { label: undefined })).toEqual(rows);
  });

  it("le mapping manuel prime sur la détection auto", () => {
    const result = mapRowsToItems(
      [{ "N°": "1", "Label": "Voiture", "colX": "Estafette" }],
      {
        now: Date.parse("2024-06-01T10:00:00"),
        columnMapping: { label: "colX" },
      },
    );
    expect(result.items[0].label).toBe("Estafette");
  });

  it("colonnes non standard mappées de bout en bout", () => {
    const result = mapRowsToItems(
      [
        {
          "Serial": "5",
          "Type": "دراجة نارية Vespa",
          "Owner": "Salah",
          "Warehouse": "00P2",
        },
      ],
      {
        now: Date.parse("2024-06-01T10:00:00"),
        columnMapping: {
          reference: "Serial",
          label: "Type",
          ownerName: "Owner",
          locationCode: "Warehouse",
        },
      },
    );
    const item = result.items[0];
    expect(item.label).toBe("دراجة نارية Vespa");
    expect(item.category).toBe("moto");
    expect(item.ownerName).toBe("Salah");
    expect(item.locationCode).toBe("00P2");
  });
});

describe("QR codes", () => {
  it("qrPayload construit une URL ?qr=", () => {
    expect(qrPayload("1-CLR-2007")).toContain("qr=1-CLR-2007");
  });

  it("parseQrPayload extrait la référence d'une URL de scan", () => {
    expect(parseQrPayload("https://app.example.com/?qr=1-CLR-2007")).toBe(
      "1-CLR-2007",
    );
  });

  it("parseQrPayload accepte une référence brute", () => {
    expect(parseQrPayload("BS-2026-0001")).toBe("BS-2026-0001");
    expect(parseQrPayload("  ")).toBeNull();
  });

  it("searchColumns expose toutes les colonnes du tableau de recherche", () => {
    const cols = searchColumns("fr");
    expect(cols.map((c) => c.key)).toEqual([
      "reference",
      "label",
      "category",
      "plateNumber",
      "ownerName",
      "seizingAuthority",
      "seizurePvNumber",
      "enteredAt",
      "locationLabel",
      "status",
    ]);
    expect(cols[0].label).toBe("Référence");
  });
});

describe("toDbItems — contrat mutation", () => {
  it("ne contient que les champs du validator", () => {
    const result = mapRowsToItems(
      [{ "نوع المحجوز": "سيارة", "رمز الفئة": "VR", "السنة": 2007 }],
      { now: Date.parse("2024-06-01T10:00:00") },
    );
    const db = toDbItems(result.items);
    for (const key of Object.keys(db[0])) {
      expect([
        "reference",
        "label",
        "category",
        "ownerName",
        "plateNumber",
        "brand",
        "model",
        "color",
        "notes",
        "ownerPhone",
        "seizingAuthority",
        "seizurePvNumber",
        "enteredAt",
        "locationCode",
      ]).toContain(key);
    }
  });
});
