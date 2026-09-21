import type { TranslationKey } from "@/i18n/translations";
import { translations, type Lang } from "@/i18n/translations";

/**
 * Export Excel au format "SpreadsheetML 2003" (XML Excel natif, extension .xls).
 *
 * IMPORTANT : on génère un document <Workbook> XML PUR (pas un HTML déguisé) —
 * c'est la seule structure qu'Excel ouvre sans erreur « fichier endommagé ».
 * Compatible Excel 2002+ et LibreOffice, encodage UTF-8 (arabe inclus).
 */

const XML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

/** Échappe une valeur pour un contenu XML sûr (texte ou attribut). */
export function xmlEscape(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => XML_ESCAPES[ch]);
}

/** Échappe les caractères interdits dans un nom de feuille Excel. */
function safeSheetName(name: string): string {
  const cleaned = name.replace(/[\\\/\?\*\[\]:]/g, " ").trim();
  return (cleaned || "Feuille").slice(0, 31);
}

/** Le titre peut être un texte libre OU une clé de traduction — on traduit si possible. */
function resolveText(text: string, lang: Lang): string {
  const dict = translations[lang] as Record<string, string | undefined>;
  return dict[text] ?? text;
}

export type XlsHeader = { key: string; label: TranslationKey | string };

export type XlsOptions = {
  sheetName: string;
  title: string;
  lang: Lang;
  headers: Array<XlsHeader>;
  rows: Array<Record<string, string>>;
};

/** Construit le document SpreadsheetML complet (pur et testable). */
export function buildXlsXml(options: XlsOptions): string {
  const { sheetName, title, lang, headers, rows } = options;
  const t = (k: TranslationKey) => translations[lang][k];
  const locale = lang === "ar" ? "ar-TN" : "fr-FR";
  const generated = new Date().toLocaleString(locale);
  const dirAttr = lang === "ar" ? ' ss:RightToLeft="1"' : "";

  // Colonnes d'entête (libellés traduits, jamais la clé brute)
  const headerCells = headers
    .map(
      (h) =>
        `   <Cell ss:StyleID="sHeader"><Data ss:Type="String">${xmlEscape(
          typeof h.label === "string"
            ? resolveText(h.label, lang)
            : t(h.label as TranslationKey),
        )}</Data></Cell>`,
    )
    .join("\n");

  // Lignes de données (valeurs manquantes → cellule vide)
  const dataRows = rows
    .map((row) => {
      const cells = headers
        .map((h) => {
          const value = row[h.key] ?? "";
          if (value === "") return `    <Cell ss:StyleID="sCell"/>`;
          return `    <Cell ss:StyleID="sCell"><Data ss:Type="String">${xmlEscape(
            value,
          )}</Data></Cell>`;
        })
        .join("\n");
      return `   <Row>\n${cells}\n   </Row>`;
    })
    .join("\n");

  const emptyLine =
    '   <Row><Cell ss:StyleID="sCell"/></Row>';

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:html="http://www.w3.org/TR/REC-html40">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
   <Font ss:FontName="Calibri" ss:Size="11"/>
  </Style>
  <Style ss:ID="sTitle">
   <Font ss:FontName="Calibri" ss:Size="14" ss:Bold="1"/>
  </Style>
  <Style ss:ID="sMeta">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Italic="1"/>
  </Style>
  <Style ss:ID="sHeader">
   <Font ss:Bold="1"/>
   <Interior ss:Color="#E8EDF7" ss:Pattern="Solid"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/>
   </Borders>
  </Style>
  <Style ss:ID="sCell">
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D5DCEB"/>
   </Borders>
   <Alignment ss:Vertical="Center" ss:WrapText="1"/>
  </Style>
 </Styles>
 <Worksheet ss:Name="${xmlEscape(safeSheetName(sheetName))}"${dirAttr}>
  <Table x:FullColumns="1" x:FullRows="1">
  <Column ss:AutoFitWidth="1" ss:Width="140"/>
   <Row>
    <Cell ss:StyleID="sTitle"><Data ss:Type="String">${xmlEscape(
      resolveText(title, lang),
    )}</Data></Cell>
   </Row>
   <Row>
    <Cell ss:StyleID="sMeta"><Data ss:Type="String">${xmlEscape(
      `${t("generatedOn")} ${generated}`,
    )}</Data></Cell>
   </Row>
   ${emptyLine}
   <Row>
${headerCells}
   </Row>
${dataRows}
  </Table>
  <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">
   <DisplayGridlines/>
  </WorksheetOptions>
 </Worksheet>
</Workbook>`;
}

/**
 * Exporte une liste de lignes au format .xls (téléchargement navigateur).
 * Préfixe BOM UTF-8 pour la reconnaissance de l'encodage par Excel.
 */
export function exportToXls(options: {
  filename: string;
  sheetName: string;
  title: string;
  lang: Lang;
  headers: Array<XlsHeader>;
  rows: Array<Record<string, string>>;
}): void {
  const { filename, ...builderOptions } = options;
  const xml = buildXlsXml(builderOptions);
  const now = new Date();

  const blob = new Blob(["\ufeff" + xml], {
    type: "application/vnd.ms-excel;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filename}-${now.toISOString().slice(0, 10)}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 500);
}
