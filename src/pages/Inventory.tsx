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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AppHeader } from "@/components/AppHeader";
import { PrintHeader } from "@/components/PrintHeader";
import { usePrintStyles } from "@/hooks/use-print";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/i18n/I18nContext";
import type { TranslationKey } from "@/i18n/translations";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { exportToXls } from "@/lib/export-xls";
import { useMutation, useQuery } from "convex/react";
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  Lock,
  Plus,
  Printer,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

function fmtDateTime(ts: number, lang: string) {
  return new Date(ts).toLocaleString(lang === "ar" ? "ar-TN" : "fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const STATUS_KEYS: Record<string, "inStock" | "out" | "auctionEligible" | "auctionSold"> = {
  en_stock: "inStock",
  sorti: "out",
  eligible_vente: "auctionEligible",
  vendu: "auctionSold",
};

type Category =
  | "automobile"
  | "moto"
  | "velo"
  | "electromenager"
  | "outil"
  | "autre";

const CATEGORY_KEYS: Record<Category, TranslationKey> = {
  automobile: "catAutomobile",
  moto: "catMoto",
  velo: "catVelo",
  electromenager: "catElectromenager",
  outil: "catOutil",
  autre: "catAutre",
};

export default function Inventory() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const { printElement } = usePrintStyles();
  const isAdmin = user?.role === "admin";

  const [filter, setFilter] = useState("");
  const [selectedCampaign, setSelectedCampaign] = useState<Id<"inventoryCampaigns"> | null>(null);

  const active = useQuery(api.inventory.getActiveCampaign, {});
  const campaigns = useQuery(api.inventory.listCampaigns, {});
  const campaignId = selectedCampaign ?? active?._id ?? null;
  const counts = useQuery(
    api.inventory.getCampaignCounts,
    campaignId ? { campaignId } : "skip",
  );
  const stats = useQuery(
    api.inventory.getCampaignStats,
    campaignId ? { campaignId } : "skip",
  );

  const openCampaign = useMutation(api.inventory.openCampaign);
  const recordCount = useMutation(api.inventory.recordCount);
  const closeCampaign = useMutation(api.inventory.closeCampaign);

  const shownCampaign = campaigns?.find((c) => c._id === campaignId);
  const isOpen = shownCampaign?.status === "ouverte";

  const catLabel = (c?: Category): string => (c ? t(CATEGORY_KEYS[c]) : "—");

  const handleOpen = async () => {
    try {
      await openCampaign({});
      toast.success(t("campaignOpen"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCount = async (itemId: Id<"items">, found: boolean) => {
    if (!campaignId) return;
    try {
      await recordCount({ campaignId, itemId, found });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleClose = async () => {
    try {
      const res = await closeCampaign({});
      toast.success(`${t("campaignClosedDone")} (${res.missing} ${t("missing")})`);
      setSelectedCampaign(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const filtered = (counts ?? []).filter((c) => {
    if (!filter.trim()) return true;
    const n = filter.toLowerCase();
    return (
      c.reference.toLowerCase().includes(n) ||
      c.label.toLowerCase().includes(n) ||
      (c.plateNumber ?? "").toLowerCase().includes(n) ||
      (c.category ? t(CATEGORY_KEYS[c.category]).toLowerCase().includes(n) : false)
    );
  });

  /** Export XLS de l'état d'inventaire (disponible avant ET après clôture). */
  const handleExport = () => {
    if (!filtered.length) return;
    exportToXls({
      filename: `etat-inventaire-${shownCampaign?.reference ?? "fourriere"}`,
      sheetName: t("xlsInventoryName"),
      title: `${t("printHeaderInventory")} — ${shownCampaign?.reference ?? ""}`,
      lang,
      headers: [
        { key: "reference", label: "thReference" },
        { key: "label", label: "thDesignation" },
        { key: "category", label: "category" },
        { key: "plate", label: "thPlate" },
        { key: "brandModel", label: "thBrandModel" },
        { key: "color", label: "thColor" },
        { key: "owner", label: "thOwner" },
        { key: "phone", label: "thPhone" },
        { key: "authority", label: "fSeizingAuthority" },
        { key: "seizurePv", label: "fSeizurePv" },
        { key: "entry", label: "thEntryDate" },
        { key: "notes", label: "thNotes" },
        { key: "status", label: "thStatus" },
        { key: "state", label: "invState" },
        { key: "countedBy", label: "invCountedBy" },
        { key: "countedAt", label: "invCountedAt" },
        { key: "note", label: "thNote" },
      ],
      rows: filtered.map((c) => ({
        reference: c.reference,
        label: c.label,
        category: catLabel(c.category),
        plate: c.plateNumber ?? "",
        brandModel: c.brand ? `${c.brand} ${c.model ?? ""}`.trim() : "",
        color: c.color ?? "",
        owner: c.ownerName ?? "",
        phone: c.ownerPhone ?? "",
        authority: c.seizingAuthority ?? "",
        seizurePv: c.seizurePvNumber ?? "",
        entry: c.enteredAt ? fmtDateTime(c.enteredAt, lang) : "",
        notes: c.notes ?? "",
        status: c.itemStatus ? t(STATUS_KEYS[c.itemStatus] ?? "inStock") : "",
        state: c.found === undefined ? t("notCounted") : c.found ? t("present") : t("missing"),
        countedBy: c.countedBy ?? "",
        countedAt: c.countedAt ? fmtDateTime(c.countedAt, lang) : "",
        note: c.adjusted ? t("adjusted") : "",
      })),
    });
  };

  const printHeader = `${t("printHeaderInventory")} — ${shownCampaign?.reference ?? ""}${
    shownCampaign?.closedAt ? ` · ${t("campaignClosed")}` : ""
  }`;

  return (
    <div className="min-h-screen bg-background">
      <AppHeader />

      <main className="mx-auto w-full max-w-6xl px-6 py-10">
        {/* Heading */}
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-sm font-medium text-muted-foreground">{t("appName")}</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">
              {t("inventoryTitle")}
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">{t("inventorySub")}</p>
          </div>
          {isAdmin && (
            <Button
              className="gap-2 shadow-card"
              onClick={handleOpen}
              disabled={active !== null && active !== undefined}
            >
              <Plus className="size-4" />
              {t("openCampaign")}
            </Button>
          )}
        </div>

        {!active && !campaignId ? (
          // Aucune campagne ouverte ni sélectionnée
          <div className="mt-10">
            <Card className="shadow-card">
              <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
                <div className="flex size-12 items-center justify-center rounded-2xl bg-muted">
                  <ClipboardCheck className="size-6 text-muted-foreground" />
                </div>
                <p className="font-medium">{t("noCampaign")}</p>
                <p className="max-w-sm text-sm text-muted-foreground">
                  {t("noCampaignDesc")}
                </p>
              </CardContent>
            </Card>

            {campaigns && campaigns.length > 0 && (
              <Card className="mt-6 shadow-card">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">{t("campaignRef")}</CardTitle>
                  <CardDescription>{t("campaignHistoryDesc")}</CardDescription>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>{t("campaignRef")}</TableHead>
                        <TableHead>{t("thStatus")}</TableHead>
                        <TableHead>
                          {t("campaignOpenedBy")}
                        </TableHead>
                        <TableHead className="pe-6 text-end">{t("auditWhen")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {campaigns.map((c) => (
                        <TableRow
                          key={c._id}
                          className="cursor-pointer"
                          onClick={() => setSelectedCampaign(c._id)}
                        >
                          <TableCell className="font-mono text-xs">{c.reference}</TableCell>
                          <TableCell>
                            <Badge
                              variant={c.status === "ouverte" ? "default" : "secondary"}
                              className="rounded-full"
                            >
                              {c.status === "ouverte"
                                ? t("campaignOpen")
                                : t("campaignClosed")}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-sm">
                            {c.openedBy ?? "—"}
                          </TableCell>
                          <TableCell className="pe-6 text-end text-sm">
                            {fmtDateTime(c.startedAt, lang)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}
          </div>
        ) : (
          <>
            {/* Bandeau campagne + outils d'état */}
            <Card className="mt-6 shadow-card">
              <CardContent className="flex flex-col gap-3 p-5 md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-3">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0"
                    onClick={() => {
                      setSelectedCampaign(null);
                      setFilter("");
                    }}
                  >
                    ←
                  </Button>
                  <div>
                    <p className="font-mono text-sm">{shownCampaign?.reference ?? "…"}</p>
                    <p className="text-xs text-muted-foreground">
                      {t("campaignOpenedBy")}: {shownCampaign?.openedBy ?? "—"} ·{" "}
                      {shownCampaign
                        ? fmtDateTime(shownCampaign.startedAt, lang)
                        : ""}
                      {shownCampaign?.closedAt
                        ? ` · ${t("campaignClosed")} ${fmtDateTime(shownCampaign.closedAt, lang)}`
                        : ""}
                    </p>
                  </div>
                </div>
                <div className="no-print flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={handleExport}
                    disabled={!filtered.length}
                  >
                    <Download className="size-4" />
                    {t("exportXls")}
                  </Button>
                  <Button
                    size="sm"
                    className="gap-1.5"
                    onClick={() => printElement()}
                    disabled={!filtered.length}
                  >
                    <Printer className="size-4" />
                    {t("print")}
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Statistiques */}
            <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
              {[
                { label: t("expected"), value: stats?.total },
                { label: t("counted"), value: stats?.counted },
                { label: t("present"), value: stats?.present },
                { label: t("missing"), value: stats?.missing },
                { label: t("remaining"), value: stats?.remaining },
              ].map((s) => (
                <Card key={s.label} className="shadow-card">
                  <CardContent className="p-5">
                    <p className="text-2xl font-semibold tabular-nums leading-none">
                      {s.value ?? "—"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">{s.label}</p>
                  </CardContent>
                </Card>
              ))}
            </div>

            {/* Clôture (admin, campagne ouverte uniquement) */}
            {isAdmin && isOpen && (
              <Card className="mt-6 border-destructive/30 shadow-card">
                <CardContent className="flex flex-col items-start justify-between gap-3 p-5 md:flex-row md:items-center">
                  <div>
                    <p className="text-sm font-semibold">{t("closeCampaign")}</p>
                    <p className="text-xs text-muted-foreground">
                      {t("closeCampaignDesc")}
                    </p>
                  </div>
                  <Button
                    variant="destructive"
                    className="gap-2"
                    onClick={handleClose}
                    disabled={stats !== undefined && stats.remaining > 0}
                  >
                    <Lock className="size-4" />
                    {t("closeCampaign")}
                  </Button>
                  </CardContent>
              </Card>
            )}

            {/* Comptage / consultation */}
            <Card className="mt-6 shadow-card">
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div>
                    <CardTitle className="text-base">
                      {isOpen ? t("countingTitle") : t("campaignViewTitle")}
                    </CardTitle>
                    <CardDescription>
                      {isOpen
                        ? t("countingDesc")
                        : t("campaignClosedReadOnly")}
                    </CardDescription>
                  </div>
                  <Input
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder={t("searchPlaceholder")}
                    className="no-print h-9 w-full md:w-72"
                  />
                </div>
              </CardHeader>
              <CardContent className="px-0 pb-2">
                <div className="print-area">
                  <div className="hidden print:block">
                    <PrintHeader
                      title={printHeader}
                      note={filter.trim() || undefined}
                    />
                  </div>                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="ps-6">{t("thReference")}</TableHead>
                          <TableHead>{t("thDesignation")}</TableHead>
                          <TableHead>{t("category")}</TableHead>
                          <TableHead>{t("thPlate")}</TableHead>
                          <TableHead>{t("thBrandModel")}</TableHead>
                          <TableHead>{t("thColor")}</TableHead>
                          <TableHead>{t("thOwner")}</TableHead>
                          <TableHead>{t("thPhone")}</TableHead>
                          <TableHead>{t("fSeizingAuthority")}</TableHead>
                          <TableHead>{t("fSeizurePv")}</TableHead>
                          <TableHead>{t("thEntryDate")}</TableHead>
                          <TableHead>{t("thNotes")}</TableHead>
                          <TableHead>{t("thStatus")}</TableHead>
                          <TableHead>{t("invCountedBy")}</TableHead>
                          <TableHead className="pe-6 text-end">{t("invState")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filtered.map((c) => (
                          <TableRow key={c._id}>
                            <TableCell className="ps-6 font-mono text-xs text-muted-foreground">
                              {c.reference}
                            </TableCell>
                            <TableCell className="font-medium">{c.label}</TableCell>
                            <TableCell className="text-sm">{catLabel(c.category)}</TableCell>
                            <TableCell className="font-mono text-xs">
                              {c.plateNumber ?? "—"}
                            </TableCell>
                            <TableCell className="text-sm">
                              {c.brand ? `${c.brand} ${c.model ?? ""}`.trim() : "—"}
                            </TableCell>
                            <TableCell className="text-sm">{c.color ?? "—"}</TableCell>
                            <TableCell className="text-sm">{c.ownerName}</TableCell>
                            <TableCell className="font-mono text-xs">
                              {c.ownerPhone ?? "—"}
                            </TableCell>
                            <TableCell className="text-sm">{c.seizingAuthority ?? "—"}</TableCell>
                            <TableCell className="font-mono text-xs">
                              {c.seizurePvNumber ?? "—"}
                            </TableCell>
                            <TableCell className="text-sm">
                              {c.enteredAt ? fmtDateTime(c.enteredAt, lang) : "—"}
                            </TableCell>
                            <TableCell className="max-w-[180px] truncate text-xs text-muted-foreground" title={c.notes ?? ""}>
                              {c.notes ?? "—"}
                            </TableCell>
                            <TableCell className="text-sm">
                              {c.itemStatus ? t(STATUS_KEYS[c.itemStatus] ?? "inStock") : "—"}
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {c.countedBy ?? "—"}
                            </TableCell>
                          <TableCell className="pe-6 text-end">
                            {c.found === undefined ? (
                              isOpen ? (
                                <span className="text-xs text-muted-foreground">
                                  {t("notCounted")}
                                </span>
                              ) : (
                                <Badge variant="outline" className="rounded-full">
                                  {t("notCounted")}
                                </Badge>
                              )
                            ) : c.found ? (
                              <Badge className="rounded-full bg-emerald-600/10 text-emerald-700 hover:bg-emerald-600/10 dark:text-emerald-400">
                                <CheckCircle2 className="size-3" /> {t("present")}
                              </Badge>
                            ) : (
                              <Badge
                                variant="destructive"
                                className="rounded-full bg-destructive/10 text-destructive hover:bg-destructive/10"
                              >
                                <XCircle className="size-3" /> {t("missing")}
                              </Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {/* Contrôles présent/absent — colonne actions hors impression */}
                {isOpen && (
                  <div className="no-print mt-2 border-t border-border/60 px-6 py-4">
                    <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {t("countingActions")}
                    </p>
                    <div className="grid gap-2 md:grid-cols-2">
                      {filtered.map((c) => (
                        <div
                          key={c._id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium">{c.label}</p>
                            <p className="font-mono text-[10px] text-muted-foreground">
                              {c.reference}
                            </p>
                          </div>
                          <div className="flex shrink-0 gap-1">
                            <Button
                              size="sm"
                              variant={c.found === true ? "default" : "outline"}
                              className="h-7 gap-1 px-2 text-xs"
                              onClick={() => handleCount(c.itemId, true)}
                            >
                              <CheckCircle2 className="size-3" />
                              {t("present")}
                            </Button>
                            <Button
                              size="sm"
                              variant={c.found === false ? "destructive" : "outline"}
                              className="h-7 gap-1 px-2 text-xs"
                              onClick={() => handleCount(c.itemId, false)}
                            >
                              <XCircle className="size-3" />
                              {t("missing")}
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {isOpen && stats && stats.remaining === 0 && (
              <p className="mt-4 text-center text-sm font-medium text-emerald-600 dark:text-emerald-400">
                {t("inventoryDone")}
              </p>
            )}
          </>
        )}

        {/* Historique des campagnes (accès depuis une campagne ouverte aussi) */}
        {campaigns && campaigns.length > 1 && (
          <Card className="no-print mt-6 shadow-card">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{t("campaignRef")}</CardTitle>
              <CardDescription>{t("campaignHistoryDesc")}</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>{t("campaignRef")}</TableHead>
                    <TableHead>{t("thStatus")}</TableHead>
                    <TableHead>
                      {t("campaignOpenedBy")}
                    </TableHead>
                    <TableHead className="pe-6 text-end">{t("auditWhen")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {campaigns.map((c) => (
                    <TableRow
                      key={c._id}
                      className={`cursor-pointer ${c._id === campaignId ? "bg-primary/5" : ""}`}
                      onClick={() => setSelectedCampaign(c._id)}
                    >
                      <TableCell className="font-mono text-xs">{c.reference}</TableCell>
                      <TableCell>
                        <Badge
                          variant={c.status === "ouverte" ? "default" : "secondary"}
                          className="rounded-full"
                        >
                          {c.status === "ouverte" ? t("campaignOpen") : t("campaignClosed")}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm">
                        {c.openedBy ?? "—"}
                      </TableCell>
                      <TableCell className="pe-6 text-end text-sm">
                        {fmtDateTime(c.startedAt, lang)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
