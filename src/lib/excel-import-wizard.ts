import { mapRowsToItems, matchHeader, type ItemInsert } from "@/lib/excel-import";
import * as XLSX from "xlsx";

/**
 * Lecture d'un classeur Excel (.xlsx / .xls) et sélection guidée :
 * 1. Classeur (fichier)
 * 2. Feuille (sheet)
 * 3. Tableau (plage détectée dans la feuille)
 *
 * La détection du tableau est robuste : on scanne les rangées pour trouver la
 * première contenant suffisamment de cellules non vides (= entête), puis on
 * collecte les rangées suivantes jusqu'à 2 rangées vides consécutives.
 */

export type SheetSummary = {
  name: string;
  /** Nombre de rangées non vides (pour l'aide au choix). */
  rowEstimate: number;
};

export type SheetTable = {
  headerLabels: string[];
  /** Rangées de données (clé = entête de colonne). */
  rows: Array<Record<string, unknown>>;
  /** Index 0-based de la rangée d'entête détectée dans la feuille. */
  headerRowIndex: number;
};

const MIN_HEADER_CELLS = 2;

/** Nombre de cellules non vides d'une rangée AOA. */
function countFilled(row: unknown[]): number {
  return row.filter(
    (c) => c !== null && c !== undefined && String(c).trim() !== "",
  ).length;
}

/** La rangée est-elle complètement vide ? */
function isEmptyRow(row: unknown[]): boolean {
  return countFilled(row) === 0;
}

/** Transforme une feuille en tableau de rangées (arrays), sans entête déduit. */
function sheetToAoa(sheet: XLSX.WorkSheet): unknown[][] {
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    blankrows: true,
    raw: true,
  });
}

/** Étape 2 : liste les feuilles d'un classeur déjà lu, avec estimé de contenu. */
export function listSheets(workbook: XLSX.WorkBook): SheetSummary[] {
  return workbook.SheetNames.map((name) => {
    const aoa = sheetToAoa(workbook.Sheets[name]);
    const filled = aoa.filter((r) => !isEmptyRow(r)).length;
    return { name, rowEstimate: filled };
  }).filter((s) => s.rowEstimate > 0);
}

/**
 * Étape 3 : détecte le tableau principal d'une feuille — la première rangée
 * contenant au moins 2 cellules remplies est l'entête ; on collecte les
 * rangées suivantes jusqu'à 2 vides consécutives (ou la fin de feuille).
 */
export function detectTable(sheet: XLSX.WorkSheet): SheetTable | null {
  const aoa = sheetToAoa(sheet);
  if (aoa.length === 0) return null;

  const headerRowIndex = aoa.findIndex((r) => countFilled(r) >= MIN_HEADER_CELLS);
  if (headerRowIndex === -1) return null;

  const headerLabels = (aoa[headerRowIndex] as unknown[]).map((c, i) => {
    const s = c === null || c === undefined ? "" : String(c).trim();
    return s || `__col_${i}`;
  });

  // Largeur utile = largeur de l'entête (les colonnes fantômes sont ignorées)
  const width = headerLabels.length;

  const rows: Array<Record<string, unknown>> = [];
  let emptyStreak = 0;
  for (let i = headerRowIndex + 1; i < aoa.length; i++) {
    const row = aoa[i] as unknown[];
    if (isEmptyRow(row)) {
      emptyStreak++;
      if (emptyStreak >= 2) break;
      continue;
    }
    emptyStreak = 0;
    const rec: Record<string, unknown> = {};
    for (let c = 0; c < width; c++) {
      rec[headerLabels[c]] = row[c] ?? "";
    }
    rows.push(rec);
  }

  return { headerLabels, rows, headerRowIndex };
}

/** Nombre de colonnes reconnues par le mapper (mesure de qualité du tableau). */
export function countRecognizedColumns(headerLabels: string[]): number {
  return headerLabels.filter((h) => !h.startsWith("__col_") && matchHeader(h) !== null)
    .length;
}

/** Prévisualisation du mapping : items + skipped, sans insertion en base. */
export function previewImport(
  table: SheetTable,
  options: { now?: number; currentCount?: number } = {},
): { items: ItemInsert[]; skipped: Array<{ row: number; reason: string }> } {
  return mapRowsToItems(table.rows, {
    now: options.now ?? Date.now(),
    currentCount: options.currentCount ?? 0,
  });
}
