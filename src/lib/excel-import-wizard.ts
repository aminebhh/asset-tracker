import type { Category } from "@/convex/schema";
import {
  inferCategory,
  mapRowsToItems,
  type MapResult,
} from "@/lib/excel-import";
import * as XLSX from "xlsx";

/**
 * Lecture d'un classeur Excel (.xlsx / .xls) et sélection guidée :
 * 1. Classeur (fichier)
 * 2. Feuille (sheet)
 * 3. Tableau (plage détectée dans la feuille)
 *
 * Le classeur de la fourrière municipale (registre tunisien) contient typiquement :
 *  - le tableau principal (tableau 1) : الرقم الفندى، رمز الفئة، السنة،
 *    رمز الموقع، فئة المحجوز، نوع المحجوز، الرقم المنجني، تاريخ الحجز…
 *  - une feuille/section des FACES (tableau 2) : الرمز / الفئة (CLR=شاحنة
 *    خفيفة, VR=سيارة…) → résolution de la catégorie
 *  - une feuille/section des MAGASINS (tableau 3) : الرمز / المغازة
 *    (00P1=المستودع 1…) → résolution de l'emplacement
 *
 * Les feuilles de codes peuvent être des feuilles séparées ou des tableaux
 * annexes dans la même feuille ; `detectReferenceTables` gère les deux cas.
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

/** Feuille/tableau de codes : soit catégorie (الفئة), soit magasin (المغازة). */
export type ReferenceTable = {
  kind: "category" | "location";
  /** code → libellé arabe (ex: VR → سيارة, 00P1 → المستودع 1). */
  entries: Array<{ code: string; label: string }>;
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
 * Détecte le tableau principal d'une feuille : la première rangée contenant
 * au moins 2 cellules remplies est l'entête ; on collecte les rangées qui
 * suivent jusqu'à 2 vides consécutives (ou la fin).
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

/**
 * Détecte TOUS les tableaux d'une feuille (le tableau 2 الفئة et le tableau 3
 * المغازة peuvent se trouver l'un sous l'autre dans la même feuille).
 */
export function detectAllTables(sheet: XLSX.WorkSheet): SheetTable[] {
  const aoa = sheetToAoa(sheet);
  const tables: SheetTable[] = [];

  let i = 0;
  while (i < aoa.length) {
    const row = aoa[i] as unknown[];
    if (isEmptyRow(row) || countFilled(row) < MIN_HEADER_CELLS) {
      i++;
      continue;
    }
    // Entête candidat : collecte des rangées de données suivantes
    const headerLabels = row.map((c, ci) => {
      const s = c === null || c === undefined ? "" : String(c).trim();
      return s || `__col_${ci}`;
    });
    const width = headerLabels.length;
    const rows: Array<Record<string, unknown>> = [];
    let j = i + 1;
    let emptyStreak = 0;
    while (j < aoa.length) {
      const r = aoa[j] as unknown[];
      if (isEmptyRow(r)) {
        emptyStreak++;
        if (emptyStreak >= 2) break;
        j++;
        continue;
      }
      emptyStreak = 0;
      const rec: Record<string, unknown> = {};
      for (let c = 0; c < width; c++) rec[headerLabels[c]] = r[c] ?? "";
      rows.push(rec);
      j++;
    }
    if (rows.length > 0) {
      tables.push({ headerLabels, rows, headerRowIndex: i });
      i = j;
    } else {
      i++;
    }
  }
  return tables;
}

/** Colonnes d'un tableau de codes : "الرمز" + "الفئة" ou "المغازة". */
const CODE_COLUMN = ["الرمز", "الرمز ", "رمز", "code"];
const CATEGORY_COLUMN = ["الفئة", "الفئة ", "فئة", "الوجة", "catégorie", "categorie"];
const LOCATION_COLUMN = ["المغازة", "المخزن", "مغازة", "magasin", "local", "الموقع"];

function findColumn(headerLabels: string[], aliases: string[]): string | null {
  for (const alias of aliases) {
    const hit = headerLabels.find(
      (h) => h.trim().toLowerCase() === alias.trim().toLowerCase(),
    );
    if (hit) return hit;
  }
  return null;
}

/** Le tableau est-il un tableau de codes (2 colonnes : code + libellé) ? */
function asReferenceTable(table: SheetTable): ReferenceTable | null {
  if (table.headerLabels.length !== 2) return null;
  const codeCol = findColumn(table.headerLabels, CODE_COLUMN);
  if (!codeCol) return null;

  const categoryCol = findColumn(table.headerLabels, CATEGORY_COLUMN);
  const locationCol = findColumn(table.headerLabels, LOCATION_COLUMN);
  if (!categoryCol && !locationCol) return null;

  const entries: Array<{ code: string; label: string }> = [];
  for (const row of table.rows) {
    const code = String(row[codeCol] ?? "").trim();
    const label = String(
      row[(categoryCol ?? locationCol) as string] ?? "",
    ).trim();
    if (code && label) entries.push({ code: code.toUpperCase(), label });
  }
  if (entries.length === 0) return null;

  return { kind: categoryCol ? "category" : "location", entries };
}

/** Table code → catégorie depuis les entrées du tableau 2. */
export function buildCategoryCodeMap(
  entries: Array<{ code: string; label: string }>,
): Record<string, Category> {
  const map: Record<string, Category> = {};
  for (const { code, label } of entries) {
    const c = code.trim().toUpperCase();
    if (c && !map[c]) map[c] = inferCategory(label);
  }
  return map;
}

/** Table code → libellé magasin depuis les entrées du tableau 3. */
export function buildLocationCodeMap(
  entries: Array<{ code: string; label: string }>,
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const { code, label } of entries) {
    const c = code.trim().toUpperCase();
    if (c && !map[c]) map[c] = label;
  }
  return map;
}

export type WorkbookAnalysis = {
  categoryMap: Record<string, Category>;
  locationMap: Record<string, string>;
  /** Noms des feuilles où les tables de codes ont été trouvées. */
  categorySheet?: string;
  locationSheet?: string;
};

/**
 * Analyse l'ensemble du classeur pour extraire les tables de codes
 * (tableau 2 = الفئة → catégorie, tableau 3 = المغازة → magasins).
 * Appelé après l'étape 1, avant l'étape 2.
 */
export function analyzeWorkbook(wb: XLSX.WorkBook): WorkbookAnalysis {
  const analysis: WorkbookAnalysis = {
    categoryMap: {},
    locationMap: {},
  };
  for (const name of wb.SheetNames) {
    for (const table of detectAllTables(wb.Sheets[name])) {
      const ref = asReferenceTable(table);
      if (!ref) continue;
      if (ref.kind === "category") {
        Object.assign(analysis.categoryMap, buildCategoryCodeMap(ref.entries));
        analysis.categorySheet ??= name;
      } else {
        Object.assign(analysis.locationMap, buildLocationCodeMap(ref.entries));
        analysis.locationSheet ??= name;
      }
    }
  }
  return analysis;
}

/** Prévisualisation du mapping : items + skipped, sans insertion en base. */
export function previewImport(
  table: SheetTable,
  options: {
    now?: number;
    currentCount?: number;
    categoryCodes?: Record<string, Category>;
    /** Mappage manuel admin : { champ: colonne du fichier }. */
    columnMapping?: Record<string, string | undefined>;
  } = {},
): MapResult {
  return mapRowsToItems(table.rows, {
    now: options.now ?? Date.now(),
    currentCount: options.currentCount ?? 0,
    categoryCodes: options.categoryCodes,
    columnMapping: options.columnMapping,
  });
}
