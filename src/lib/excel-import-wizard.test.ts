import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  countRecognizedColumns,
  detectTable,
  listSheets,
  previewImport,
} from "@/lib/excel-import-wizard";

/** Construit un classeur en mémoire à partir d'un AOA. */
function makeWorkbook(aoa: unknown[][], sheetName = "Feuil1"): XLSX.WorkBook {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  return { SheetNames: [sheetName], Sheets: { [sheetName]: ws } };
}

describe("listSheets", () => {
  it("liste les feuilles avec un estimé de rangées non vides", () => {
    const wb = makeWorkbook(
      [
        ["N°", "Libellé"],
        ["1", "سيارة Clio"],
        ["2", "Vespa"],
      ],
      "Biens",
    );
    const sheets = listSheets(wb);
    expect(sheets).toHaveLength(1);
    expect(sheets[0].name).toBe("Biens");
    expect(sheets[0].rowEstimate).toBe(3);
  });

  it("ignore les feuilles entièrement vides", () => {
    const wb = makeWorkbook([[""], [""]], "Vide");
    expect(listSheets(wb)).toHaveLength(0);
  });

  it("classeur multi-feuilles", () => {
    const ws1 = XLSX.utils.aoa_to_sheet([["a", "b"], ["1", "2"]]);
    const ws2 = XLSX.utils.aoa_to_sheet([["c", "d"], ["3", "4"]]);
    const wb: XLSX.WorkBook = {
      SheetNames: ["A", "B"],
      Sheets: { A: ws1, B: ws2 },
    };
    const sheets = listSheets(wb);
    expect(sheets.map((s) => s.name)).toEqual(["A", "B"]);
  });
});

describe("detectTable", () => {
  it("détecte l'entête et collecte les rangées de données", () => {
    const wb = makeWorkbook([
      ["Rapport de la fourrière"], // titre parasite (1 cellule)
      [],
      ["نوع المحجوز", "صاحب المحجوز", "تاريخ الحجز"],
      ["سيارة Clio", "Mohamed", "20/05/2024"],
      ["Vespa 50", "", "21/05/2024"],
    ]);
    const table = detectTable(wb.Sheets.Feuil1);

    expect(table).not.toBeNull();
    expect(table!.headerRowIndex).toBe(2);
    expect(table!.headerLabels).toEqual([
      "نوع المحجوز",
      "صاحب المحجوز",
      "تاريخ الحجز",
    ]);
    expect(table!.rows).toHaveLength(2);
    expect(table!.rows[0]["نوع المحجوز"]).toBe("سيارة Clio");
  });

  it("s'arrête après 2 rangées vides consécutives", () => {
    const wb = makeWorkbook([
      ["N°", "Libellé"],
      ["1", "سيارة"],
      [],
      [],
      ["999", "ligne hors tableau"],
    ]);
    const table = detectTable(wb.Sheets.Feuil1);
    expect(table!.rows).toHaveLength(1);
  });

  it("une seule rangée vide au milieu ne coupe pas le tableau", () => {
    const wb = makeWorkbook([
      ["N°", "Libellé"],
      ["1", "سيارة"],
      [],
      ["2", "Vespa"],
    ]);
    const table = detectTable(wb.Sheets.Feuil1);
    expect(table!.rows).toHaveLength(2);
  });

  it("retourne null pour une feuille vide", () => {
    const wb = makeWorkbook([[], [], []]);
    expect(detectTable(wb.Sheets.Feuil1)).toBeNull();
  });

  it("génère des noms de colonnes pour les entêtes vides", () => {
    const wb = makeWorkbook([
      ["N°", "", "Libellé"],
      ["1", "x", "سيارة"],
    ]);
    const table = detectTable(wb.Sheets.Feuil1);
    expect(table!.headerLabels[1]).toBe("__col_1");
  });
});

describe("countRecognizedColumns", () => {
  it("compte les colonnes reconnues", () => {
    expect(
      countRecognizedColumns(["رقم التسجيل", "نوع المحجوز", "inconnu"]),
    ).toBe(2);
  });
});

describe("previewImport", () => {
  it("mappe un tableau arabe en items Convex prêts à insérer", () => {
    const wb = makeWorkbook([
      ["رقم التسجيل", "نوع المحجوز", "صاحب المحجوز", "تاريخ الحجز"],
      ["42", "سيارة Isuzu", "Ali", "15/01/2024"],
    ]);
    const table = detectTable(wb.Sheets.Feuil1)!;
    const preview = previewImport(table, { now: Date.parse("2024-06-01T10:00:00") });

    expect(preview.items).toHaveLength(1);
    expect(preview.items[0]).toMatchObject({
      reference: "42",
      label: "سيارة Isuzu",
      category: "automobile",
      ownerName: "Ali",
      status: "en_stock",
    });
    expect(preview.items[0].enteredAt).toBe(
      new Date(2024, 0, 15, 12, 0, 0).getTime(),
    );
  });

  it("les lignes sans libellé sont remontées dans skipped", () => {
    const wb = makeWorkbook([
      ["نوع المحجوز", "صاحب المحجوز"],
      ["سيارة", "Ali"],
      ["", "Ligne sans libellé"],
    ]);
    const table = detectTable(wb.Sheets.Feuil1)!;
    const preview = previewImport(table, { now: Date.parse("2024-06-01T10:00:00") });
    expect(preview.items).toHaveLength(1);
    expect(preview.skipped).toHaveLength(1);
  });
});
