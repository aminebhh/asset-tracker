import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useI18n } from "@/i18n/I18nContext";
import type { TranslationKey } from "@/i18n/translations";
import {
  MAPPABLE_FIELDS,
  canonicalHeaderFor,
  matchHeader,
} from "@/lib/excel-import";
import { RotateCcw, Wand2 } from "lucide-react";

/**
 * Mappage manuel des colonnes (ADMIN) : pour chaque champ `items`, choix de
 * la colonne du fichier Excel. « Auto » laisse la détection automatique
 * fonctionner (entêtes arabes/français) ; une colonne explicite prime.
 */

const FIELD_LABELS: Record<string, TranslationKey> = {
  reference: "mapFieldReference",
  label: "mapFieldLabel",
  categoryLabel: "mapFieldCategoryLabel",
  categoryCode: "mapFieldCategoryCode",
  ownerName: "mapFieldOwnerName",
  enteredAt: "mapFieldEnteredAt",
  plateNumber: "mapFieldPlateNumber",
  locationCode: "mapFieldLocationCode",
  year: "mapFieldYear",
  seizingAuthority: "mapFieldSeizingAuthority",
  seizurePvNumber: "mapFieldSeizurePvNumber",
  notes: "mapFieldNotes",
  ownerPhone: "mapFieldOwnerPhone",
  brand: "mapFieldBrand",
  model: "mapFieldModel",
  color: "mapFieldColor",
};

export type ColumnMapping = Record<string, string | undefined>;

/** Mappage initial : champs reconnus automatiquement dans les entêtes. */
export function guessMapping(headerLabels: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  for (const field of MAPPABLE_FIELDS) {
    const hit = headerLabels.find((h) => matchHeader(h) === field);
    if (hit) mapping[field] = hit;
  }
  return mapping;
}

export function ColumnMappingEditor({
  headerLabels,
  mapping,
  onChange,
}: {
  headerLabels: string[];
  mapping: ColumnMapping;
  onChange: (m: ColumnMapping) => void;
}) {
  const { t } = useI18n();

  const setField = (field: string, column: string | undefined) => {
    onChange({ ...mapping, [field]: column });
  };

  const autoCount = Object.values(mapping).filter(Boolean).length;

  return (
    <div className="rounded-lg border p-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <Label className="text-xs">{t("mapTitle")}</Label>
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="text-[10px]">
            {autoCount}/{MAPPABLE_FIELDS.length}
          </Badge>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 text-xs"
            onClick={() => onChange(guessMapping(headerLabels))}
          >
            <Wand2 className="size-3" />
            {t("mapAuto")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 text-xs"
            onClick={() => onChange({})}
          >
            <RotateCcw className="size-3" />
            {t("mapReset")}
          </Button>
        </div>
      </div>
      <div className="grid max-h-56 gap-2 overflow-auto pe-1 sm:grid-cols-2">
        {MAPPABLE_FIELDS.map((field) => (
          <div key={field} className="grid gap-1">
            <Label className="text-[11px] text-muted-foreground">
              {FIELD_LABELS[field]
                ? t(FIELD_LABELS[field])
                : canonicalHeaderFor(field)}
            </Label>
            <Select
              value={mapping[field] ?? "__auto"}
              onValueChange={(v) =>
                setField(field, v === "__auto" ? undefined : v)
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__auto">{t("mapAutoDetect")}</SelectItem>
                {headerLabels
                  .filter((h) => !h.startsWith("__col_"))
                  .map((h) => (
                    <SelectItem key={h} value={h}>
                      {h}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
    </div>
  );
}
