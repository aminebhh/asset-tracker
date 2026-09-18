import type { TranslationKey } from "@/i18n/translations";
import { translations } from "@/i18n/translations";
import type { Lang } from "@/i18n/translations";

/**
 * Construit le document "XML Spreadsheet 2003" (.xls) — pur et testable.
 * Format XML natif d'Excel, compatible LibreOffice, supporte l'encodage UTF-8
 * (nécessaire pour l'arabe) sans dépendance externe.
 */
export function buildXlsXml(options: {
  sheetName: string;
  title: string;
  lang: Lang;
  headers: Array<{ key: string; label: TranslationKey }>;
  rows: Array<Record<string, string>>;
}): string {
  const { sheetName, title, lang, headers, rows } = options;
  const now = new Date();
  const generated = now.toLocaleString(lang === "ar" ? "ar-MA" : "fr-FR");
  const t = (k: TranslationKey) => translations[lang][k];

  const esc = (s: string): string =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
<head>
<meta charset="UTF-8" />
<!--[if gte mso 9]><xml>
 <x:ExcelWorkbook>
  <x:ExcelWorksheets>
   <x:ExcelWorksheet>
    <x:Name>${esc(sheetName)}</x:Name>
    <x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
   </x:ExcelWorksheet>
  </x:ExcelWorksheets>
 </x:ExcelWorkbook>
</xml><![endif]-->
<style>
 table { border-collapse: collapse; }
 th { background: #E8EDF7; border: 1px solid #B6C2DE; font-weight: bold; }
 td { border: 1px solid #D5DCEB; }
 .title { font-size: 14pt; font-weight: bold; }
</style>
</head>
<body>
<table>
 <tr><td class="title" colspan="${headers.length}">${esc(title)}</td></tr>
 <tr><td colspan="${headers.length}">${t("generatedOn")} ${generated}</td></tr>
 <tr></tr>
 <tr>${headers
   .map((h) => `<th>${esc(t(h.label))}</th>`)
   .join("")}</tr>
${rows
  .map(
    (row) =>
      ` <tr>${headers
        .map((h) => `<td>${esc(row[h.key] ?? "")}</td>`)
        .join("")}</tr>`,
  )
  .join("\n")}
</table>
</body>
</html>`;
}

/**
 * Exporte une liste de lignes au format .xls (téléchargement navigateur).
 */
export function exportToXls(options: {
  filename: string;
  sheetName: string;
  title: string;
  lang: Lang;
  headers: Array<{ key: string; label: TranslationKey }>;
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
