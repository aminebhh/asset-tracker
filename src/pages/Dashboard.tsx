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
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { AppHeader } from "@/components/AppHeader";
import { useAuth } from "@/hooks/use-auth";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowLeft,
  Car,
  CircleDot,
  ClipboardList,
  Hash,
  LogIn,
  LogOut,
  MapPin,
  PackageOpen,
  Phone,
  ScanSearch,
  Search,
  User,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

type ItemDoc = {
  _id: Id<"items">;
  reference: string;
  label: string;
  category:
    | "automobile"
    | "moto"
    | "velo"
    | "electromenager"
    | "outil"
    | "autre";
  plateNumber?: string;
  brand?: string;
  model?: string;
  color?: string;
  notes?: string;
  ownerName: string;
  ownerPhone?: string;
  status: "en_stock" | "sorti";
  locationId?: Id<"locations">;
  enteredAt: number;
  exitedAt?: number;
  exitReason?: "restitution" | "enlevement" | "transfert" | "autre";
  locationLabel?: string | null;
};

const CATEGORY_LABELS: Record<ItemDoc["category"], string> = {
  automobile: "Automobile",
  moto: "Moto",
  velo: "Vélo",
  electromenager: "Électroménager",
  outil: "Outil",
  autre: "Autre",
};

const REASON_LABELS: Record<
  NonNullable<ItemDoc["exitReason"]>,
  string
> = {
  restitution: "Restitution au propriétaire",
  enlevement: "Enlèvement (fourrière)",
  transfert: "Transfert (justice / autre service)",
  autre: "Autre motif",
};

function formatDate(ts: number) {
  return new Date(ts).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function formatDateTime(ts: number) {
  return new Date(ts).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function StatusBadge({ status }: { status: ItemDoc["status"] }) {
  return status === "en_stock" ? (
    <Badge className="gap-1.5 rounded-full bg-primary/10 text-primary hover:bg-primary/10">
      <CircleDot className="size-3" />
      En stock
    </Badge>
  ) : (
    <Badge variant="secondary" className="gap-1.5 rounded-full">
      <PackageOpen className="size-3" />
      Sorti
    </Badge>
  );
}

type DialogMode =
  | { kind: "none" }
  | { kind: "entry" }
  | { kind: "exit"; item: ItemDoc }
  | { kind: "reenter"; item: ItemDoc };

export default function Dashboard() {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"all" | "en_stock" | "sorti">("all");
  const [category, setCategory] = useState<string>("all");
  const [selectedId, setSelectedId] = useState<Id<"items"> | null>(null);
  const [dialog, setDialog] = useState<DialogMode>({ kind: "none" });

  const results = useQuery(api.assets.searchItems, {
    q: q.trim() || undefined,
    status: status === "all" ? undefined : status,
    category:
      category === "all"
        ? undefined
        : (category as ItemDoc["category"]),
  });
  const locations = useQuery(api.assets.listLocations) ?? [];
  const stats = useQuery(api.assets.getStats) ?? null;
  const detail = useQuery(
    api.assets.getItem,
    selectedId ? { id: selectedId } : "skip",
  );

  const registerEntry = useMutation(api.assets.registerEntry);
  const registerExit = useMutation(api.assets.registerExit);
  const reenterItem = useMutation(api.assets.reenterItem);
  const bootstrap = useMutation(api.bootstrap.bootstrap);

  // Seed de démonstration au premier chargement (idempotent côté serveur)
  useEffect(() => {
    bootstrap().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleEntry = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      const id = await registerEntry({
        label: String(fd.get("label") ?? "").trim(),
        category: String(fd.get("category") ?? "autre") as ItemDoc["category"],
        ownerName: String(fd.get("ownerName") ?? "").trim(),
        plateNumber: String(fd.get("plateNumber") ?? "").trim() || undefined,
        brand: String(fd.get("brand") ?? "").trim() || undefined,
        model: String(fd.get("model") ?? "").trim() || undefined,
        color: String(fd.get("color") ?? "").trim() || undefined,
        ownerPhone: String(fd.get("ownerPhone") ?? "").trim() || undefined,
        notes: String(fd.get("notes") ?? "").trim() || undefined,
        locationId:
          fd.get("locationId") &&
          String(fd.get("locationId")) !== "none"
            ? (String(fd.get("locationId")) as Id<"locations">)
            : undefined,
      });
      toast.success("Bien enregistré — entrée au parc confirmée");
      setDialog({ kind: "none" });
      setSelectedId(id);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Erreur lors de l'enregistrement",
      );
    }
  };

  const handleExit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const item = (dialog as { kind: "exit"; item: ItemDoc }).item;
    try {
      await registerExit({
        itemId: item._id,
        reason: String(fd.get("reason") ?? "autre") as NonNullable<
          ItemDoc["exitReason"]
        >,
        note: String(fd.get("note") ?? "").trim() || undefined,
      });
      toast.success("Sortie enregistrée");
      setDialog({ kind: "none" });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Erreur lors de la sortie",
      );
    }
  };

  const handleReenter = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const item = (dialog as { kind: "reenter"; item: ItemDoc }).item;
    try {
      await reenterItem({
        itemId: item._id,
        locationId:
          fd.get("locationId") && String(fd.get("locationId")) !== "none"
            ? (String(fd.get("locationId")) as Id<"locations">)
            : undefined,
      });
      toast.success("Ré-entrée au parc enregistrée");
      setDialog({ kind: "none" });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Erreur lors de la ré-entrée",
      );
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <AppHeader />

      <main className="mx-auto w-full max-w-6xl px-6 py-10">
        {/* Page heading + stats */}
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              Registre du parc municipal
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">
              Rechercher un bien
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Par référence, plaque, désignation ou propriétaire.
            </p>
          </div>
          <Button
            className="gap-2 shadow-card"
            onClick={() => setDialog({ kind: "entry" })}
          >
            <LogIn className="size-4" />
            Nouvelle entrée
          </Button>
        </div>

        {/* Stat tiles */}
        <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { label: "Biens enregistrés", value: stats?.total ?? null, icon: Hash },
            { label: "En stock", value: stats?.enStock ?? null, icon: PackageOpen },
            { label: "Sorties", value: stats?.sortis ?? null, icon: LogOut },
            { label: "Automobiles & motos", value: stats?.automobiles ?? null, icon: Car },
          ].map((s) => (
            <Card key={s.label} className="shadow-card">
              <CardContent className="flex items-center gap-4 p-5">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <s.icon className="size-5" />
                </div>
                <div>
                  <p className="text-2xl font-semibold tabular-nums leading-none">
                    {s.value ?? "—"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{s.label}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Search bar */}
        <Card className="mt-8 shadow-card">
          <CardContent className="p-5">
            <div className="flex flex-col gap-3 md:flex-row">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="BS-2026-0007, AB-123-CD, Renault Clio, Diallo…"
                  className="h-10 pl-9"
                />
              </div>
              <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
                <SelectTrigger className="h-10 w-full md:w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les statuts</SelectItem>
                  <SelectItem value="en_stock">En stock</SelectItem>
                  <SelectItem value="sorti">Sorti</SelectItem>
                </SelectContent>
              </Select>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="h-10 w-full md:w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toutes catégories</SelectItem>
                  {(Object.keys(CATEGORY_LABELS) as ItemDoc["category"][]).map((c) => (
                    <SelectItem key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Results table */}
        <Card className="mt-6 shadow-card">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {results === undefined
                ? "Recherche…"
                : `${results.length} bien${results.length > 1 ? "s" : ""} trouvé${results.length > 1 ? "s" : ""}`}
            </CardTitle>
            <CardDescription>
              Cliquez sur une ligne pour ouvrir la fiche du bien.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0 pb-2">
            {results === undefined ? (
              <div className="space-y-3 px-6 pb-4">
                {[...Array(4)].map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : results.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-12 text-center">
                <div className="flex size-12 items-center justify-center rounded-2xl bg-muted">
                  <ScanSearch className="size-6 text-muted-foreground" />
                </div>
                <p className="font-medium">Aucun bien trouvé</p>
                <p className="max-w-sm text-sm text-muted-foreground">
                  Vérifiez la référence ou le plaque d'immatriculation, ou
                  enregistrez une nouvelle entrée.
                </p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-6">Référence</TableHead>
                    <TableHead>Désignation</TableHead>
                    <TableHead className="hidden md:table-cell">Propriétaire</TableHead>
                    <TableHead className="hidden lg:table-cell">Emplacement</TableHead>
                    <TableHead className="pr-6 text-right">Statut</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {results.map((item) => (
                    <TableRow
                      key={item._id}
                      onClick={() => setSelectedId(item._id)}
                      className="cursor-pointer"
                    >
                      <TableCell className="pl-6 font-mono text-xs text-muted-foreground">
                        {item.reference}
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{item.label}</p>
                        {item.plateNumber && (
                          <p className="text-xs text-muted-foreground">
                            {item.plateNumber}
                            {item.brand ? ` · ${item.brand}` : ""}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {item.ownerName}
                      </TableCell>
                      <TableCell className="hidden text-sm lg:table-cell">
                        {item.status === "en_stock"
                          ? item.locationLabel ?? "—"
                          : "—"}
                      </TableCell>
                      <TableCell className="pr-6 text-right">
                        <StatusBadge status={item.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </main>
      {detail?.item && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-foreground/25 backdrop-blur-[2px]"
          onClick={() => setSelectedId(null)}
        >
          <div
            className="h-full w-full max-w-lg overflow-y-auto border-l border-border bg-background shadow-card-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-border/60 bg-background/90 px-6 py-4 backdrop-blur-md">
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                onClick={() => setSelectedId(null)}
              >
                <ArrowLeft className="size-4" />
              </Button>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {detail.item.label}
                </p>
                <p className="font-mono text-xs text-muted-foreground">
                  {detail.item.reference}
                </p>
              </div>
              <div className="ml-auto">
                <StatusBadge status={detail.item.status} />
              </div>
            </div>

            <div className="space-y-6 px-6 py-6">
              {/* Identity */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
                  <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <User className="size-3.5" /> Propriétaire
                  </p>
                  <p className="mt-2 text-sm font-medium">{detail.item.ownerName}</p>
                  {detail.item.ownerPhone && (
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Phone className="size-3" /> {detail.item.ownerPhone}
                    </p>
                  )}
                </div>
                <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
                  <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <MapPin className="size-3.5" /> Emplacement
                  </p>
                  {detail.item.status === "en_stock" ? (
                    <p className="mt-2 text-sm font-medium">
                      {detail.location
                        ? `${detail.location.code} — ${detail.location.label}`
                        : "Non assigné"}
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-muted-foreground">
                      Bien sorti du parc
                    </p>
                  )}
                </div>
                <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
                  <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <Car className="size-3.5" /> Description
                  </p>
                  <p className="mt-2 text-sm font-medium">
                    {CATEGORY_LABELS[detail.item.category]}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {[
                      detail.item.brand,
                      detail.item.model,
                      detail.item.color,
                      detail.item.plateNumber,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
                  <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <ClipboardList className="size-3.5" /> Dates clés
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Entrée : {formatDate(detail.item.enteredAt)}
                  </p>
                  {detail.item.exitedAt && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Sortie : {formatDate(detail.item.exitedAt)}
                    </p>
                  )}
                  {detail.item.exitReason && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Motif : {REASON_LABELS[detail.item.exitReason]}
                    </p>
                  )}
                </div>
              </div>

              {detail.item.notes && (
                <div className="rounded-xl border border-border/70 bg-muted/50 p-4 text-sm text-muted-foreground">
                  {detail.item.notes}
                </div>
              )}

              <Separator />

              {/* Movements */}
              <div>
                <p className="text-sm font-semibold">Historique des mouvements</p>
                <div className="mt-4 space-y-4">
                  {detail.movements.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Aucun mouvement enregistré.
                    </p>
                  ) : (
                    detail.movements.map((m) => (
                      <div key={m._id} className="flex gap-3">
                        <span
                          className={
                            m.type === "entree"
                              ? "mt-1.5 size-2 shrink-0 rounded-full bg-primary"
                              : "mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground/50"
                          }
                        />
                        <div>
                          <p className="text-sm font-medium">
                            {m.type === "entree" ? "Entrée" : "Sortie"}
                            {m.type === "sortie" && m.exitReason
                              ? ` — ${REASON_LABELS[m.exitReason]}`
                              : ""}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatDateTime(m.at)}
                            {m.note ? ` · ${m.note}` : ""}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="sticky bottom-0 border-t border-border/60 bg-background/95 px-6 py-4 backdrop-blur-md">
              {detail.item.status === "en_stock" ? (
                <Button
                  className="w-full gap-2"
                  variant="destructive"
                  onClick={() => setDialog({ kind: "exit", item: detail.item })}
                >
                  <LogOut className="size-4" />
                  Enregistrer une sortie
                </Button>
              ) : (
                <Button
                  className="w-full gap-2"
                  onClick={() =>
                    setDialog({ kind: "reenter", item: detail.item })
                  }
                >
                  <LogIn className="size-4" />
                  Ré-entrer au parc
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Entry dialog */}
      {dialog.kind === "entry" && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-4 backdrop-blur-[2px]"
          onClick={() => setDialog({ kind: "none" })}
        >
          <Card
            className="w-full max-w-xl shadow-card-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <LogIn className="size-5 text-primary" />
                Nouvelle entrée au parc
              </CardTitle>
              <CardDescription>
                La référence est attribuée automatiquement.
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleEntry}>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="label">Désignation du bien *</Label>
                  <Input
                    id="label"
                    name="label"
                    required
                    placeholder="Ex : Renault Clio grise, tondeuse Stihl…"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Catégorie *</Label>
                  <Select name="category" defaultValue="automobile">
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(CATEGORY_LABELS) as ItemDoc["category"][]).map((c) => (
                        <SelectItem key={c} value={c}>
                          {CATEGORY_LABELS[c]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="plateNumber">Plaque d'immatriculation</Label>
                  <Input id="plateNumber" name="plateNumber" placeholder="AB-123-CD" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ownerName">Propriétaire / détenteur *</Label>
                  <Input id="ownerName" name="ownerName" required placeholder="Nom complet" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ownerPhone">Téléphone</Label>
                  <Input id="ownerPhone" name="ownerPhone" placeholder="06 12 34 56 78" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="brand">Marque</Label>
                  <Input id="brand" name="brand" placeholder="Renault" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="model">Modèle</Label>
                  <Input id="model" name="model" placeholder="Clio IV" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="color">Couleur</Label>
                  <Input id="color" name="color" placeholder="Gris" />
                </div>
                <div className="space-y-2">
                  <Label>Emplacement</Label>
                  <Select name="locationId" defaultValue="none">
                    <SelectTrigger>
                      <SelectValue placeholder="Choisir…" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Non assigné</SelectItem>
                      {locations.map((l) => (
                        <SelectItem key={l._id} value={l._id}>
                          {l.code} — {l.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="notes">Observations</Label>
                  <Textarea
                    id="notes"
                    name="notes"
                    rows={2}
                    placeholder="État du bien, rayures, accessoires…"
                  />
                </div>
              </CardContent>
              <div className="flex justify-end gap-2 px-6 pb-6">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialog({ kind: "none" })}
                >
                  Annuler
                </Button>
                <Button type="submit">Enregistrer l'entrée</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Exit dialog */}
      {dialog.kind === "exit" && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-4 backdrop-blur-[2px]"
          onClick={() => setDialog({ kind: "none" })}
        >
          <Card
            className="w-full max-w-md shadow-card-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <LogOut className="size-5 text-destructive" />
                Sortie du parc
              </CardTitle>
              <CardDescription>
                {dialog.item.label} · {dialog.item.reference}
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleExit}>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Motif de sortie *</Label>
                  <Select name="reason" defaultValue="restitution">
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(REASON_LABELS) as Array<NonNullable<ItemDoc["exitReason"]>>).map(
                        (r) => (
                          <SelectItem key={r} value={r}>
                            {REASON_LABELS[r]}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="exit-note">Note</Label>
                  <Textarea
                    id="exit-note"
                    name="note"
                    rows={2}
                    placeholder="Ex : restitué contre décharge signée"
                  />
                </div>
              </CardContent>
              <div className="flex justify-end gap-2 px-6 pb-6">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialog({ kind: "none" })}
                >
                  Annuler
                </Button>
                <Button type="submit" variant="destructive">
                  Confirmer la sortie
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Re-enter dialog */}
      {dialog.kind === "reenter" && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-4 backdrop-blur-[2px]"
          onClick={() => setDialog({ kind: "none" })}
        >
          <Card
            className="w-full max-w-md shadow-card-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <LogIn className="size-5 text-primary" />
                Ré-entrée au parc
              </CardTitle>
              <CardDescription>
                {dialog.item.label} · {dialog.item.reference}
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleReenter}>
              <CardContent>
                <div className="space-y-2">
                  <Label>Nouvel emplacement</Label>
                  <Select name="locationId" defaultValue="none">
                    <SelectTrigger>
                      <SelectValue placeholder="Choisir…" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Non assigné</SelectItem>
                      {locations.map((l) => (
                        <SelectItem key={l._id} value={l._id}>
                          {l.code} — {l.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
              <div className="flex justify-end gap-2 px-6 pb-6">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialog({ kind: "none" })}
                >
                  Annuler
                </Button>
                <Button type="submit">Confirmer la ré-entrée</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
