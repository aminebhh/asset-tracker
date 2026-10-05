import type { Category } from "@/convex/schema";

/**
 * Mapping des fichiers Excel (.xlsx / .xls) vers le schéma Convex `items`.
 *
 * Structure cible (registre de la fourrière, tableau 1 du classeur) — colonnes
 * arabes reconnues, avec fallbacks français :
 *  - "الرقم الفندى" / "N°"                     -> référence (composée avec السنة)
 *  - "رمز الفئة"                               -> code catégorie (tableau 2)
 *  - "فئة المحجوز"                             -> libellé catégorie (سيارة…)
 *  - "نوع المحجوز" / "Libellé"                 -> désignation (Estafette…)
 *  - "السنة"                                   -> année (ajoutée à la référence)
 *  - "رمز الموقع"                              -> code magasin/local (tableau 3)
 *  - "الرقم المنجني"                           -> plaque (ex: 75 TU 6351)
 *  - "تاريخ الحجز" / "Date"                    -> enteredAt (timestamp ms)
 *  - "السلطة التي قامت بالحجز"                 -> seizingAuthority
 *  - "رقم المحضر"                              -> seizurePvNumber
 *  - "اسم اصاحب المحجوز" / "صاحب المحجوز"      -> ownerName (défaut "Inconnu")
 *  - "رقم الهاتف"                              -> ownerPhone
 *  - "الحالة" / "الملاحظات"                    -> notes
 */

/** Valeur du propriétaire quand la colonne est vide. */
export const UNKNOWN_OWNER = "Inconnu";

/** Normalise un entête de colonne : minuscules, sans espaces superflus. */
function normHeader(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().toLowerCase();
}

/** Nettoie une cellule Excel : stringify + trim. Renvoie undefined si vide. */
export function cleanCell(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  let s = typeof value === "string" ? value : String(value);
  s = s.trim();
  if (!s || s === "-" || s === "—") return undefined;
  return s;
}

/** Alias d'entêtes (normalisés) → champ Convex. Ordre = priorité. */
const COLUMN_ALIASES: Record<string, readonly string[]> = {
  reference: [
    "الرقم الفندى",
    "الرقم الفردي",
    "رقم الفندى",
    "رقم التسجيل",
    "n°",
    "n°.",
    "no",
    "numéro",
    "numero",
    "référence",
    "reference",
  ],
  label: ["نوع المحجوز", "libellé", "libelle", "désignation", "designation", "type de bien"],
  categoryLabel: ["فئة المحجوز", "فئة", "catégorie", "categorie"],
  categoryCode: ["رمز الفئة", "code catégorie", "code categorie"],
  ownerName: [
    "اسم اصاحب المحجوز",
    "اسم صاحب المحجوز",
    "صاحب المحجوز",
    "propriétaire",
    "proprietaire",
    "nom du propriétaire",
    "nom",
  ],
  enteredAt: ["تاريخ الحجز", "تاريخ", "date", "date de saisie", "date d'entrée", "date d'entree"],
  plateNumber: [
    "الرقم المنجني",
    "الرقم المجمعي",
    "الرقم التسلسلي",
    "رقم الموتور",
    "plaque",
    "immatriculation",
    "n° plaque",
  ],
  locationCode: ["رمز الموقع", "رمز المخزن", "الموقع", "code magasin", "code local"],
  year: ["السنة", "سنة", "année", "annee"],
  seizingAuthority: [
    "السلطة التي قامت بالحجز",
    "الجهة التي قامت بالحجز",
    "autorité",
    "autorite",
    "autorité de saisie",
    "الجهة",
  ],
  seizurePvNumber: [
    "رقم المحضر",
    "n° pv",
    "pv",
    "numéro de procès-verbal",
    "numero de proces-verbal",
  ],
  notes: ["الحالة", "الملاحظات", "ملاحظات", "remarques", "état", "etat", "observations"],
  ownerPhone: ["هاتف", "رقم الهاتف", "تليفون", "téléphone", "telephone", "tel"],
  brand: ["الماركة", "marque"],
  model: ["الموديل", "modèle", "modele"],
  color: ["اللون", "couleur"],
};

/** Renvoie le champ Convex correspondant à un entête, sinon null. */
export function matchHeader(header: string): keyof typeof COLUMN_ALIASES | null {
  const h = normHeader(header);
  for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
    if (aliases.some((a) => normHeader(a) === h)) return field;
  }
  return null;
}

/** Liste des champs mappables (ordre d'affichage dans l'UI de mapping). */
export const MAPPABLE_FIELDS = Object.keys(
  COLUMN_ALIASES,
) as Array<keyof typeof COLUMN_ALIASES>;

/** Entête canonique reconnu par matchHeader pour chaque champ (1er alias). */
export function canonicalHeaderFor(field: string): string {
  const aliases = COLUMN_ALIASES[field];
  return aliases ? aliases[0] : field;
}

/**
 * Applique un mappage manuel colonne → champ : les colonnes choisies par
 * l'admin sont recopiées sous leur entête canonique ; les colonnes mappées
 * sont retirées du pass-through (pas de double détection auto).
 * mapping : { champ: entête du fichier } — absent = détection auto.
 */
export function applyColumnMapping(
  rows: Array<Record<string, unknown>>,
  mapping: Record<string, string | undefined>,
): Array<Record<string, unknown>> {
  const assigned = new Map(
    Object.entries(mapping).filter(([, col]) => !!col) as Array<
      [string, string]
    >,
  );
  if (assigned.size === 0) return rows;
  const mappedColumns = new Set(assigned.values());

  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [header, value] of Object.entries(row)) {
      if (!mappedColumns.has(header)) out[header] = value;
    }
    for (const [field, col] of assigned) {
      out[canonicalHeaderFor(field)] = row[col] ?? "";
    }
    return out;
  });
}

/**
 * Inférence de la catégorie à partir d'un texte (فئة المحجوز, tableau 2…).
 * Règles (dans l'ordre) :
 *  - "سيارة" / "شاحنة" / "حافلة" / "نقل"        -> automobile
 *  - "دراجة هوائية"                             -> velo
 *  - "دراجة" + "نارية/تارية/طارية"              -> moto
 *  - "Vespa" / "Peugeot 103"                    -> moto
 *  - "كهرومنزلية"                               -> electromenager
 *  - "آلات" / "معدات"                           -> outil
 *  - sinon                                      -> autre
 */
export function inferCategory(text: string | undefined): Category {
  const t = (text ?? "").toLowerCase();

  if (
    t.includes("سيارة") ||
    t.includes("شاحنة") ||
    t.includes("حافلة") ||
    t.includes("نقل")
  ) {
    return "automobile";
  }
  if (t.includes("دراجة هوائية")) return "velo";
  if (
    t.includes("دراجة") &&
    (t.includes("نارية") || t.includes("تارية") || t.includes("طارية"))
  ) {
    return "moto";
  }
  if (t.includes("vespa") || t.includes("peugeot 103")) return "moto";
  if (t.includes("كهرومنزلية") || t.includes("électroménager") || t.includes("electromenager")) {
    return "electromenager";
  }
  if (t.includes("آلات") || t.includes("معدات") || t.includes("outil")) return "outil";
  return "autre";
}

/**
 * Construit la table code → catégorie depuis un tableau de codes
 * (tableau 2 : "الرمز" + "الفئة"). Ex : VR/سيارة -> automobile.
 */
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

/** Résout la catégorie : code (tableau 2) > فئة المحجوز > désignation. */
export function resolveCategory(
  code: string | undefined,
  categoryLabel: string | undefined,
  label: string | undefined,
  codeMap: Record<string, Category> = {},
): Category {
  if (code) {
    const mapped = codeMap[code.trim().toUpperCase()];
    if (mapped) return mapped;
  }
  if (categoryLabel) return inferCategory(categoryLabel);
  return inferCategory(label);
}

/**
 * Convertit une valeur de cellule Excel en timestamp ms.
 * Gère : Date natif (xlsx), serial Excel (nombre), "dd/mm/yyyy",
 * "yyyy-mm-dd", et dates textuelles courantes. Renvoie undefined si absente
 * ou illisible (l'entrée prendra alors la date du jour).
 */
export function parseExcelDate(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;

  // Date JS native (xlsx convertit déjà les dates si cellDates: true)
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.getTime();
  }

  // Nombre : soit timestamp ms, soit serial Excel (epoch 1900)
  if (typeof value === "number" && Number.isFinite(value)) {
    // Timestamp ms plausible (après 2000)
    if (value > 946_684_800_000) return value;
    // Serial Excel : jours depuis 1899-12-30 (midi local pour cohérence
    // avec les autres formats parsés).
    if (value > 20_000 && value < 100_000) {
      const base = new Date(1899, 11, 30, 12, 0, 0).getTime();
      return base + value * 86_400_000;
    }
    return undefined;
  }

  const s = String(value).trim();
  if (!s) return undefined;

  // dd/mm/yyyy ou dd-mm-yyyy
  const dmy = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})/);
  if (dmy) {
    const [, d, m, y] = dmy;
    const ts = new Date(Number(y), Number(m) - 1, Number(d), 12, 0, 0).getTime();
    return Number.isNaN(ts) ? undefined : ts;
  }

  // yyyy-mm-dd
  const ymd = s.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})/);
  if (ymd) {
    const [, y, m, d] = ymd;
    const ts = new Date(Number(y), Number(m) - 1, Number(d), 12, 0, 0).getTime();
    return Number.isNaN(ts) ? undefined : ts;
  }

  // Dernier recours : parsing natif
  const native = new Date(s).getTime();
  return Number.isNaN(native) ? undefined : native;
}

/** Document prêt à être inséré dans la table `items` (contrat mutation). */
export type ItemInsert = {
  reference: string;
  label: string;
  category: Category;
  ownerName: string;
  plateNumber?: string;
  brand?: string;
  model?: string;
  color?: string;
  notes?: string;
  ownerPhone?: string;
  seizingAuthority?: string;
  seizurePvNumber?: string;
  enteredAt: number;
  locationCode?: string; // résolu en locationId côté serveur (tableau 3)
};

/** Item mappé avec champs internes (résolution catégorie / référence). */
export type MappedItem = ItemInsert & {
  categoryLabel?: string; // فئة المحجوز
  categoryCode?: string; // رمز الفئة
  year?: number; // السنة
};

/** Clés acceptées par le validator de la mutation (tout le reste est strippé). */
const DB_KEYS = [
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
] as const;

/** Retire les champs internes avant l'appel mutation (sinon 400 Convex). */
export function toDbItems(items: MappedItem[]): ItemInsert[] {
  return items.map((it) => {
    const out: Record<string, unknown> = {};
    for (const k of DB_KEYS) {
      if (it[k] !== undefined) out[k] = it[k];
    }
    return out as unknown as ItemInsert;
  });
}

/** Résultat du mapping d'une feuille Excel. */
export type MapResult = {
  items: MappedItem[];
  skipped: Array<{ row: number; reason: string }>;
};

/** La ligne contient-elle au moins une donnée reconnue ? */
function hasAnyData(mapped: Partial<MappedItem>): boolean {
  return Object.values(mapped).some((v) => v !== undefined);
}

/**
 * Mappe les lignes d'une feuille (tableau 1) vers le schéma Convex.
 * - Catégorie : code (رمز الفئة via `categoryCodes`) > فئة المحجوز > désignation.
 * - Référence : "الرقم الفندى-رمز الفئة-السنة" (ex: 1-CLR-2007), sinon auto.
 * - Emplacement : رمز الموقع normalisé, résolu en locationId côté serveur.
 */
export function mapRowsToItems(
  rowsRaw: Array<Record<string, unknown>>,
  options: {
    now?: number;
    currentCount?: number;
    /** Table code → catégorie issue du tableau 2 du classeur. */
    categoryCodes?: Record<string, Category>;
    /** Mappage manuel admin : { champ: colonne du fichier }. */
    columnMapping?: Record<string, string | undefined>;
  } = {},
): MapResult {
  const now = options.now ?? Date.now();
  const base = options.currentCount ?? 0;
  const codeMap = options.categoryCodes ?? {};
  const rows = options.columnMapping
    ? applyColumnMapping(rowsRaw, options.columnMapping)
    : rowsRaw;
  const items: MappedItem[] = [];
  const skipped: Array<{ row: number; reason: string }> = [];

  rows.forEach((row, idx) => {
    const mapped: Partial<MappedItem> = {};
    for (const [header, value] of Object.entries(row)) {
      const field = matchHeader(header);
      if (!field) continue;
      if (field === "enteredAt") {
        const ts = parseExcelDate(value);
        if (ts !== undefined) mapped.enteredAt = ts;
        continue;
      }
      if (field === "year") {
        const n = parseInt(cleanCell(value) ?? "", 10);
        if (!Number.isNaN(n) && n > 1900 && n < 2200) mapped.year = n;
        continue;
      }
      const clean = cleanCell(value);
      if (clean !== undefined) {
        (mapped as Record<string, unknown>)[field] = clean;
      }
    }

    if (!hasAnyData(mapped)) return; // ligne totalement vide : ignorée

    const rowNumber = idx + 2; // +2 : entête + index 0
    const label = mapped.label?.trim();
    const categoryLabel = mapped.categoryLabel?.trim();
    if (!label && !categoryLabel) {
      skipped.push({ row: rowNumber, reason: "libellé manquant (نوع المحجوز)" });
      return;
    }

    // Catégorie : code > فئة المحجوز > désignation
    const category = resolveCategory(
      mapped.categoryCode,
      categoryLabel,
      label,
      codeMap,
    );

    // Référence : "n°-code-année" (ex: 1-CLR-2007) sinon auto BS-AAAA-NNNN
    const serial = mapped.reference?.trim();
    const catCode = mapped.categoryCode?.trim().toUpperCase();
    const composed = [serial, catCode, mapped.year !== undefined ? String(mapped.year) : undefined]
      .filter(Boolean)
      .join("-");
    const reference =
      composed && serial
        ? composed
        : `BS-${new Date(now).getFullYear()}-${String(base + items.length + 1).padStart(4, "0")}`;

    // Date d'entrée : bornée au présent (dates futures rejetées)
    const enteredAt =
      mapped.enteredAt !== undefined && mapped.enteredAt <= now
        ? mapped.enteredAt
        : now;

    // Désignation : نوع المحجوز, sinon فئة المحجوز (l'année est portée
    // par la référence composée, pas par le libellé)
    const labelWithYear = label || categoryLabel || "Bien importé";

    items.push({
      reference,
      label: labelWithYear,
      category,
      ownerName: mapped.ownerName?.trim() || UNKNOWN_OWNER,
      enteredAt,
      plateNumber: mapped.plateNumber,
      brand: mapped.brand,
      model: mapped.model,
      color: mapped.color,
      notes: mapped.notes,
      ownerPhone: mapped.ownerPhone,
      seizingAuthority: mapped.seizingAuthority,
      seizurePvNumber: mapped.seizurePvNumber,
      locationCode: mapped.locationCode?.trim().toUpperCase(),
      // Champs internes (strippés par toDbItems avant la mutation)
      categoryLabel: categoryLabel || undefined,
      categoryCode: catCode,
      year: mapped.year,
    });
  });

  return { items, skipped };
}
