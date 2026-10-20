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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { AppHeader } from "@/components/AppHeader";
import { PrintHeader } from "@/components/PrintHeader";
import { usePrintStyles } from "@/hooks/use-print";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/i18n/I18nContext";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { exportToXls } from "@/lib/export-xls";
import { useMutation, useQuery } from "convex/react";
import {
  BadgeCheck,
  Ban,
  CheckCircle2,
  FileText,
  Gavel,
  HandCoins,
  Plus,
  Printer,
  ShieldAlert,
  Table2,
  Tag,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

type Category =
  | "automobile"
  | "moto"
  | "velo"
  | "electromenager"
  | "outil"
  | "autre";

type LotStatus = "en_vente" | "adjuge" | "invendu" | "retire";

function fmtDate(ts: number, lang: string) {
  return new Date(ts).toLocaleDateString(lang === "ar" ? "ar-TN" : "fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function fmtDateTime(ts: number, lang: string) {
  return new Date(ts).toLocaleString(lang === "ar" ? "ar-TN" : "fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtMoney(n: number) {
  return `${n.toLocaleString("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} DT`;
}

export default function Auction() {
  const { t, lang, dir } = useI18n();
  const { printElement } = usePrintStyles();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [showNewSession, setShowNewSession] = useState(false);
  const [selectedSession, setSelectedSession] = useState<Id<"auctionSessions"> | null>(null);
  const [resultLot, setResultLot] = useState<{
    lotId: Id<"auctionLots">;
    lotNumber: number;
    startingPrice: number;
  } | null>(null);
  const [pvSession, setPvSession] = useState<Id<"auctionSessions"> | null>(null);
  const [eligibleDisplay, setEligibleDisplay] = useState<"etiquettes" | "tableau">(
    "tableau",
  );
  // Horodatage figé au chargement (pureté du rendu — règle react-hooks/purity)
  const [now] = useState(() => Date.now());

  const candidates = useQuery(api.auction.listSaleCandidates, {});
  const eligible = useQuery(api.auction.listEligibleItems, {});
  const sessions = useQuery(api.auction.listSessions, {});
  const sessionDetail = useQuery(
    api.auction.getSession,
    selectedSession ? { sessionId: selectedSession } : "skip",
  );
  const pvData = useQuery(
    api.auction.getAuctionPv,
    pvSession ? { sessionId: pvSession } : "skip",
  );

  const approveForSale = useMutation(api.auction.approveForSale);
  const createSession = useMutation(api.auction.createSession);
  const addLot = useMutation(api.auction.addLot);
  const removeLot = useMutation(api.auction.removeLot);
  const setSessionStatus = useMutation(api.auction.setSessionStatus);
  const recordLotResult = useMutation(api.auction.recordLotResult);
  const justifyPayment = useMutation(api.auction.justifyPayment);
  const releaseSoldItem = useMutation(api.auction.releaseSoldItem);

  const session = sessionDetail?.session ?? null;
  const lots = sessionDetail?.lots ?? [];
  const canEdit = isAdmin; // Les agents ont un accès en lecture uniquement

  const handleApprove = async (itemId: Id<"items">) => {
    try {
      await approveForSale({ itemId });
      toast.success(t("approveSuccess"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreateSession = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      const id = await createSession({
        referencePv: String(fd.get("referencePv") ?? "").trim(),
        saleDate: String(fd.get("saleDate") ?? ""),
        location: String(fd.get("location") ?? "").trim(),
        notes: String(fd.get("notes") ?? "").trim() || undefined,
      });
      toast.success(t("sessionCreated"));
      setShowNewSession(false);
      setSelectedSession(id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddLot = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (!selectedSession) return;
    try {
      await addLot({
        sessionId: selectedSession,
        itemId: String(fd.get("itemId")) as Id<"items">,
        startingPrice: Number(fd.get("startingPrice")),
      });
      toast.success(t("lotAdded"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleResult = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (!resultLot) return;
    const outcome = String(fd.get("outcome")) as
      | "adjuge"
      | "invendu"
      | "retire";
    try {
      await recordLotResult({
        lotId: resultLot.lotId,
        outcome,
        salePrice:
          outcome === "adjuge" ? Number(fd.get("salePrice")) : undefined,
        bidderFullName:
          outcome === "adjuge"
            ? String(fd.get("bidderFullName") ?? "").trim()
            : undefined,
        bidderCin:
          outcome === "adjuge" ? String(fd.get("bidderCin") ?? "").trim() : undefined,
        bidderPhone:
          outcome === "adjuge"
            ? String(fd.get("bidderPhone") ?? "").trim() || undefined
            : undefined,
        bidderAddress:
          outcome === "adjuge"
            ? String(fd.get("bidderAddress") ?? "").trim() || undefined
            : undefined,
      });
      toast.success(t("resultSaved"));
      setResultLot(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleJustify = async (lotId: Id<"auctionLots">) => {
    try {
      await justifyPayment({ lotId });
      toast.success(t("paymentOk"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRelease = async (lotId: Id<"auctionLots">) => {
    try {
      await releaseSoldItem({ lotId });
      toast.success(t("released"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSessionStatus = async (
    status: "planifiee" | "en_cours" | "cloturee",
  ) => {
    if (!selectedSession) return;
    try {
      await setSessionStatus({ sessionId: selectedSession, status });
      toast.success(
        status === "en_cours" ? t("sessionStarted") : t("sessionClosed"),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const catLabel = (c?: Category) =>
    ({
      automobile: t("catAutomobile"),
      moto: t("catMoto"),
      velo: t("catVelo"),
      electromenager: t("catElectromenager"),
      outil: t("catOutil"),
      autre: t("catAutre"),
    })[c ?? "autre"];

  const lotBadge = (s: LotStatus) => {
    if (s === "adjuge")
      return (
        <Badge className="rounded-full bg-emerald-600/10 text-emerald-700 hover:bg-emerald-600/10 dark:text-emerald-400">
          <CheckCircle2 className="size-3" /> {t("adjuged")}
        </Badge>
      );
    if (s === "invendu")
      return (
        <Badge variant="secondary" className="rounded-full">
          <Ban className="size-3" /> {t("unsold")}
        </Badge>
      );
    if (s === "retire")
      return (
        <Badge variant="outline" className="rounded-full">
          {t("withdrawn")}
        </Badge>
      );
    return (
      <Badge className="rounded-full bg-primary/10 text-primary hover:bg-primary/10">
        <Gavel className="size-3" /> {t("statusPlanifiee")}
      </Badge>
    );
  };

  return (
    <div className="min-h-screen bg-background">
      <AppHeader />

      <main className="mx-auto w-full max-w-6xl px-6 py-10">
        {/* Heading */}
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              {t("appName")}
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">
              {t("auctionTitle")}
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {t("auctionSub")}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!canEdit && (
              <Badge variant="outline" className="gap-1.5 rounded-full">
                <ShieldAlert className="size-3.5" />
                {t("readonlyNotice")}
              </Badge>
            )}
            {canEdit && (
              <Button className="gap-2 shadow-card" onClick={() => setShowNewSession(true)}>
                <Plus className="size-4" />
                {t("newSession")}
              </Button>
            )}
          </div>
        </div>

        <Tabs defaultValue="candidates" className="mt-8">
          <TabsList>
            <TabsTrigger value="candidates">{t("tabCandidates")}</TabsTrigger>
            <TabsTrigger value="sessions">{t("tabSessions")}</TabsTrigger>
          </TabsList>

          {/* ============ ÉLIGIBILITÉ ============ */}
          <TabsContent value="candidates">
            <Card className="shadow-card">
              <CardHeader className="flex-row items-start justify-between space-y-0 pb-3">
                <div>
                  <CardTitle className="text-base">{t("tabCandidates")}</CardTitle>
                  <CardDescription>{t("candidatesDesc")}</CardDescription>
                </div>
                <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  disabled={!eligible?.length}
                  onClick={() => {
                    if (!eligible) return;
                    exportToXls({
                      filename: "biens-eligibles-vente",
                      sheetName: t("tabCandidates"),
                      title: t("tabCandidates"),
                      lang,
                      headers: [
                        { key: "reference", label: "thReference" },
                        { key: "label", label: "thDesignation" },
                        { key: "cat", label: "category" },
                        { key: "plate", label: "thPlate" },
                        { key: "owner", label: "thOwner" },
                        { key: "entry", label: "thEntryDate" },
                      ],
                      rows: eligible.map((i) => ({
                        reference: i.reference,
                        label: i.label,
                        cat: catLabel(i.category),
                        plate: i.plateNumber ?? "",
                        owner: i.ownerName,
                        entry: fmtDate(i.enteredAt, lang),
                      })),
                    });
                  }}
                >
                  <FileText className="size-4" />
                  {t("exportForExpert")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  disabled={!eligible?.length}
                  onClick={() => printElement()}
                >
                  <Printer className="size-4" />
                  {t("print")}
                </Button>
                </div>
              </CardHeader>
              <CardContent className="px-0 pb-2">
                {candidates === undefined || eligible === undefined ? (
                  <div className="px-6 py-10 text-center text-sm text-muted-foreground">
                    …
                  </div>
                ) : (
                  <>
                    {/* En attente de validation admin */}
                    <div className="px-6 pb-2">
                      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        {t("daysInPark")} ≥ 90
                      </p>
                      {candidates.length === 0 ? (
                        <p className="py-6 text-center text-sm text-muted-foreground">
                          {t("noCandidates")}
                        </p>
                      ) : (
                        <div className="grid gap-3 md:grid-cols-2">
                          {candidates.map((i) => (
                            <div
                              key={i._id}
                              className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-4 shadow-card"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{i.label}</p>
                                <p className="font-mono text-xs text-muted-foreground">
                                  {i.reference}
                                  {i.plateNumber ? ` · ${i.plateNumber}` : ""}
                                </p>
                                <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                                  {i.daysInPark} {t("daysInPark")}
                                </p>
                              </div>
                              {canEdit ? (
                                <Button
                                  size="sm"
                                  className="shrink-0 gap-1.5"
                                  onClick={() => handleApprove(i._id)}
                                >
                                  <CheckCircle2 className="size-4" />
                                  {t("approveSale")}
                                </Button>
                              ) : (
                                <Badge variant="secondary" className="shrink-0 rounded-full">
                                  {t("readonlyNotice")}
                                </Badge>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <Separator className="my-4 no-print" />

                    {/* Validés éligibles */}
                    <div className="print-area px-6">
                      <div className="hidden print:block">
                        <PrintHeader title={t("printHeaderStock")} />
                      </div>
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          {t("auctionEligible")} ({eligible.length})
                        </p>
                        <div className="no-print flex items-center gap-1 rounded-full border bg-muted/40 p-0.5">
                          <button
                            type="button"
                            onClick={() => setEligibleDisplay("etiquettes")}
                            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                              eligibleDisplay === "etiquettes"
                                ? "bg-background text-foreground shadow-sm"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <Tag className="size-3.5" />
                            {t("aucViewLabels")}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEligibleDisplay("tableau")}
                            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                              eligibleDisplay === "tableau"
                                ? "bg-background text-foreground shadow-sm"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            <Table2 className="size-3.5" />
                            {t("aucViewTable")}
                          </button>
                        </div>
                      </div>
                      {eligible.length === 0 ? (
                        <p className="py-6 text-center text-sm text-muted-foreground">
                          {t("noEligibleItems")}
                        </p>
                      ) : eligibleDisplay === "etiquettes" ? (
                        /* --- Vue étiquettes --- */
                        <div className="grid gap-3 md:grid-cols-2">
                          {eligible.map((i) => (
                            <div
                              key={i._id}
                              className="break-inside-avoid rounded-xl border border-dashed border-info/50 bg-info/5 p-4 text-xs print:border-info"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-mono text-sm font-semibold">{i.reference}</p>
                                {i.plateNumber ? <Badge variant="secondary">{i.plateNumber}</Badge> : null}
                              </div>
                              <p className="mt-1 text-sm font-medium">{i.label}</p>
                              <p className="mt-2 text-muted-foreground">{catLabel(i.category)}</p>
                              <p className="mt-1 text-muted-foreground">
                                {t("thBrandModel")}: {i.brand ? `${i.brand} ${i.model ?? ""}`.trim() : "—"}
                                {i.color ? ` · ${i.color}` : ""}
                              </p>
                              <p className="mt-1 text-muted-foreground">
                                {t("thOwner")}: {i.ownerName} · {i.ownerPhone ?? "—"}
                              </p>
                              <p className="mt-1 text-muted-foreground">
                                {t("fSeizingAuthority")}: {i.seizingAuthority ?? "—"} · PV: {i.seizurePvNumber ?? "—"}
                              </p>
                              <p className="mt-2 text-amber-700 dark:text-amber-400">
                                {t("thEntryDate")}: {fmtDate(i.enteredAt, lang)} · {Math.max(0, Math.floor((now - i.enteredAt) / 86400000))} {t("daysInPark")}
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        /* --- Vue tableau complet --- */
                        <Table>
                          <TableHeader>
                            <TableRow className="hover:bg-transparent">
                              <TableHead className="ps-6">{t("thReference")}</TableHead>
                              <TableHead>{t("thDesignation")}</TableHead>
                              <TableHead>{t("category")}</TableHead>
                              <TableHead>{t("thPlate")}</TableHead>
                              <TableHead>{t("thBrandModel")}</TableHead>
                              <TableHead>{t("fColor")}</TableHead>
                              <TableHead>{t("thOwner")}</TableHead>
                              <TableHead>{t("thPhone")}</TableHead>
                              <TableHead>{t("fSeizingAuthority")}</TableHead>
                              <TableHead>{t("fSeizurePv")}</TableHead>
                              <TableHead>{t("thEntryDate")}</TableHead>
                              <TableHead className="pe-6 text-end">{t("daysInPark")}</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {eligible.map((i) => (
                              <TableRow key={i._id}>
                                <TableCell className="ps-6 font-mono text-xs text-muted-foreground">
                                  {i.reference}
                                </TableCell>
                                <TableCell className="font-medium">{i.label}</TableCell>
                                <TableCell>
                                  {catLabel(i.category)}
                                </TableCell>
                                <TableCell className="font-mono text-xs">
                                  {i.plateNumber ?? "—"}
                                </TableCell>
                                <TableCell>
                                  {i.brand ? `${i.brand} ${i.model ?? ""}`.trim() : "—"}
                                </TableCell>
                                <TableCell>{i.color ?? "—"}</TableCell>
                                <TableCell>{i.ownerName}</TableCell>
                                <TableCell className="font-mono text-xs">
                                  {i.ownerPhone ?? "—"}
                                </TableCell>
                                <TableCell>{i.seizingAuthority ?? "—"}</TableCell>
                                <TableCell className="font-mono text-xs">
                                  {i.seizurePvNumber ?? "—"}
                                </TableCell>
                                <TableCell className="text-sm">
                                  {fmtDate(i.enteredAt, lang)}
                                </TableCell>
                                <TableCell className="pe-6 text-end text-sm">
                                  {Math.max(0, Math.floor((now - i.enteredAt) / 86400000))}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      )}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ============ SESSIONS ============ */}
          <TabsContent value="sessions">
            <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
              {/* Liste des sessions */}
              <Card className="h-fit shadow-card">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">{t("tabSessions")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {sessions === undefined ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">…</p>
                  ) : sessions.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      {t("noEligibleItems")}
                    </p>
                  ) : (
                    sessions.map((s) => (
                      <button
                        key={s._id}
                        type="button"
                        onClick={() => setSelectedSession(s._id)}
                        className={`w-full rounded-xl border p-4 text-start transition-colors ${
                          selectedSession === s._id
                            ? "border-primary/40 bg-primary/5"
                            : "border-border/70 bg-card hover:bg-muted/40"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-mono text-xs text-muted-foreground">{s.reference}</p>
                          <Badge
                            variant={s.status === "cloturee" ? "secondary" : "default"}
                            className="rounded-full px-2 py-0 text-[10px]"
                          >
                            {s.status === "planifiee"
                              ? t("statusPlanifiee")
                              : s.status === "en_cours"
                                ? t("statusEnCours")
                                : t("statusCloturee")}
                          </Badge>
                        </div>
                        <p className="mt-1.5 text-sm font-medium">{s.location}</p>
                        <p className="text-xs text-muted-foreground">
                          {fmtDateTime(s.saleDate, lang)} · {s.lotsCount} {t("lots")}
                          {s.status === "cloturee" ? ` · ${s.adjugedCount} ${t("adjuged")}` : ""}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {t("sessionPv")}: {s.referencePv}
                        </p>
                      </button>
                    ))
                  )}
                </CardContent>
              </Card>

              {/* Détail de la session */}
              <Card className="shadow-card">
                {!session ? (
                  <CardContent className="py-16 text-center text-sm text-muted-foreground">
                    {t("selectItem")}
                  </CardContent>
                ) : (
                  <>
                    <CardHeader className="flex-row items-start justify-between space-y-0 pb-3">
                      <div>
                        <CardTitle className="text-base">
                          {session.reference} — {session.location}
                        </CardTitle>
                        <CardDescription>
                          {fmtDateTime(session.saleDate, lang)} · PV {session.referencePv}
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {canEdit && session.status === "planifiee" && (
                          <Button size="sm" variant="outline" onClick={() => handleSessionStatus("en_cours")}>
                            {t("startSale")}
                          </Button>
                        )}
                        {canEdit && session.status === "en_cours" && (
                          <Button size="sm" variant="destructive" onClick={() => handleSessionStatus("cloturee")}>
                            {t("closeSession")}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1.5"
                          onClick={() => {
                            setPvSession(session._id);
                            setTimeout(() => printElement(), 150);
                          }}
                        >
                          <Printer className="size-4" />
                          {t("printPv")}
                        </Button>
                      </div>
                    </CardHeader>

                    <CardContent className="px-0 pb-4">
                      {/* Lots */}
                      <Table>
                        <TableHeader>
                          <TableRow className="hover:bg-transparent">
                            <TableHead className="ps-6">{t("lot")}</TableHead>
                            <TableHead>{t("thItem")}</TableHead>
                            <TableHead>{t("startingPrice")}</TableHead>
                            <TableHead>{t("salePrice")}</TableHead>
                            <TableHead>{t("bidderInfo")}</TableHead>
                            <TableHead className="pe-6 text-end">{t("outcome")}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {lots.map((l) => (
                            <TableRow key={l._id}>
                              <TableCell className="ps-6 font-mono text-xs text-muted-foreground">
                                #{l.lotNumber}
                              </TableCell>
                              <TableCell>
                                <p className="font-medium">{l.item?.label ?? "—"}</p>
                                {l.item && (
                                  <div className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                                    <p className="font-mono">{l.item.reference}</p>
                                    <p>
                                      {catLabel(l.item.category)}
                                      {l.item.plateNumber ? ` · ${l.item.plateNumber}` : ""}
                                    </p>
                                    <p>
                                      {t("thBrandModel")}{" "}
                                      {l.item.brand ? `${l.item.brand} ${l.item.model ?? ""}`.trim() : "—"}
                                      {l.item.color ? ` · ${l.item.color}` : ""}
                                    </p>
                                    <p>
                                      {t("thOwner")}: {l.item.ownerName}
                                      {l.item.ownerPhone ? ` · ${l.item.ownerPhone}` : ""}
                                    </p>
                                    <p>
                                      {t("fSeizingAuthority")}: {l.item.seizingAuthority ?? "—"} · PV: {l.item.seizurePvNumber ?? "—"}
                                    </p>
                                    <p>
                                      {t("thEntryDate")}: {fmtDate(l.item.enteredAt, lang)}
                                      {" · "}{Math.max(0, Math.floor((now - l.item.enteredAt) / 86400000))} {t("daysInPark")}
                                    </p>
                                    {l.item.notes ? <p className="italic">{l.item.notes}</p> : null}
                                  </div>
                                )}
                              </TableCell>
                              <TableCell className="text-sm">{fmtMoney(l.startingPrice)}</TableCell>
                              <TableCell className="text-sm">
                                {l.salePrice != null ? fmtMoney(l.salePrice) : "—"}
                              </TableCell>
                              <TableCell className="text-sm">
                                {l.bidder ? (
                                  <div>
                                    <p className="font-medium">{l.bidder.fullName}</p>
                                    <p className="text-xs text-muted-foreground">
                                      {l.bidder.cin}
                                      {l.bidder.phone ? ` · ${l.bidder.phone}` : ""}
                                    </p>
                                  </div>
                                ) : (
                                  "—"
                                )}
                              </TableCell>
                              <TableCell className="pe-6 text-end">
                                <div className="flex flex-col items-end gap-1.5">
                                  {lotBadge(l.status)}
                                  {canEdit && session.status === "en_cours" && l.status === "en_vente" && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 gap-1 text-xs"
                                      onClick={() =>
                                        setResultLot({
                                          lotId: l._id,
                                          lotNumber: l.lotNumber,
                                          startingPrice: l.startingPrice,
                                        })
                                      }
                                    >
                                      <Gavel className="size-3" />
                                      {t("recordResult")}
                                    </Button>
                                  )}
                                  {canEdit && l.status === "adjuge" && !l.paymentJustified && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 gap-1 text-xs"
                                      onClick={() => handleJustify(l._id)}
                                    >
                                      <HandCoins className="size-3" />
                                      {t("justifyPayment")}
                                    </Button>
                                  )}
                                  {canEdit && l.status === "adjuge" && l.paymentJustified && !l.releasedAt && (
                                    <Button
                                      size="sm"
                                      className="h-7 gap-1 text-xs"
                                      onClick={() => handleRelease(l._id)}
                                    >
                                      <BadgeCheck className="size-3" />
                                      {t("releaseItem")}
                                    </Button>
                                  )}
                                  {l.releasedAt && (
                                    <span className="text-xs text-emerald-600 dark:text-emerald-400">
                                      ✓ {t("releaseSlip")}
                                    </span>
                                  )}
                                  {canEdit && session.status === "planifiee" && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 text-xs text-destructive"
                                      onClick={async () => {
                                        try {
                                          await removeLot({ lotId: l._id });
                                          toast.success(t("lotRemoved"));
                                        } catch (err) {
                                          toast.error(err instanceof Error ? err.message : String(err));
                                        }
                                      }}
                                    >
                                      {t("removeLot")}
                                    </Button>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>

                      {/* Ajout de lot (admin, session planifiée) */}
                      {canEdit && session.status === "planifiee" && (
                        <>
                          <Separator className="mx-6 my-2 w-auto" />
                          <form onSubmit={handleAddLot} className="px-6 pt-2">
                            <p className="mb-3 text-sm font-semibold">{t("addLot")}</p>
                            <p className="mb-3 text-xs text-muted-foreground">{t("addLotDesc")}</p>
                            <div className="grid gap-3 sm:grid-cols-[1fr_180px_auto]">
                              <div className="space-y-1.5">
                                <Select name="itemId" required>
                                  <SelectTrigger>
                                    <SelectValue placeholder={t("selectItem")} />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {(eligible ?? []).map((i) => (
                                      <SelectItem key={i._id} value={i._id}>
                                        {i.reference} — {i.label}
                                        {i.plateNumber ? ` (${i.plateNumber})` : ""}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-1.5">
                                <Input
                                  name="startingPrice"
                                  type="number"
                                  min={0}
                                  step={100}
                                  required
                                  placeholder={t("startingPrice")}
                                />
                              </div>
                              <Button type="submit" className="gap-1.5">
                                <Plus className="size-4" />
                                {t("addLot")}
                              </Button>
                            </div>
                          </form>
                        </>
                      )}
                    </CardContent>
                  </>
                )}
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </main>

      {/* Dialog nouvelle session */}
      {showNewSession && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-4 backdrop-blur-[2px]"
          onClick={() => setShowNewSession(false)}
        >
          <Card
            className="w-full max-w-lg shadow-card-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Gavel className="size-5 text-primary" />
                {t("newSession")}
              </CardTitle>
            </CardHeader>
            <form onSubmit={handleCreateSession}>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="referencePv">{t("sessionPv")} *</Label>
                  <Input id="referencePv" name="referencePv" required placeholder="PV/2026/017" />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="saleDate">{t("sessionDate")} *</Label>
                    <Input id="saleDate" name="saleDate" type="datetime-local" required />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="location">{t("sessionLocation")} *</Label>
                    <Input id="location" name="location" required placeholder="Hôtel de ville" />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="notes">{t("sessionNotes")}</Label>
                  <Textarea id="notes" name="notes" rows={2} />
                </div>
              </CardContent>
              <div className="flex justify-end gap-2 px-6 pb-6">
                <Button type="button" variant="outline" onClick={() => setShowNewSession(false)}>
                  {t("cancel")}
                </Button>
                <Button type="submit">{t("createSession")}</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Dialog résultat de lot */}
      {resultLot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-4 backdrop-blur-[2px]"
          onClick={() => setResultLot(null)}
        >
          <Card
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto shadow-card-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Gavel className="size-5 text-primary" />
                {t("recordResult")} — {t("lot")} #{resultLot.lotNumber}
              </CardTitle>
              <CardDescription>
                {t("startingPrice")}: {fmtMoney(resultLot.startingPrice)}
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleResult}>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>{t("outcome")} *</Label>
                  <Select name="outcome" defaultValue="adjuge">
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="adjuge">{t("outcomeAdjuge")}</SelectItem>
                      <SelectItem value="invendu">{t("outcomeInvendu")}</SelectItem>
                      <SelectItem value="retire">{t("outcomeRetire")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="salePrice">{t("salePrice")}</Label>
                  <Input
                    id="salePrice"
                    name="salePrice"
                    type="number"
                    min={0}
                    step={100}
                    defaultValue={resultLot.startingPrice}
                  />
                </div>
                <Separator />
                <p className="text-sm font-semibold">{t("bidderInfo")}</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="bidderFullName">{t("bidderName")}</Label>
                    <Input id="bidderFullName" name="bidderFullName" placeholder="…" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="bidderCin">{t("bidderCin")}</Label>
                    <Input id="bidderCin" name="bidderCin" placeholder="AB123456" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="bidderPhone">{t("bidderPhone")}</Label>
                    <Input id="bidderPhone" name="bidderPhone" placeholder="20 …" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="bidderAddress">{t("bidderAddress")}</Label>
                    <Input id="bidderAddress" name="bidderAddress" placeholder="…" />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">{t("paymentHint")}</p>
              </CardContent>
              <div className="flex justify-end gap-2 px-6 pb-6">
                <Button type="button" variant="outline" onClick={() => setResultLot(null)}>
                  {t("cancel")}
                </Button>
                <Button type="submit">{t("recordResult")}</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* PV d'adjudication (impression) */}
      {pvData && (
        <div className="print-area fixed inset-0 z-[60] overflow-y-auto bg-background p-8">
          <div className="mx-auto max-w-3xl" dir={dir}>
            <div className="no-print mb-6 flex items-center justify-between">
              <Button variant="outline" size="sm" onClick={() => setPvSession(null)}>
                {t("back")}
              </Button>
              <Button size="sm" onClick={() => printElement()}>
                <Printer className="size-4" />
                {t("print")}
              </Button>
            </div>
            <div className="rounded-xl border border-border bg-card p-8 shadow-card">
              <div className="hidden print:block">
                <PrintHeader title={t("pvAdjudicationTitle")} note={pvData.session.referencePv} />
              </div>
              <div className="text-center">
                <p className="text-xs uppercase tracking-widest text-muted-foreground">
                  {t("appName")}
                </p>
                <h2 className="mt-2 text-xl font-bold">{t("pvAdjudicationTitle")}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {pvData.session.reference} · {t("sessionPv")} {pvData.session.referencePv}
                </p>
              </div>
              <div className="mt-6 grid gap-2 text-sm">
                <p>
                  <span className="font-medium">{t("sessionDate")}:</span>{" "}
                  {fmtDateTime(pvData.session.saleDate, lang)}
                </p>
                <p>
                  <span className="font-medium">{t("sessionLocation")}:</span>{" "}
                  {pvData.session.location}
                </p>
              </div>
              <Table className="mt-6">
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("lot")}</TableHead>
                    <TableHead>{t("thItem")}</TableHead>
                    <TableHead>{t("startingPrice")}</TableHead>
                    <TableHead>{t("salePrice")}</TableHead>
                    <TableHead>{t("bidderLabel")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pvData.lots.map((l) => (
                    <TableRow key={l.lotNumber}>
                      <TableCell>#{l.lotNumber}</TableCell>
                      <TableCell>
                        {l.item?.label ?? "—"}
                        {l.item?.plateNumber ? ` (${l.item.plateNumber})` : ""}
                      </TableCell>
                      <TableCell>{fmtMoney(l.startingPrice)}</TableCell>
                      <TableCell>
                        {l.salePrice != null ? fmtMoney(l.salePrice) : "—"}
                      </TableCell>
                      <TableCell>
                        {l.bidder
                          ? `${l.bidder.fullName} (${l.bidder.cin})`
                          : l.status === "invendu"
                            ? t("unsold")
                            : l.status === "retire"
                              ? t("withdrawn")
                              : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <div className="mt-10 flex justify-between text-sm">
                <div>
                  <p className="font-medium">{t("signature")}</p>
                  <div className="mt-8 w-40 border-t border-border" />
                </div>
                <div>
                  <p className="font-medium">{t("bidderLabel")}</p>
                  <div className="mt-8 w-40 border-t border-border" />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
