import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  analyzeWorkbook,
  detectAllTables,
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

describe("analyzeWorkbook — tableaux 2 & 3", () => {
  it("détecte le tableau 2 (الفئة) et construit la table code → catégorie", () => {
    const wsCat = XLSX.utils.aoa_to_sheet([
      ["الرمز", "الفئة"],
      ["E0", "معدات طرقات"],
      ["VR", "سيارة"],
      ["CLR", "شاحنة خفيفة"],
    ]);
    const wb: XLSX.WorkBook = {
      SheetNames: ["الوجة"],
      Sheets: { "الوجة": wsCat },
    };
    const analysis = analyzeWorkbook(wb);
    expect(analysis.categorySheet).toBe("الوجة");
    expect(analysis.categoryMap["VR"]).toBe("automobile");
    expect(analysis.categoryMap["CLR"]).toBe("automobile");
    expect(analysis.categoryMap["E0"]).toBe("outil");
  });

  it("détecte le tableau 3 (المغازة) et construit la table code → magasin", () => {
    const wsLoc = XLSX.utils.aoa_to_sheet([
      ["الرمز", "المغازة"],
      ["00P1", "المستودع 1"],
      ["00ME", "مغازة المواد الكهربائية"],
    ]);
    const wb: XLSX.WorkBook = {
      SheetNames: ["المغازة"],
      Sheets: { "المغازة": wsLoc },
    };
    const analysis = analyzeWorkbook(wb);
    expect(analysis.locationSheet).toBe("المغازة");
    expect(analysis.locationMap["00P1"]).toBe("المستودع 1");
    expect(analysis.locationMap["00ME"]).toBe("مغازة المواد الكهربائية");
  });

  it("détecte les tableaux 2 et 3 dans une MÊME feuille", () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ["الرمز", "الفئة"],
      ["VR", "سيارة"],
      [],
      [],
      ["الرمز", "المغازة"],
      ["00P3", "المستودع 3"],
    ]);
    const wb: XLSX.WorkBook = {
      SheetNames: [" annexes"],
      Sheets: { " annexes": ws },
    };
    const tables = detectAllTables(wb.Sheets[" annexes"]);
    expect(tables).toHaveLength(2);
    const analysis = analyzeWorkbook(wb);
    expect(Object.keys(analysis.categoryMap)).toContain("VR");
    expect(Object.keys(analysis.locationMap)).toContain("00P3");
  });

  it("le code VR (سيارة) résout la catégorie des lignes du tableau 1", () => {
    const wsCat = XLSX.utils.aoa_to_sheet([
      ["الرمز", "الفئة"],
      ["VR", "سيارة"],
    ]);
    const wsMain = XLSX.utils.aoa_to_sheet([
      ["الرقم الفندى", "رمز الفئة", "فئة المحجوز", "نوع المحجوز"],
      ["11", "VR", "سيارة", "Estafette"],
    ]);
    const wb: XLSX.WorkBook = {
      SheetNames: ["main", "codes"],
      Sheets: { main: wsMain, codes: wsCat },
    };
    const analysis = analyzeWorkbook(wb);
    const table = detectTable(wb.Sheets.main)!;
    const result = previewImport(table, {
      categoryCodes: analysis.categoryMap,
    });
    expect(result.items[0].category).toBe("automobile");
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
