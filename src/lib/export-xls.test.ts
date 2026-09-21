import { describe, expect, it } from "vitest";
import { buildXlsXml, xmlEscape } from "@/lib/export-xls";

const headers = [
  { key: "reference", label: "thReference" },
  { key: "label", label: "thDesignation" },
] as Parameters<typeof buildXlsXml>[0]["headers"];

describe("buildXlsXml (SpreadsheetML — fichier .xls valide)", () => {
  it("génère un Workbook SpreadsheetML structurellement valide", () => {
    const xml = buildXlsXml({
      sheetName: "Inventaire",
      title: "État du stock actuel",
      lang: "fr",
      headers,
      rows: [{ reference: "BS-2026-0001", label: "Renault Clio IV" }],
    });

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"');
    expect(xml).toContain("<Workbook");
    expect(xml).toContain("</Workbook>");
    expect(xml).toContain("<Worksheet ss:Name=\"Inventaire\"");
    expect(xml).toContain('ss:Type="String"');
    // Aucun HTML : c'était la cause du fichier « endommagé »
    expect(xml).not.toContain("<html");
    expect(xml).not.toContain("<table");
  });

  it("traduit les entêtes (jamais de clé brute) et les valeurs de lignes", () => {
    const xml = buildXlsXml({
      sheetName: "S",
      title: "reportsStockTitle",
      lang: "fr",
      headers,
      rows: [{ reference: "BS-2026-0001", label: "Renault Clio IV" }],
    });

    expect(xml).toContain("Référence");
    expect(xml).not.toContain("thReference</Data>");
    expect(xml).toContain("<Data ss:Type=\"String\">BS-2026-0001</Data>");
  });

  it("échappe les caractères XML spéciaux (le & non échappé corrompt le fichier)", () => {
    const xml = buildXlsXml({
      sheetName: "Feuille",
      title: "Titre",
      lang: "fr",
      headers,
      rows: [
        { reference: 'A<B&C">D', label: "x" },
        { reference: "Plaque & Cie", label: "Véhicule <saisi>" },
      ],
    });

    expect(xml).toContain("A&lt;B&amp;C&quot;&gt;D");
    expect(xml).toContain("Plaque &amp; Cie");
    expect(xml).toContain("Véhicule &lt;saisi&gt;");
    expect(xml).not.toContain("<B&C");
  });

  it("complète les cellules manquantes par une cellule vide", () => {
    const xml = buildXlsXml({
      sheetName: "S",
      title: "T",
      lang: "fr",
      headers,
      rows: [{ reference: "BS-2026-0009" }],
    });
    expect(xml).toContain("<Cell ss:StyleID=\"sCell\"/>");
    expect(xml).toContain("<Data ss:Type=\"String\">BS-2026-0009</Data>");
  });

  it("génère une <Row> de données par entrée", () => {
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
    const dataRows = xml.split("\n").filter((l) => l.trim() === "<Row>").length;
    // Lignes <Row> nues : 1 titre + 1 méta + 1 entête + 3 données
    // (la ligne vide est <Row><Cell…/>, non comptée)
    expect(dataRows).toBe(rows.length + 3);
  });

  it("supporte l'arabe (UTF-8) et active RTL sur la feuille", () => {
    const xml = buildXlsXml({
      sheetName: "الجرد",
      title: "حالة المخزون",
      lang: "ar",
      headers,
      rows: [{ reference: "BS-2026-0007", label: "تويوتا كورولا" }],
    });
    expect(xml).toContain("تويوتا كورولا");
    expect(xml).toContain("الجرد");
    expect(xml).toContain('ss:RightToLeft="1"');
  });

  it("n'applique pas RTL pour le français", () => {
    const xml = buildXlsXml({
      sheetName: "S",
      title: "T",
      lang: "fr",
      headers,
      rows: [],
    });
    expect(xml).not.toContain("RightToLeft");
  });

  it("assainit le nom de feuille (caractères interdits par Excel)", () => {
    const xml = buildXlsXml({
      sheetName: 'Stock: 2025/26 [Q1]*?',
      title: "T",
      lang: "fr",
      headers,
      rows: [],
    });
    expect(xml).toContain("<Worksheet ss:Name=\"Stock  2025 26  Q1\"");
  });
});

describe("xmlEscape", () => {
  it("échappe les 5 entités XML", () => {
    expect(xmlEscape(`<a b="c">&'`)).toBe(
      "&lt;a b=&quot;c&quot;&gt;&amp;&apos;",
    );
  });
});
