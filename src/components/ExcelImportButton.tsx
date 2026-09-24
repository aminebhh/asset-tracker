import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/convex/_generated/api";
import { useI18n } from "@/i18n/I18nContext";
import type { TranslationKey } from "@/i18n/translations";
import {
  ColumnMappingEditor,
  guessMapping,
  type ColumnMapping,
} from "@/components/ColumnMappingEditor";
import { useAuth } from "@/hooks/use-auth";
import { toDbItems } from "@/lib/excel-import";
import {
  analyzeWorkbook,
  detectTable,
  listSheets,
  previewImport,
  type SheetTable,
} from "@/lib/excel-import-wizard";
import { useMutation } from "convex/react";
import {
  ArrowLeft,
  CheckCircle2,
  FileSpreadsheet,
  Layers,
  Loader2,
  MapPin,
  Table2,
  Upload,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import * as XLSX from "xlsx";

/**
 * Assistant d'import Excel en 3 étapes :
 *   1. Classeur — choix du fichier .xlsx / .xls
 *   2. Feuille  — sélection de la feuille principale (tableau 1)
 *   3. Tableau  — aperçu du mapping, confirmation
 *
 * Les tables de codes (tableau 2 « الفئة » → catégorie, tableau 3
 * « المغازة » → magasins) sont détectées automatiquement dans tout le
 * classeur. L'insertion se fait via la mutation Convex `insertBatch`
 * (réservée ADMIN).
 */

type Step = 1 | 2 | 3;

const STEPS: Array<{ n: Step; labelKey: TranslationKey; icon: typeof Upload }> = [
  { n: 1, labelKey: "importStepWorkbook", icon: FileSpreadsheet },
  { n: 2, labelKey: "importStepSheet", icon: Layers },
  { n: 3, labelKey: "importStepTable", icon: Table2 },
];

const CATEGORY_LABEL_KEYS: Record<string, TranslationKey> = {
  automobile: "catAutomobile",
  moto: "catMoto",
  velo: "catVelo",
  electromenager: "catElectromenager",
  outil: "catOutil",
  autre: "catAutre",
};

export function ExcelImportButton() {
  const { t } = useI18n();
  const { user } = useAuth();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const insertBatch = useMutation(api.assets.insertBatch);
  const isAdmin = user?.role === "admin";

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>(1);
  const [loading, setLoading] = useState(false);
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [sheetName, setSheetName] = useState<string>("");
  const [inserting, setInserting] = useState(false);

  // Tables de codes détectées automatiquement (tableaux 2 & 3)
  const analysis = useMemo(() => {
    if (!workbook) return null;
    return analyzeWorkbook(workbook);
  }, [workbook]);

  const sheetSummaries = useMemo(
    () => (workbook ? listSheets(workbook) : []),
    [workbook],
  );

  const table = useMemo<SheetTable | null>(() => {
    if (!workbook || !sheetName) return null;
    const sheet = workbook.Sheets[sheetName];
    return sheet ? detectTable(sheet) : null;
  }, [workbook, sheetName]);

  const [columnMapping, setColumnMapping] = useState<ColumnMapping>({});

  const preview = useMemo(() => {
    if (!table) return null;
    try {
      return previewImport(table, {
        categoryCodes: analysis?.categoryMap,
        columnMapping,
      });
    } catch {
      return null;
    }
  }, [table, analysis, columnMapping]);

  const reset = () => {
    setWorkbook(null);
    setFileName("");
    setSheetName("");
    setStep(1);
    setLoading(false);
    setInserting(false);
  };

  const close = () => {
    setOpen(false);
    reset();
  };

  const handleFile = async (file: File) => {
    setLoading(true);
    setFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { cellDates: true });
      if (wb.SheetNames.length === 0) {
        throw new Error(t("importNoSheets"));
      }
      setWorkbook(wb);
      // Pré-sélection de la première feuille (tableau principal le plus probable)
      setSheetName(wb.SheetNames[0]);
      setColumnMapping({});
      setStep(2);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("importReadError"));
      setFileName("");
    } finally {
      setLoading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleConfirm = async () => {
    if (!preview || preview.items.length === 0) return;
    setInserting(true);
    try {
      const result = await insertBatch({ items: toDbItems(preview.items) });
      toast.success(`${result.inserted} ${t("importInsertedSuffix")}`);
      if (preview.skipped.length > 0) {
        toast.warning(`${preview.skipped.length} ${t("importSkippedSuffix")}`);
      }
      close();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t("importInsertError"),
      );
      setInserting(false);
    }
  };

  const locationsFound = analysis
    ? Object.keys(analysis.locationMap).length
    : 0;
  const categoriesFound = analysis
    ? Object.keys(analysis.categoryMap).length
    : 0;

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
        onClick={() => {
          reset();
          setOpen(true);
          // Étape 1 : ouvre directement le sélecteur de classeur
          setTimeout(() => inputRef.current?.click(), 0);
        }}
      >
        <Upload className="size-4" />
        {t("importExcel")}
      </Button>

      <Dialog open={open} onOpenChange={(v) => (v ? setOpen(true) : close())}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="size-5 text-primary" />
              {t("importTitle")}
            </DialogTitle>
            <DialogDescription>{t("importSubtitle")}</DialogDescription>
          </DialogHeader>

          {/* Stepper */}
          <div className="flex items-center gap-2">
            {STEPS.map((s, i) => {
              const active = step === s.n;
              const done = step > s.n;
              return (
                <div key={s.n} className="flex flex-1 items-center gap-2">
                  <span
                    className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "bg-primary/10 text-primary"
                        : done
                          ? "text-muted-foreground"
                          : "text-muted-foreground/60"
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="size-3.5 text-primary" />
                    ) : (
                      <s.icon className="size-3.5" />
                    )}
                    <span className="hidden sm:inline">{t(s.labelKey)}</span>
                  </span>
                  {i < STEPS.length - 1 && (
                    <div className="h-px flex-1 bg-border" />
                  )}
                </div>
              );
            })}
          </div>

          {/* Étape 1 : classeur */}
          {step === 1 && (
            <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed p-8 text-center">
              <div className="flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <FileSpreadsheet className="size-6" />
              </div>
              <div>
                <p className="text-sm font-medium">{t("importChooseFile")}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("importFormats")}
                </p>
              </div>
              <Button
                type="button"
                className="gap-2"
                onClick={() => inputRef.current?.click()}
                disabled={loading}
              >
                {loading ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Upload className="size-4" />
                )}
                {loading ? t("importReading") : t("importBrowse")}
              </Button>
            </div>
          )}

          {/* Étape 2 : feuille */}
          {step === 2 && workbook && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs">
                <span className="flex min-w-0 items-center gap-2">
                  <FileSpreadsheet className="size-3.5 shrink-0 text-primary" />
                  <span className="truncate font-medium">{fileName}</span>
                </span>
                <Badge variant="secondary">
                  {sheetSummaries.length} {t("importSheetsCount")}
                </Badge>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="sheet-select">{t("importPickSheet")}</Label>
                <Select value={sheetName} onValueChange={setSheetName}>
                  <SelectTrigger id="sheet-select">
                    <SelectValue placeholder={t("importPickSheet")} />
                  </SelectTrigger>
                  <SelectContent>
                    {sheetSummaries.map((s) => (
                      <SelectItem key={s.name} value={s.name}>
                        {s.name} — {s.rowEstimate} {t("importRowsUnit")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Tables de codes détectées (tableaux 2 & 3) */}
              {(categoriesFound > 0 || locationsFound > 0) && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-primary/5 px-3 py-2 text-xs">
                  {categoriesFound > 0 && (
                    <Badge variant="outline" className="gap-1">
                      <Table2 className="size-3" />
                      {categoriesFound} {t("importCategoriesFound")}
                    </Badge>
                  )}
                  {locationsFound > 0 && (
                    <Badge variant="outline" className="gap-1">
                      <MapPin className="size-3" />
                      {locationsFound} {t("importLocationsFound")}
                    </Badge>
                  )}
                </div>
              )}

              {table ? (
                <div className="rounded-lg border p-3 text-xs text-muted-foreground">
                  <p className="flex items-center gap-2">
                    <Table2 className="size-3.5 text-primary" />
                    {t("importDetectedTable")
                      .replace("{rows}", String(preview?.items.length ?? 0))
                      .replace("{cols}", String(table.headerLabels.length))}
                  </p>
                  {preview && preview.skipped.length > 0 && (
                    <p className="mt-1 text-amber-600 dark:text-amber-400">
                      {preview.skipped.length} {t("importSkippedSuffix")}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-destructive">
                  {t("importNoTableFound")}
                </p>
              )}
            </div>
          )}

          {/* Étape 3 : tableau + aperçu */}
          {step === 3 && (
            <div className="flex flex-col gap-3">
              {isAdmin && table && (
                <ColumnMappingEditor
                  headerLabels={table.headerLabels}
                  mapping={columnMapping}
                  onChange={(m) => {
                    setColumnMapping(m);
                  }}
                />
              )}
              {preview && preview.items.length > 0 ? (
                <>
                  <div className="flex items-center gap-2 text-sm">
                    <CheckCircle2 className="size-4 text-primary" />
                    {t("importPreviewReady").replace(
                      "{rows}",
                      String(preview.items.length),
                    )}
                  </div>
                  <div className="max-h-64 overflow-auto rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-xs">
                            {t("thReference")}
                          </TableHead>
                          <TableHead className="text-xs">
                            {t("thDesignation")}
                          </TableHead>
                          <TableHead className="text-xs">
                            {t("importColCategory")}
                          </TableHead>
                          <TableHead className="text-xs">
                            {t("thPlate")}
                          </TableHead>
                          <TableHead className="text-xs">
                            {t("importColLocation")}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {preview.items.slice(0, 8).map((item, i) => (
                          <TableRow key={i}>
                            <TableCell className="whitespace-nowrap text-xs font-medium">
                              {item.reference}
                            </TableCell>
                            <TableCell className="max-w-40 truncate text-xs">
                              {item.label}
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline" className="text-[10px]">
                                {t(CATEGORY_LABEL_KEYS[item.category])}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs">
                              {item.plateNumber ?? "—"}
                            </TableCell>
                            <TableCell className="text-xs">
                              {item.locationCode
                                ? analysis?.locationMap[item.locationCode] ??
                                  item.locationCode
                                : "—"}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("importPreviewHint")}
                  </p>
                </>
              ) : (
                <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                  {t("importNothingMapped")}
                </div>
              )}
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            {step > 1 && (
              <Button
                type="button"
                variant="ghost"
                className="gap-2"
                onClick={() => setStep((step - 1) as Step)}
                disabled={inserting}
              >
                <ArrowLeft className="size-4" />
                {t("importBack")}
              </Button>
            )}
            {step === 2 && (
              <Button
                type="button"
                className="gap-2"
                disabled={!table}
                onClick={() => {
                  // Initialisation du mappage avec la détection auto
                  if (table) setColumnMapping(guessMapping(table.headerLabels));
                  setStep(3);
                }}
              >
                <Table2 className="size-4" />
                {t("importNext")}
              </Button>
            )}
            {step === 3 && (
              <Button
                type="button"
                className="gap-2"
                disabled={!preview || preview.items.length === 0 || inserting}
                onClick={() => void handleConfirm()}
              >
                {inserting ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="size-4" />
                )}
                {inserting
                  ? t("importInserting")
                  : t("importConfirm").replace(
                      "{rows}",
                      String(preview?.items.length ?? 0),
                    )}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
