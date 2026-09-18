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
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/i18n/I18nContext";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import {
  CheckCircle2,
  ClipboardCheck,
  Lock,
  Plus,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

function fmtDateTime(ts: number, lang: string) {
  return new Date(ts).toLocaleString(lang === "ar" ? "ar-MA" : "fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function Inventory() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [filter, setFilter] = useState("");

  const active = useQuery(api.inventory.getActiveCampaign, {});
  const campaigns = useQuery(api.inventory.listCampaigns, {});
  const counts = useQuery(
    api.inventory.getCampaignCounts,
    active ? { campaignId: active._id } : "skip",
  );
  const stats = useQuery(
    api.inventory.getCampaignStats,
    active ? { campaignId: active._id } : "skip",
  );

  const openCampaign = useMutation(api.inventory.openCampaign);
  const recordCount = useMutation(api.inventory.recordCount);
  const closeCampaign = useMutation(api.inventory.closeCampaign);

  const handleOpen = async () => {
    try {
      await openCampaign({});
      toast.success(t("campaignOpen"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCount = async (itemId: Id<"items">, found: boolean) => {
    if (!active) return;
    try {
      await recordCount({ campaignId: active._id, itemId, found });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleClose = async () => {
    try {
      const res = await closeCampaign({});
      toast.success(`${t("campaignClosedDone")} (${res.missing} ${t("missing")})`);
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
      (c.plateNumber ?? "").toLowerCase().includes(n)
    );
  });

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

        {!active ? (
          // Aucune campagne ouverte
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
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>{t("campaignRef")}</TableHead>
                        <TableHead>{t("thStatus")}</TableHead>
                        <TableHead className="hidden md:table-cell">
                          {t("campaignOpenedBy")}
                        </TableHead>
                        <TableHead className="hidden md:table-cell">
                          {t("auditWhen")}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {campaigns.map((c) => (
                        <TableRow key={c._id}>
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
                          <TableCell className="hidden text-sm md:table-cell">
                            {c.openedBy ?? "—"}
                          </TableCell>
                          <TableCell className="hidden text-sm md:table-cell">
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
          // Campagne ouverte
          <>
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

            {/* Clôture (admin) */}
            {isAdmin && (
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

            {/* Comptage */}
            <Card className="mt-6 shadow-card">
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div>
                    <CardTitle className="text-base">
                      {active.reference} — {t("campaignOpen")}
                    </CardTitle>
                    <CardDescription>
                      {t("campaignOpenedBy")}: {active.openedBy ?? "—"} ·{" "}
                      {fmtDateTime(active.startedAt, lang)}
                    </CardDescription>
                  </div>
                  <Input
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder={t("searchPlaceholder")}
                    className="h-9 w-full md:w-72"
                  />
                </div>
              </CardHeader>
              <CardContent className="px-0 pb-2">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="ps-6">{t("thReference")}</TableHead>
                      <TableHead>{t("thDesignation")}</TableHead>
                      <TableHead className="hidden md:table-cell">{t("thPlate")}</TableHead>
                      <TableHead className="pe-6 text-end">{t("outcome")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((c) => (
                      <TableRow key={c._id}>
                        <TableCell className="ps-6 font-mono text-xs text-muted-foreground">
                          {c.reference}
                        </TableCell>
                        <TableCell className="font-medium">{c.label}</TableCell>
                        <TableCell className="hidden font-mono text-xs md:table-cell">
                          {c.plateNumber ?? "—"}
                        </TableCell>
                        <TableCell className="pe-6 text-end">
                          {c.found === undefined ? (
                            <div className="flex justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 gap-1 text-xs"
                                onClick={() => handleCount(c.itemId, true)}
                              >
                                <CheckCircle2 className="size-3 text-emerald-600" />
                                {t("markPresent")}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 gap-1 text-xs"
                                onClick={() => handleCount(c.itemId, false)}
                              >
                                <XCircle className="size-3 text-destructive" />
                                {t("markMissing")}
                              </Button>
                            </div>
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
              </CardContent>
            </Card>

            {stats && stats.remaining === 0 && (
              <p className="mt-4 text-center text-sm font-medium text-emerald-600 dark:text-emerald-400">
                {t("inventoryDone")}
              </p>
            )}
          </>
        )}
      </main>
    </div>
  );
}
