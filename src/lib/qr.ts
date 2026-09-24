import QRCode from "qrcode";
import type { TranslationKey } from "@/i18n/translations";
import { translations, type Lang } from "@/i18n/translations";

/**
 * QR codes des biens — génération, impression et recherche.
 *
 * Le contenu du QR est l'URL de recherche : /?qr=<reference>
 * (scannable depuis le mobile, ouvre la fiche du bien sur l'appareil).
 */

export function qrPayload(reference: string): string {
  if (typeof window === "undefined") return reference;
  const base = window.location.origin + window.location.pathname;
  return `${base}?qr=${encodeURIComponent(reference)}`;
}

/** Génère une data-URL PNG du QR code (usage : <img src> et impression). */
export async function generateQrDataUrl(
  reference: string,
  options: { size?: number; dark?: string; light?: string } = {},
): Promise<string> {
  const size = options.size ?? 220;
  return QRCode.toDataURL(qrPayload(reference), {
    errorCorrectionLevel: "M",
    margin: 1,
    width: size,
    color: {
      dark: options.dark ?? "#0f172a",
      light: options.light ?? "#ffffff",
    },
  });
}

/** Extrait une référence d'un texte scanné (URL ?qr= ou référence brute). */
export function parseQrPayload(text: string): string | null {
  const s = (text ?? "").trim();
  if (!s) return null;
  try {
    if (s.includes("?qr=")) {
      const url = new URL(s, window.location.origin);
      const qr = url.searchParams.get("qr");
      return qr ? qr.trim() : null;
    }
  } catch {
    // pas une URL — continue
  }
  return s;
}

/** Champ du tableau de recherche affiché pour chaque colonne (clés i18n). */
export type SearchColumnKey = TranslationKey;

const SEARCH_COLUMNS: Array<{ key: string; labelKey: TranslationKey }> = [
  { key: "reference", labelKey: "thReference" },
  { key: "label", labelKey: "thDesignation" },
  { key: "category", labelKey: "importColCategory" },
  { key: "plateNumber", labelKey: "thPlate" },
  { key: "ownerName", labelKey: "thOwner" },
  { key: "seizingAuthority", labelKey: "thAuthority" },
  { key: "seizurePvNumber", labelKey: "thPv" },
  { key: "enteredAt", labelKey: "thEntryDate" },
  { key: "locationLabel", labelKey: "thLocation" },
  { key: "status", labelKey: "thStatus" },
];

/** Colonnes du tableau de recherche (ordre + libellés traduits). */
export function searchColumns(lang: Lang): Array<{
  key: string;
  label: string;
}> {
  const dict = translations[lang] as Record<string, string>;
  return SEARCH_COLUMNS.map(({ key, labelKey }) => ({
    key,
    label: dict[labelKey] ?? labelKey,
  }));
}
