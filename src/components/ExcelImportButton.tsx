import { Button } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import { useI18n } from "@/i18n/I18nContext";
import { mapRowsToItems } from "@/lib/excel-import";
import { useMutation } from "convex/react";
import { Loader2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import * as XLSX from "xlsx";

/**
 * Bouton « Importer Excel » : lit un fichier .xlsx / .xls (SheetJS),
 * mappe les colonnes arabes/français vers le schéma `items` puis insère
 * les enregistrements via la mutation Convex `insertBatch`.
 */
export function ExcelImportButton() {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(false);
  const insertBatch = useMutation(api.assets.insertBatch);

  const handleFile = async (file: File) => {
    setLoading(true);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { cellDates: true });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!sheet) {
        throw new Error("Feuille introuvable dans le fichier Excel");
      }
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: "",
      });

      const { items, skipped } = mapRowsToItems(rows);
      if (items.length === 0) {
        throw new Error(
          "Aucune ligne exploitable trouvée (colonnes « نوع المحجوز / Libellé » requises)",
        );
      }

      const result = await insertBatch({ items });

      toast.success(`${result.inserted} bien(s) importé(s) depuis Excel`);
      if (skipped.length > 0) {
        toast.warning(
          `${skipped.length} ligne(s) ignorée(s) : ${skipped
            .slice(0, 3)
            .map((s) => `ligne ${s.row} (${s.reason})`)
            .join(", ")}${skipped.length > 3 ? "…" : ""}`,
        );
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Échec de l'import du fichier Excel",
      );
    } finally {
      setLoading(false);
      // Permet de réimporter le même fichier
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />
      <Button
        type="button"
        variant="outline"
        className="gap-2 shadow-card"
        disabled={loading}
        onClick={() => inputRef.current?.click()}
      >
        {loading ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <Upload className="size-4" />
        )}
        {t("importExcel")}
      </Button>
    </>
  );
}
