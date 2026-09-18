import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { AppHeader } from "@/components/AppHeader";
import { ShieldAlert } from "lucide-react";
import { useI18n } from "@/i18n/I18nContext";
import { useUserRole } from "@/hooks/use-role";
import { api } from "@/convex/_generated/api";
import { useQuery } from "convex/react";

function fmtDateTime(ts: number, lang: string) {
  return new Date(ts).toLocaleString(lang === "ar" ? "ar-MA" : "fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const ACTION_COLORS: Record<string, string> = {
  suppression: "destructive",
  validation_vente: "default",
  ajustement_inventaire: "secondary",
};

export default function Audit() {
  const { t, lang } = useI18n();
  const { isAdmin, ready } = useUserRole();
  const logs = useQuery(
    api.auction.listAuditLogs,
    ready && isAdmin ? { limit: 150 } : "skip",
  );

  return (
    <div className="min-h-screen bg-background">
      <AppHeader />

      <main className="mx-auto w-full max-w-6xl px-6 py-10">
        <div>
          <p className="text-sm font-medium text-muted-foreground">{t("appName")}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{t("auditTitle")}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{t("auditSub")}</p>
        </div>

        {ready && !isAdmin ? (
          <Card className="mt-6 shadow-card">
            <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
              <div className="flex size-14 items-center justify-center rounded-2xl bg-destructive/10">
                <ShieldAlert className="size-7 text-destructive" />
              </div>
              <h2 className="text-lg font-semibold">{t("forbiddenTitle")}</h2>
              <p className="max-w-md text-sm text-muted-foreground">{t("forbiddenText")}</p>
            </CardContent>
          </Card>
        ) : (
          <Card className="mt-6 shadow-card">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{t("auditTitle")}</CardTitle>
              <CardDescription>{t("auditSub")}</CardDescription>
            </CardHeader>
            <CardContent className="px-0 pb-2">
              {logs === undefined ? (
                <div className="py-12 text-center text-sm text-muted-foreground">…</div>
              ) : logs.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-12 text-center">
                  <div className="flex size-12 items-center justify-center rounded-2xl bg-muted">
                    <ShieldAlert className="size-6 text-muted-foreground" />
                  </div>
                  <p className="text-sm text-muted-foreground">{t("noData")}</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="ps-6">{t("auditWhen")}</TableHead>
                      <TableHead>{t("auditAction")}</TableHead>
                      <TableHead className="hidden md:table-cell">{t("auditEntity")}</TableHead>
                      <TableHead className="hidden md:table-cell">{t("auditUser")}</TableHead>
                      <TableHead className="pe-6">{t("auditDetails")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {logs.map((l) => (
                      <TableRow key={l._id}>
                        <TableCell className="whitespace-nowrap ps-6 text-sm">
                          {fmtDateTime(l.timestamp, lang)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              (ACTION_COLORS[l.actionType] ?? "outline") as
                                | "destructive"
                                | "default"
                                | "secondary"
                                | "outline"
                            }
                            className="rounded-full"
                          >
                            {l.actionType}
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden font-mono text-xs text-muted-foreground md:table-cell">
                          {l.entityType}
                        </TableCell>
                        <TableCell className="hidden text-sm md:table-cell">
                          {l.userName ?? "—"}
                        </TableCell>
                        <TableCell className="pe-6 text-sm text-muted-foreground">
                          {l.details ?? "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
