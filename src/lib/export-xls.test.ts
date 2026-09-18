import { describe, expect, it } from "vitest";
import { buildXlsXml } from "@/lib/export-xls";

const headers = [
  { key: "reference", label: "thReference" },
  { key: "label", label: "thDesignation" },
] as Parameters<typeof buildXlsXml>[0]["headers"];

describe("buildXlsXml (export Excel)", () => {
  it("génère un document XML Spreadsheet valide avec les entêtes traduits", () => {
    const xml = buildXlsXml({
      sheetName: "Inventaire",
      title: "État du stock actuel",
      lang: "fr",
      headers,
      rows: [{ reference: "BS-2026-0001", label: "Renault Clio IV" }],
    });

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain("Excel.Sheet");
    expect(xml).toContain("Inventaire");
    expect(xml).toContain("État du stock actuel");
    // Les entêtes doivent être le texte traduit, pas la clé brute
    expect(xml).toContain("<th>Référence</th>");
    expect(xml).not.toContain("<th>thReference</th>");
    // Les valeurs des lignes sont présentes
    expect(xml).toContain("<td>BS-2026-0001</td>");
    expect(xml).toContain("<td>Renault Clio IV</td>");
  });

  it("échappe les caractères XML spéciaux dans les valeurs", () => {
    const xml = buildXlsXml({
      sheetName: "Feuille",
      title: "Titre",
      lang: "fr",
      headers,
      rows: [
        { reference: 'A<B&C">D', label: "x" },
      ],
    });

    expect(xml).toContain("A&lt;B&amp;C&quot;&gt;D");
    expect(xml).not.toContain("A<B&C\">D");
  });

  it("génère le même nombre de lignes <tr> de données que les rows fournies", () => {
    const rows = [
      { reference: "BS-1", label: "A" },
      { reference: "BS-2", label: "B" },
      { reference: "BS-3", label: "C" },
    ];
    const xml = buildXlsXml({
      sheetName: "S",
      title: "T",
      lang: "fr",
      headers,
      rows,
    });
    const dataRows = xml.split("\n").filter((l) => l.trim().startsWith("<tr><td>"));
    expect(dataRows).toHaveLength(rows.length);
  });

  it("complète les cellules manquantes par une chaîne vide", () => {
    const xml = buildXlsXml({
      sheetName: "S",
      title: "T",
      lang: "fr",
      headers,
      rows: [{ reference: "BS-2026-0009" }],
    });
    expect(xml).toContain("<td>BS-2026-0009</td><td></td>");
  });

  it("supporte l'arabe (UTF-8) dans le contenu exporté", () => {
    const xml = buildXlsXml({
      sheetName: "الجرد",
      title: "حالة المخزون",
      lang: "ar",
      headers,
      rows: [{ reference: "BS-2026-0007", label: "تويوتا كورولا" }],
    });
    expect(xml).toContain("تويوتا كورولا");
    expect(xml).toContain("الجرد");
  });
});
