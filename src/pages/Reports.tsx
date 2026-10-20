import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AppHeader } from "@/components/AppHeader";
import { PrintHeader } from "@/components/PrintHeader";
import { usePrintStyles } from "@/hooks/use-print";
import { useI18n } from "@/i18n/I18nContext";
import type { TranslationKey } from "@/i18n/translations";
import { api } from "@/convex/_generated/api";
import { exportToXls } from "@/lib/export-xls";
import { useQuery } from "convex/react";
import {
  Download,
  PackageOpen,
  Printer,
  ScanSearch,
  FileSpreadsheet,
} from "lucide-react";
import { useMemo, useState } from "react";

type Category =
  | "automobile"
  | "moto"
  | "velo"
  | "electromenager"
  | "outil"
  | "autre";

function formatDate(ts: number, lang: string) {
  return new Date(ts).toLocaleDateString(lang === "ar" ? "ar-TN" : "fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function formatDateTime(ts: number, lang: string) {
  return new Date(ts).toLocaleString(lang === "ar" ? "ar-TN" : "fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const CATEGORY_KEYS: Record<Category, TranslationKey> = {
  automobile: "catAutomobile",
  moto: "catMoto",
  velo: "catVelo",
  electromenager: "catElectromenager",
  outil: "catOutil",
  autre: "catAutre",
};

const REASON_KEYS: Record<string, TranslationKey> = {
  restitution: "reasonRestitution",
  enlevement: "reasonEnlevement",
  transfert: "reasonTransfert",
  autre: "reasonAutre",
};

/** Bornes du filtre de période des mouvements : par défaut 01/01/1900 → aujourd'hui. */
const PERIOD_FROM_DEFAULT = "1900-01-01";

function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function Reports() {
  const { t, lang } = useI18n();
  const { printElement } = usePrintStyles();
  const [category, setCategory] = useState<string>("all");
  const [movementType, setMovementType] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState(PERIOD_FROM_DEFAULT);
  const [dateTo, setDateTo] = useState(todayIso());
  const [q, setQ] = useState("");

  const categoryArg = category === "all" ? undefined : (category as Category);
  const typeArg =
    movementType === "all"
      ? undefined
      : (movementType as "entree" | "sortie");

  const inventory = useQuery(api.assets.getInventory, {
    category: categoryArg,
  });
  const movements = useQuery(api.assets.getMovementsReport, {
    category: categoryArg,
    type: typeArg,
  });

  const filteredMovements = useMemo(() => {
    if (!movements) return undefined;
    // Filtre de période (écran + impression) : défaut 01/01/1900 → aujourd'hui.
    const from = dateFrom
      ? new Date(`${dateFrom}T00:00:00`).getTime()
      : Number(0);
    const to = dateTo
      ? new Date(`${dateTo}T23:59:59`).getTime()
      : Number.POSITIVE_INFINITY;
    const dateFiltered =
      Number.isNaN(from) && Number.isNaN(to)
        ? movements
        : movements.filter((m) => {
            if (!Number.isNaN(from) && m.at < from) return false;
            if (!Number.isNaN(to) && m.at > to) return false;
            return true;
          });
    if (!q.trim()) return dateFiltered;
    const needle = q.toLowerCase();
    return dateFiltered.filter((m) =>
      [
        m.itemReference,
        m.itemLabel,
        m.itemPlate,
        m.pvNumber,
        m.receiptNumber,
        m.ownerName,
        m.note,
      ].some((f) => typeof f === "string" && f.toLowerCase().includes(needle)),
    );
  }, [movements, q, dateFrom, dateTo]);

  const filteredInventory = useMemo(() => {
    if (!inventory) return undefined;
    const needle = q.toLowerCase().trim();
    const list = needle
      ? inventory.filter((i) =>
          [
            i.reference,
            i.label,
            i.plateNumber,
            i.brand,
            i.model,
            i.ownerName,
          ].some((f) => typeof f === "string" && f.toLowerCase().includes(needle)),
        )
      : inventory;
    // Tri par catégorie (automobile, moto, vélo…), puis par référence.
    const order = Object.keys(CATEGORY_KEYS) as Category[];
    return [...list].sort(
      (a, b) =>
        order.indexOf(a.category) - order.indexOf(b.category) ||
        a.reference.localeCompare(b.reference),
    );
  }, [inventory, q]);

  const catLabel = (c?: Category): string => (c ? t(CATEGORY_KEYS[c]) : "—");
  const locLabel = (l?: string | null): string => l ?? "—";

  const printSubtitle = [
    category !== "all"
      ? `${t("category")} : ${catLabel(categoryArg)}`
      : null,
    movementType !== "all"
      ? `${t("thType")} : ${movementType === "entree" ? t("entree") : t("sortie")}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  /** Sous-titre des mouvements imprimés : catégorie/type + période filtrée. */
  const movementsSubtitle = [
    category !== "all"
      ? `${t("category")} : ${catLabel(categoryArg)}`
      : null,
    movementType !== "all"
      ? `${t("thType")} : ${movementType === "entree" ? t("entree") : t("sortie")}`
      : null,
    `${t("period")} : ${dateFrom || "…"} → ${dateTo || "…"}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const handleExportInventory = () => {
    if (!filteredInventory) return;
    exportToXls({
      filename: "inventaire-fourriere-municipale",
      sheetName: t("xlsStockName"),
      title: t("printHeaderStock"),
      lang,
      headers: [
        { key: "reference", label: "thReference" },
        { key: "label", label: "thDesignation" },
        { key: "cat", label: "category" },
        { key: "plate", label: "thPlate" },
        { key: "brandmodel", label: "thBrandModel" },
        { key: "owner", label: "thOwner" },
        { key: "phone", label: "thPhone" },
        { key: "seizAuth", label: "fSeizingAuthority" },
        { key: "seizPv", label: "fSeizurePv" },
        { key: "location", label: "thLocation" },
        { key: "entryDate", label: "thEntryDate" },
      ],
      rows: filteredInventory.map((i) => ({
        reference: i.reference,
        label: i.label,
        cat: catLabel(i.category),
        plate: i.plateNumber ?? "",
        brandmodel: [i.brand, i.model].filter(Boolean).join(" "),
        owner: i.ownerName,
        phone: i.ownerPhone ?? "",
        seizAuth: i.seizingAuthority ?? "",
        seizPv: i.seizurePvNumber ?? "",
        location: locLabel(i.locationLabel),
        entryDate: formatDate(i.enteredAt, lang),
      })),
    });
  };

  const handleExportMovements = () => {
    if (!filteredMovements) return;
    exportToXls({
      filename: "mouvements-fourriere-municipale",
      sheetName: t("xlsMovementsName"),
      title: t("printHeaderMovements"),
      lang,
      headers: [
        { key: "date", label: "thDate" },
        { key: "type", label: "thType" },
        { key: "reference", label: "thReference" },
        { key: "item", label: "thItem" },
        { key: "cat", label: "category" },
        { key: "owner", label: "thOwner" },
        { key: "seizAuth", label: "fSeizingAuthority" },
        { key: "seizPv", label: "fSeizurePv" },
        { key: "reason", label: "reasonLabel" },
        { key: "exitDate", label: "thExitDate" },
        { key: "pv", label: "thPv" },
        { key: "receipt", label: "thReceipt" },
        { key: "note", label: "thNote" },
      ],
      rows: filteredMovements.map((m) => ({
        date: formatDateTime(m.at, lang),
        type: m.type === "entree" ? t("entree") : t("sortie"),
        reference: m.itemReference,
        item: m.itemLabel,
        cat: catLabel(m.itemCategory),
        owner: m.ownerName ?? "",
        seizAuth: m.seizingAuthority ?? "",
        seizPv: m.seizurePvNumber ?? "",
        reason:
          m.type === "sortie" && m.exitReason
            ? t(REASON_KEYS[m.exitReason] ?? "reasonAutre")
            : "",
        exitDate: m.exitDate ? formatDate(m.exitDate, lang) : "",
        pv: m.pvNumber ?? "",
        receipt: m.receiptNumber ?? "",
        note: m.note ?? "",
      })),
    });
  };

  return (
    <div className="min-h-screen bg-background">
      <AppHeader />

      <main className="mx-auto w-full max-w-6xl px-6 py-10">
        {/* Page heading */}
        <div>
          <p className="text-sm font-medium text-muted-foreground">
            {t("appName")}
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">
            {t("reportsTitle")}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {t("reportsSub")}
          </p>
        </div>

        {/* Filter bar */}
        <Card className="no-print mt-6 shadow-card">
          <CardContent className="p-5">
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("searchPlaceholder")}
                className="h-10 flex-1"
              />
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="h-10 w-full md:w-52">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("allCategories")}</SelectItem>
                  {(Object.keys(CATEGORY_KEYS) as Category[]).map((c) => (
                    <SelectItem key={c} value={c}>
                      {t(CATEGORY_KEYS[c])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={movementType} onValueChange={setMovementType}>
                <SelectTrigger className="h-10 w-full md:w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("allTypes")}</SelectItem>
                  <SelectItem value="entree">{t("entree")}</SelectItem>
                  <SelectItem value="sortie">{t("sortie")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <Tabs defaultValue="stock" className="mt-6">
          <TabsList className="no-print">
            <TabsTrigger value="stock">{t("tabStock")}</TabsTrigger>
            <TabsTrigger value="movements">{t("tabMovements")}</TabsTrigger>
          </TabsList>

          {/* ===== Stock / inventaire ===== */}
          <TabsContent value="stock">
            <Card className="shadow-card">
              <CardHeader className="flex-row items-start justify-between space-y-0 pb-3">
                <div>
                  <CardTitle className="text-base">{t("invTitle")}</CardTitle>
                  <CardDescription>{t("invDesc")}</CardDescription>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={handleExportInventory}
                    disabled={!filteredInventory?.length}
                  >
                    <FileSpreadsheet className="size-4" />
                    {t("exportXls")}
                  </Button>
                  <Button
                    size="sm"
                    className="gap-1.5"
                    onClick={() => printElement()}
                  >
                    <Printer className="size-4" />
                    {t("print")}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="px-0 pb-2">
                <div className="print-area">
                  <div className="hidden print:block">
                    <PrintHeader title={t("printHeaderStock")} note={printSubtitle} />
                  </div>
                  {filteredInventory === undefined ? (
                    <div className="px-6 py-10 text-center text-sm text-muted-foreground">
                      …
                    </div>
                  ) : filteredInventory.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 py-12 text-center">
                      <div className="flex size-12 items-center justify-center rounded-2xl bg-muted">
                        <ScanSearch className="size-6 text-muted-foreground" />
                      </div>
                      <p className="font-medium">{t("noData")}</p>
                    </div>
                  ) : (
                    <>
                      <p className="px-6 pb-2 text-xs text-muted-foreground">
                        {filteredInventory.length} {t("itemCount")}
                      </p>
                      <Table>
                        <TableHeader>
                          <TableRow className="hover:bg-transparent">
                            <TableHead className="pl-6">
                              {t("thReference")}
                            </TableHead>
                            <TableHead>{t("thDesignation")}</TableHead>
                            <TableHead>
                              {t("category")}
                            </TableHead>
                            <TableHead>
                              {t("thPlate")}
                            </TableHead>
                            <TableHead>{t("thBrandModel")}</TableHead>
                            <TableHead>{t("fColor")}</TableHead>
                            <TableHead>{t("thPhone")}</TableHead>
                            <TableHead>
                              {t("thOwner")}
                            </TableHead>
                            <TableHead>
                              {t("fSeizingAuthority")}
                            </TableHead>
                            <TableHead>
                              {t("fSeizurePv")}
                            </TableHead>
                            <TableHead>
                              {t("thLocation")}
                            </TableHead>
                            <TableHead className="pr-6 text-end">
                              {t("thEntryDate")}
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredInventory.map((i) => (
                            <TableRow key={i._id}>
                              <TableCell className="pl-6 font-mono text-xs text-muted-foreground">
                                {i.reference}
                              </TableCell>
                              <TableCell>
                                <p className="font-medium">{i.label}</p>
                                {i.notes && (
                                  <p className="text-xs text-muted-foreground">
                                    {i.notes}
                                  </p>
                                )}
                              </TableCell>
                              <TableCell>
                                {catLabel(i.category)}
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                {i.plateNumber ?? "—"}
                              </TableCell>
                              <TableCell className="text-xs">
                                {[i.brand, i.model].filter(Boolean).join(" ") || "—"}
                              </TableCell>
                              <TableCell className="text-xs">
                                {i.color ?? "—"}
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                {i.ownerPhone ?? "—"}
                              </TableCell>
                              <TableCell className="text-sm">
                                {i.ownerName}
                              </TableCell>
                              <TableCell className="text-sm">
                                {i.seizingAuthority ?? "—"}
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                {i.seizurePvNumber ?? "—"}
                              </TableCell>
                              <TableCell className="text-sm">
                                {locLabel(i.locationLabel)}
                              </TableCell>
                              <TableCell className="pr-6 text-end text-sm">
                                {formatDate(i.enteredAt, lang)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ===== Mouvements ===== */}
          <TabsContent value="movements">
            <Card className="shadow-card">
              <CardHeader className="flex-row items-start justify-between space-y-0 pb-3">
                <div>
                  <CardTitle className="text-base">
                    {t("tabMovements")}
                  </CardTitle>
                  <CardDescription>{t("reportsSub")}</CardDescription>
                </div>
                <div className="flex flex-wrap items-end justify-end gap-2">
                  {/* Filtre de période — écran uniquement ; imprimé via le sous-titre */}
                  <label className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                    <span>{t("periodFrom")}</span>
                    <Input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className="h-9 w-36"
                    />
                  </label>
                  <label className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                    <span>{t("periodTo")}</span>
                    <Input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className="h-9 w-36"
                    />
                  </label>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={handleExportMovements}
                    disabled={!filteredMovements?.length}
                  >
                    <Download className="size-4" />
                    {t("exportXls")}
                  </Button>
                  <Button
                    size="sm"
                    className="gap-1.5"
                    onClick={() => printElement()}
                  >
                    <Printer className="size-4" />
                    {t("print")}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="px-0 pb-2">
                <div className="print-area">
                  <div className="hidden print:block">
                    <PrintHeader title={t("printHeaderMovements")} note={movementsSubtitle} />
                  </div>
                  {filteredMovements === undefined ? (
                    <div className="px-6 py-10 text-center text-sm text-muted-foreground">
                      …
                    </div>
                  ) : filteredMovements.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 py-12 text-center">
                      <div className="flex size-12 items-center justify-center rounded-2xl bg-muted">
                        <PackageOpen className="size-6 text-muted-foreground" />
                      </div>
                      <p className="font-medium">{t("noData")}</p>
                    </div>
                  ) : (
                    <>
                      <p className="px-6 pb-2 text-xs text-muted-foreground">
                        {filteredMovements.length} {t("movementCount")}
                      </p>
                      <Table>
                        <TableHeader>
                          <TableRow className="hover:bg-transparent">
                            <TableHead className="pl-6">{t("thDate")}</TableHead>
                            <TableHead>{t("thType")}</TableHead>
                            <TableHead>
                              {t("thReference")}
                            </TableHead>
                            <TableHead>{t("thItem")}</TableHead>
                            <TableHead>{t("category")}</TableHead>
                            <TableHead>{t("thOwner")}</TableHead>
                            <TableHead>{t("thLocation")}</TableHead>
                            <TableHead>
                              {t("thPv")}
                            </TableHead>
                            <TableHead>
                              {t("thReceipt")}
                            </TableHead>
                            <TableHead>{t("reasonLabel")}</TableHead>
                            <TableHead>
                              {t("thNote")}
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredMovements.map((m) => (
                            <TableRow key={m._id}>
                              <TableCell className="pl-6 text-sm">
                                {formatDateTime(m.at, lang)}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant={
                                    m.type === "entree" ? "default" : "secondary"
                                  }
                                  className="rounded-full"
                                >
                                  {m.type === "entree"
                                    ? t("entree")
                                    : t("sortie")}
                                </Badge>
                              </TableCell>
                              <TableCell className="font-mono text-xs text-muted-foreground">
                                {m.itemReference}
                              </TableCell>
                              <TableCell>
                                <p className="font-medium">{m.itemLabel}</p>
                                {m.itemPlate && (
                                  <p className="text-xs text-muted-foreground">
                                    {m.itemPlate}
                                  </p>
                                )}
                              </TableCell>
                              <TableCell className="text-xs">
                                {m.itemCategory ? catLabel(m.itemCategory) : "—"}
                              </TableCell>
                              <TableCell className="text-sm">
                                <span className="block">{m.ownerName ?? "—"}</span>
                                {m.seizingAuthority && (
                                  <span className="text-[10px] text-muted-foreground">
                                    {m.seizingAuthority}
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="text-xs">
                                {locLabel(m.locationLabel)}
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                <span className="block">{m.pvNumber ?? "—"}</span>
                                {m.seizurePvNumber && (
                                  <span className="text-[10px] text-muted-foreground">
                                    PV: {m.seizurePvNumber}
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                {m.receiptNumber ?? "—"}
                              </TableCell>
                              <TableCell className="text-xs">
                                {m.type === "sortie" && m.exitReason
                                  ? t(REASON_KEYS[m.exitReason] ?? "reasonAutre")
                                  : "—"}
                              </TableCell>
                              <TableCell className="text-sm text-muted-foreground">
                                {m.note ?? "—"}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
