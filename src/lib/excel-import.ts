import type { Category } from "@/convex/schema";

/**
 * Mapping des fichiers Excel (.xlsx / .xls) vers le schéma Convex `items`.
 *
 * Les colonnes du fichier peuvent être en arabe ou en français ; la
 * correspondance est faite de façon tolérante (normalisation des entêtes).
 *
 * Colonnes reconnues :
 *  - "رقم التسجيل" ou "N°"                    -> reference (obligatoire, auto si absent)
 *  - "نوع المحجوز" ou "Libellé"               -> label
 *  - "صاحب المحجوز" ou "Propriétaire"         -> ownerName (défaut "Inconnu")
 *  - "تاريخ الحجز" ou "Date"                  -> enteredAt (timestamp ms)
 *  - "الرقم المجمعي" ou "Plaque"              -> plateNumber
 *  - "السلطة التي قامت بالحجز" ou "Autorité"  -> seizingAuthority
 *  - "رقم المحضر" ou "N° PV"                  -> seizurePvNumber
 *  - "الحالة" ou "Remarques"                  -> notes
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
  reference: ["رقم التسجيل", "رقم التسجيل ", "n°", "n° ", "n°.", "no", "numéro", "numero", "référence", "reference"],
  label: ["نوع المحجوز", "libellé", "libelle", "désignation", "designation", "type de bien"],
  ownerName: ["صاحب المحجوز", "propriétaire", "proprietaire", "nom du propriétaire", "nom"],
  enteredAt: ["تاريخ الحجز", "تاريخ", "date", "date de saisie", "date d'entrée", "date d'entree"],
  plateNumber: ["الرقم المجمعي", "الرقم التسلسلي", "plaque", "immatriculation", "n° plaque"],
  seizingAuthority: ["السلطة التي قامت بالحجز", "الجهة التي قامت بالحجز", "autorité", "autorite", "autorité de saisie", "الجهة"],
  seizurePvNumber: ["رقم المحضر", "n° pv", "n° pv ", "pv", "numéro de procès-verbal", "numero de proces-verbal"],
  notes: ["الحالة", "ملاحظات", "remarques", "état", "etat", "observations"],
  ownerPhone: ["هاتف", "تليفون", "téléphone", "telephone", "tel", "n° téléphone"],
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

/**
 * Inférence de la catégorie à partir du texte "نوع المحجوز".
 * Règles (dans l'ordre) :
 *  - "سيارة" / "شاحنة"                          -> automobile
 *  - "دراجة نارية" / "Vespa" / "Peugeot 103"    -> moto
 *  - "دراجة هوائية"                             -> velo
 *  - "آلات كهرومنزلية"                          -> electromenager
 *  - "آلات" / "معدات"                           -> outil
 *  - sinon                                      -> autre
 */
export function inferCategory(text: string | undefined): Category {
  const t = (text ?? "").toLowerCase();

  if (t.includes("سيارة") || t.includes("شاحنة")) return "automobile";
  if (t.includes("دراجة نارية") || t.includes("vespa") || t.includes("peugeot 103")) {
    return "moto";
  }
  if (t.includes("دراجة هوائية")) return "velo";
  if (t.includes("كهرومنزلية") || t.includes("électroménager") || t.includes("electromenager")) {
    return "electromenager";
  }
  if (t.includes("آلات") || t.includes("معدات") || t.includes("outil")) return "outil";
  return "autre";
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

/** Document prêt à être inséré dans la table `items`. */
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
  status: "en_stock";
};

/** Résultat du mapping d'une feuille Excel. */
export type MapResult = {
  items: ItemInsert[];
  skipped: Array<{ row: number; reason: string }>;
};

/** Colonnes minimales pour accepter une ligne : référence OU libellé. */
function hasAnyData(mapped: Partial<ItemInsert>): boolean {
  return Object.values(mapped).some((v) => v !== undefined);
}

/**
 * Mappe les lignes d'une feuille (tableau d'objets clé=entête) vers le
 * schéma Convex. Les lignes totalement vides sont ignorées ; les lignes
 * sans libellé ni référence sont signalées dans `skipped`.
 */
export function mapRowsToItems(
  rows: Array<Record<string, unknown>>,
  options: { now?: number; currentCount?: number } = {},
): MapResult {
  const now = options.now ?? Date.now();
  const base = options.currentCount ?? 0;
  const items: ItemInsert[] = [];
  const skipped: Array<{ row: number; reason: string }> = [];

  rows.forEach((row, idx) => {
    const mapped: Partial<ItemInsert> = {};
    for (const [header, value] of Object.entries(row)) {
      const field = matchHeader(header);
      if (!field) continue;
      if (field === "enteredAt") {
        const ts = parseExcelDate(value);
        if (ts !== undefined) mapped.enteredAt = ts;
        continue;
      }
      const clean = cleanCell(value);
      if (clean !== undefined) {
        (mapped as Record<string, unknown>)[field] = clean;
      }
    }

    if (!hasAnyData(mapped)) return; // ligne totalement vide : ignorée silencieusement

    const rowNumber = idx + 2; // +2 : entête + index 0
    const label = mapped.label?.trim();
    if (!label) {
      skipped.push({ row: rowNumber, reason: "libellé manquant (نوع المحجوز)" });
      return;
    }

    const reference = mapped.reference?.trim() || `BS-${new Date(now).getFullYear()}-${String(base + items.length + 1).padStart(4, "0")}`;

    // Date d'entrée : bornée au présent (les dates futures du fichier sont rejetées)
    const enteredAt =
      mapped.enteredAt !== undefined && mapped.enteredAt <= now
        ? mapped.enteredAt
        : now;

    items.push({
      reference,
      label,
      category: inferCategory(label),
      ownerName: mapped.ownerName?.trim() || UNKNOWN_OWNER,
      enteredAt,
      status: "en_stock",
      plateNumber: mapped.plateNumber,
      brand: mapped.brand,
      model: mapped.model,
      color: mapped.color,
      notes: mapped.notes,
      ownerPhone: mapped.ownerPhone,
      seizingAuthority: mapped.seizingAuthority,
      seizurePvNumber: mapped.seizurePvNumber,
    });
  });

  return { items, skipped };
}
