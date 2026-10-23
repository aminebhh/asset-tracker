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
import { QrScanner } from "@/components/QrScanner";
import { ExcelImportButton } from "@/components/ExcelImportButton";
import { ItemQrCode, QrDownloadButton } from "@/components/ItemQrCode";
import {
  ItemPhotoPicker,
  type LocalPhotoItem,
} from "@/components/ItemPhotoPicker";
import {
  EntryAiFill,
  type AiRecognizedFields,
} from "@/components/EntryAiFill";
import { useAuth } from "@/hooks/use-auth";
import { PrintHeader } from "@/components/PrintHeader";
import { usePrintStyles } from "@/hooks/use-print";
import { useI18n } from "@/i18n/I18nContext";
import type { TranslationKey } from "@/i18n/translations";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useConvex, useMutation, useQuery } from "convex/react";
import {
  ArrowLeft,
  BadgeCheck,
  CalendarCog,
  Car,
  CircleDot,
  ClipboardList,
  Gavel,
  Hash,
  Image as ImageIcon,
  Keyboard,
  LogIn,
  LogOut,
  PackageOpen,
  Pencil,
  Phone,
  Printer,
  QrCode,
  Scale,
  Undo2,
  ScanSearch,
  Search,
  Trash2,
  User,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { parseQrPayload } from "@/lib/qr";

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
  seizingAuthority?: string;
  seizurePvNumber?: string;
  status: "en_stock" | "sorti" | "eligible_vente" | "vendu";
  locationId?: Id<"locations">;
  enteredAt: number;
  exitedAt?: number;
  exitReason?: "restitution" | "enlevement" | "transfert" | "autre";
  exitPvNumber?: string;
  exitReceiptNumber?: string;
  locationLabel?: string | null;
};

type MovementDoc = {
  _id: Id<"movements">;
  type: "entree" | "sortie";
  at: number;
  exitDate?: number;
  exitReason?: "restitution" | "enlevement" | "transfert" | "autre";
  pvNumber?: string;
  receiptNumber?: string;
  note?: string;
};

const CATEGORY_KEYS: Record<ItemDoc["category"], TranslationKey> = {
  automobile: "catAutomobile",
  moto: "catMoto",
  velo: "catVelo",
  electromenager: "catElectromenager",
  outil: "catOutil",
  autre: "catAutre",
};

const REASON_KEYS: Record<
  NonNullable<ItemDoc["exitReason"]>,
  TranslationKey
> = {
  restitution: "reasonRestitution",
  enlevement: "reasonEnlevement",
  transfert: "reasonTransfert",
  autre: "reasonAutre",
};

function todayIso(): string {
  return isoFromTs(Date.now());
}

/** yyyy-mm-dd en heure LOCALE (évite le décalage UTC de toISOString). */
function isoFromTs(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function StatusBadge({ status, label }: { status: ItemDoc["status"]; label: string }) {
  if (status === "eligible_vente") {
    return (
      <Badge className="gap-1.5 rounded-full bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-400">
        <Gavel className="size-3" />
        {label}
      </Badge>
    );
  }
  if (status === "vendu") {
    return (
      <Badge className="gap-1.5 rounded-full bg-emerald-600/10 text-emerald-700 hover:bg-emerald-600/10 dark:text-emerald-400">
        <BadgeCheck className="size-3" />
        {label}
      </Badge>
    );
  }
  return status === "en_stock" ? (
    <Badge className="gap-1.5 rounded-full bg-primary/10 text-primary hover:bg-primary/10">
      <CircleDot className="size-3" />
      {label}
    </Badge>
  ) : (
    <Badge variant="secondary" className="gap-1.5 rounded-full">
      <PackageOpen className="size-3" />
      {label}
    </Badge>
  );
}

type DialogMode =
  | { kind: "none" }
  | { kind: "entry" }
  | { kind: "exit"; item: ItemDoc }
  | { kind: "reenter"; item: ItemDoc }
  | { kind: "editDates"; item: ItemDoc }
  | { kind: "editItem"; item: ItemDoc };

export default function Dashboard() {
  const { user } = useAuth();
  const { t, lang } = useI18n();
  const { printElement } = usePrintStyles();
  // Initialisation depuis l'URL (?qr=RÉF pour ouverture par QR papier,
  // ?scan=1 pour le raccourci scanner de la PWA) — sans effet de bord.
  const [q, setQ] = useState(
    () => new URLSearchParams(window.location.search).get("qr") ?? "",
  );
  const [status, setStatus] = useState<"all" | "en_stock" | "sorti">("all");
  const [category, setCategory] = useState<string>("all");
  const [selectedId, setSelectedId] = useState<Id<"items"> | null>(null);
  const [dialog, setDialog] = useState<DialogMode>({ kind: "none" });
  const [qrInput, setQrInput] = useState("");
  const [qrOpen, setQrOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(
    () => new URLSearchParams(window.location.search).get("scan") === "1",
  );
  const [entryPhotos, setEntryPhotos] = useState<LocalPhotoItem[]>([]);
  const [photoRefresh, setPhotoRefresh] = useState(0);
  /** Selects contrôlés du formulaire d'entrée (préremplissables par l'IA). */
  const [entrySelects, setEntrySelects] = useState<{
    category: ItemDoc["category"];
    locationId: string;
  }>({ category: "automobile", locationId: "none" });
  const entryFormRef = useRef<HTMLFormElement | null>(null);

  const results = useQuery(api.assets.searchItems, {
    q: q.trim() || undefined,
    status: status === "all" ? undefined : status,
    category:
      category === "all" ? undefined : (category as ItemDoc["category"]),
  });

  const locations = useQuery(api.assets.listLocations) ?? [];
  const stats = useQuery(api.assets.getStats) ?? null;
  const detail = useQuery(
    api.assets.getItem,
    selectedId ? { id: selectedId } : "skip",
  );

  const convex = useConvex();

  /** Ouvre la fiche d'un bien. */
  const openDetail = (id: Id<"items">) => {
    setSelectedId(id);
  };

  /**
   * Résout une référence scannée/collée : d'abord dans les résultats
   * chargés, puis via la recherche exacte (référence/plaque) qui reste
   * fiable même hors des 60 premiers résultats ou sous filtres actifs.
   */
  const resolveQrRef = async (ref: string): Promise<Id<"items"> | null> => {
    const needle = ref.toLowerCase();
    const local = results?.find(
      (item) =>
        item.reference.toLowerCase() === needle ||
        (item.plateNumber ?? "").toLowerCase() === needle,
    );
    if (local) return local._id;
    try {
      const exact = await convex.query(api.assets.getByReferenceOrPlate, {
        code: ref,
      });
      return exact ? exact._id : null;
    } catch {
      return null;
    }
  };

  /** Scan caméra : ouvre la fiche si trouvé, sinon message d'erreur. */
  const handleScanRef = async (ref: string) => {
    const id = await resolveQrRef(ref);
    if (id) openDetail(id);
    else toast.error(t("qrNotFound"));
  };

  const registerEntry = useMutation(api.assets.registerEntry);
  const registerExit = useMutation(api.assets.registerExit);
  const reenterItem = useMutation(api.assets.reenterItem);
  const cancelExit = useMutation(api.assets.cancelExit);
  const deleteItem = useMutation(api.assets.deleteItem);
  const updateItemDates = useMutation(api.assets.updateItemDates);
  const updateItem = useMutation(api.assets.updateItem);
  const generateUploadUrl = useMutation(api.itemPhotos.generateUploadUrl);
  const attachPhoto = useMutation(api.itemPhotos.attach);
  const bootstrap = useMutation(api.bootstrap.bootstrap);

  const isAdmin = user?.role === "admin";

  // Seed de démonstration au premier chargement (idempotent côté serveur).
  // La promotion automatique en administrateur (claimAdmin) a été retirée :
  // l'accès ADMIN est réservé aux comptes créés par le seed ou par /users.
  useEffect(() => {
    bootstrap().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const formatDate = (ts: number) =>
    new Date(ts).toLocaleDateString(lang === "ar" ? "ar-TN" : "fr-FR", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });

  const formatDateTime = (ts: number) =>
    new Date(ts).toLocaleString(lang === "ar" ? "ar-TN" : "fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  /** Upload des photos prises pendant la saisie, une fois le bien créé. */
  const uploadEntryPhotos = async (itemId: Id<"items">, photos: LocalPhotoItem[]) => {
    for (const photo of photos) {
      try {
        const uploadUrl = await generateUploadUrl();
        const res = await fetch(uploadUrl, {
          method: "POST",
          headers: { "Content-Type": "image/jpeg" },
          body: photo.file,
        });
        if (!res.ok) throw new Error("upload-failed");
        const { storageId } = (await res.json()) as { storageId: string };
        await attachPhoto({ itemId, storageId: storageId as Id<"_storage"> });
      } catch {
        toast.error(t("photoUploadFailed"));
      }
    }
    setEntryPhotos([]);
  };

  /**
   * Préremplissage des champs par la reconnaissance IA : chaque champ
   * détecté devient la valeur par défaut du formulaire d'entrée.
   * Les inputs non contrôlés sont remplis en DOM ; les Selects passent
   * par l'état contrôlé `entrySelects` (axe catégorie / emplacement).
   */
  const applyAiFields = (f: AiRecognizedFields) => {
    const form = entryFormRef.current;
    if (form) {
      const set = (id: string, val?: string) => {
        if (!val) return;
        const el = form.elements.namedItem(id);
        if (
          el instanceof HTMLInputElement ||
          el instanceof HTMLTextAreaElement
        ) {
          el.value = val;
        }
      };
      set("label", f.label);
      set("plateNumber", f.plateNumber);
      set("brand", f.brand);
      set("model", f.model);
      set("color", f.color);
      set("ownerName", f.ownerName);
      set("ownerPhone", f.ownerPhone);
      set("seizingAuthority", f.seizingAuthority);
      set("seizurePvNumber", f.seizurePvNumber);
      set("notes", f.notes);
    }
    setEntrySelects((prev) => ({
      ...prev,
      category: Object.keys(CATEGORY_KEYS).includes(
        f.category ?? "__none",
      )
        ? (f.category as ItemDoc["category"])
        : prev.category,
    }));
  };

  const handleEntry = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    // Catégorie / emplacement : Selects contrôlés (préremplissables par l'IA).
    const locationId = entrySelects.locationId;
    try {
      const id = await registerEntry({
        label: String(fd.get("label") ?? "").trim(),
        category: entrySelects.category,
        ownerName: String(fd.get("ownerName") ?? "").trim(),
        plateNumber: String(fd.get("plateNumber") ?? "").trim() || undefined,
        brand: String(fd.get("brand") ?? "").trim() || undefined,
        model: String(fd.get("model") ?? "").trim() || undefined,
        color: String(fd.get("color") ?? "").trim() || undefined,
        ownerPhone: String(fd.get("ownerPhone") ?? "").trim() || undefined,
        seizingAuthority:
          String(fd.get("seizingAuthority") ?? "").trim() || undefined,
        seizurePvNumber:
          String(fd.get("seizurePvNumber") ?? "").trim() || undefined,
        notes: String(fd.get("notes") ?? "").trim() || undefined,
        entryDate: String(fd.get("entryDate") ?? "").trim() || undefined,
        locationId:
          locationId !== "none"
            ? (locationId as Id<"locations">)
            : undefined,
      });
      toast.success(t("entrySuccess"));
      await uploadEntryPhotos(id, entryPhotos);
      setDialog({ kind: "none" });
      openDetail(id);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t("errorGeneric"),
      );
    }
  };

  const handleUpdateDates = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const item = (dialog as { kind: "editDates"; item: ItemDoc }).item;
    const fd = new FormData(e.currentTarget);
    const entered = fd.get("enteredAt");
    const exited = fd.get("exitedAt");
    if (!entered) return;
    try {
      await updateItemDates({
        itemId: item._id,
        enteredAt: new Date(String(entered)).getTime(),
        exitedAt:
          item.exitedAt !== undefined && exited
            ? new Date(String(exited)).getTime()
            : undefined,
      });
      toast.success(t("datesUpdated"));
      setDialog({ kind: "none" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  /** Édition de toutes les informations du bien (ADMIN). */
  const handleEditItem = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const item = (dialog as { kind: "editItem"; item: ItemDoc }).item;
    const fd = new FormData(e.currentTarget);
    try {
      await updateItem({
        itemId: item._id,
        label: String(fd.get("label") ?? "").trim(),
        category: String(fd.get("category") ?? "autre") as ItemDoc["category"],
        ownerName: String(fd.get("ownerName") ?? "").trim(),
        plateNumber: String(fd.get("plateNumber") ?? "").trim() || undefined,
        brand: String(fd.get("brand") ?? "").trim() || undefined,
        model: String(fd.get("model") ?? "").trim() || undefined,
        color: String(fd.get("color") ?? "").trim() || undefined,
        ownerPhone: String(fd.get("ownerPhone") ?? "").trim() || undefined,
        seizingAuthority: String(fd.get("seizingAuthority") ?? "").trim() || undefined,
        seizurePvNumber: String(fd.get("seizurePvNumber") ?? "").trim() || undefined,
        notes: String(fd.get("notes") ?? "").trim() || undefined,
        locationId:
          fd.get("locationId") && String(fd.get("locationId")) !== "none"
            ? (String(fd.get("locationId")) as Id<"locations">)
            : undefined,
      });
      toast.success(t("itemUpdated"));
      setDialog({ kind: "none" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  const handleExit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const item = (dialog as { kind: "exit"; item: ItemDoc }).item;
    const exitDate = String(fd.get("exitDate") ?? "").trim();
    const pvNumber = String(fd.get("pvNumber") ?? "").trim();
    const receiptNumber = String(fd.get("receiptNumber") ?? "").trim();
    if (!exitDate || !pvNumber || !receiptNumber) {
      toast.error(t("requiredHint"));
      return;
    }
    try {
      await registerExit({
        itemId: item._id,
        reason: String(fd.get("reason") ?? "autre") as NonNullable<
          ItemDoc["exitReason"]
        >,
        exitDate,
        pvNumber,
        receiptNumber,
        note: String(fd.get("note") ?? "").trim() || undefined,
      });
      toast.success(t("exitSuccess"));
      setDialog({ kind: "none" });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t("exitError"),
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
        entryDate: String(fd.get("entryDate") ?? "").trim() || undefined,
        locationId:
          fd.get("locationId") && String(fd.get("locationId")) !== "none"
            ? (String(fd.get("locationId")) as Id<"locations">)
            : undefined,
      });
      toast.success(t("reenterSuccess"));
      setDialog({ kind: "none" });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t("reenterError"),
      );
    }
  };

  // Recherche par QR (collage manuel) : ouvre la fiche correspondante.
  const handleQrSearch = async () => {
    const ref = parseQrPayload(qrInput);
    if (!ref) {
      toast.error(t("qrNotFound"));
      return;
    }
    const id = await resolveQrRef(ref);
    if (id) {
      openDetail(id);
      setQrOpen(false);
      setQrInput("");
    } else {
      toast.error(t("qrNotFound"));
    }
  };

  // Ouvre le formulaire d'entrée avec ses valeurs par défaut (dont selects IA).
  const openEntryDialog = () => {
    setEntrySelects({ category: "automobile", locationId: "none" });
    setDialog({ kind: "entry" });
  };

  // Nettoie l'URL après ouverture via ?qr= / ?scan=1 (sans setState).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("qr") || params.get("scan")) {
      params.delete("qr");
      params.delete("scan");
      const next =
        window.location.pathname +
        (params.toString() ? `?${params.toString()}` : "");
      window.history.replaceState(null, "", next);
    }
  }, []);

  const foundLabel =
    results === undefined
      ? t("searching")
      : `${results.length} ${results.length > 1 ? t("foundMany") : t("foundOne")}`;

  const statusLabel = (s: ItemDoc["status"]) =>
    s === "en_stock"
      ? t("inStock")
      : s === "eligible_vente"
        ? t("auctionEligible")
        : s === "vendu"
          ? t("auctionSold")
          : t("out");

  return (
    <div className="min-h-screen bg-background">
      <AppHeader />

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        {/* Page heading + stats */}
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              {t("registry")}
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">
              {t("searchTitle")}
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {t("searchHint")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ExcelImportButton />
            <Button
              className="gap-2 shadow-card"
              onClick={openEntryDialog}
            >
              <LogIn className="size-4" />
              {t("newEntry")}
            </Button>
          </div>
        </div>

        {/* Stat tiles */}
        <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { label: t("statTotal"), value: stats?.total ?? null, icon: Hash },
            { label: t("statStock"), value: stats?.enStock ?? null, icon: PackageOpen },
            { label: t("statExits"), value: stats?.sortis ?? null, icon: LogOut },
            { label: t("statVehicles"), value: stats?.automobiles ?? null, icon: Car },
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
                <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t("searchPlaceholder")}
                  className="h-10 ps-9"
                />
              </div>
              <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
                <SelectTrigger className="h-10 w-full md:w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("allStatuses")}</SelectItem>
                  <SelectItem value="en_stock">{t("inStock")}</SelectItem>
                  <SelectItem value="sorti">{t("out")}</SelectItem>
                </SelectContent>
              </Select>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="h-10 w-full md:w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("allCategories")}</SelectItem>
                  {(Object.keys(CATEGORY_KEYS) as ItemDoc["category"][]).map((c) => (
                    <SelectItem key={c} value={c}>
                      {t(CATEGORY_KEYS[c])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {/* Ouvre directement le scanner caméra (mobile/PWA). */}
              <Button
                type="button"
                variant="outline"
                className="h-10 gap-2"
                onClick={() => setScanOpen(true)}
              >
                <QrCode className="size-4" />
                <span className="hidden sm:inline">{t("qrScanBtn")}</span>
              </Button>
              {/* Saisie manuelle : coller une référence / un contenu QR. */}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-10 w-10 shrink-0 text-muted-foreground"
                aria-label={t("qrScanPlaceholder")}
                title={t("qrScanPlaceholder")}
                onClick={() => setQrOpen((v) => !v)}
              >
                <Keyboard className="size-4" />
              </Button>
            </div>
            {qrOpen && (
              <div className="mt-3 flex flex-col gap-2 rounded-lg border bg-muted/40 p-3 md:flex-row">
                <Input
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder={t("qrScanPlaceholder")}
                  className="h-9 flex-1"
                  onKeyDown={(e) => e.key === "Enter" && handleQrSearch()}
                />
                <Button
                  type="button"
                  size="sm"
                  className="gap-2"
                  onClick={handleQrSearch}
                >
                  <ScanSearch className="size-4" />
                  {t("qrSearchBtn")}
                </Button>
                <p className="text-xs text-muted-foreground md:hidden">
                  {t("qrScanHint")}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Scanner QR via la caméra (bouton QR ou raccourci ?scan=1). */}
        <QrScanner
          open={scanOpen}
          onOpenChange={setScanOpen}
          onResult={(ref) => void handleScanRef(ref)}
        />

        {/* Results table */}
        <Card className="mt-6 shadow-card">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{foundLabel}</CardTitle>
            <CardDescription>{t("tableHint")}</CardDescription>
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
                <p className="font-medium">{t("noResultsTitle")}</p>
                <p className="max-w-sm text-sm text-muted-foreground">
                  {t("noResultsText")}
                </p>
              </div>
            ) : (
            <div className="max-h-[70vh] overflow-auto">
              <Table>
                <TableHeader className="sticky top-0 z-10 bg-background">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="ps-6">{t("thReference")}</TableHead>
                    <TableHead>{t("thDesignation")}</TableHead>
                    <TableHead>{t("importColCategory")}</TableHead>
                    <TableHead>{t("thPlate")}</TableHead>
                    <TableHead>{t("fBrand")}</TableHead>
                    <TableHead>{t("fModel")}</TableHead>
                    <TableHead>{t("fColor")}</TableHead>
                    <TableHead>{t("thPhone")}</TableHead>
                    <TableHead>{t("thOwner")}</TableHead>
                    <TableHead>{t("thAuthority")}</TableHead>
                    <TableHead>{t("thPv")}</TableHead>
                    <TableHead>{t("thEntryDate")}</TableHead>
                    <TableHead>{t("thExitDate")}</TableHead>
                    <TableHead>{t("thLocation")}</TableHead>
                    <TableHead className="pe-6 text-end">{t("thStatus")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {results.map((item) => (
                    <TableRow
                      key={item._id}
                      onClick={() => openDetail(item._id)}
                      className="cursor-pointer"
                    >
                      <TableCell className="whitespace-nowrap ps-6 font-mono text-xs text-muted-foreground">
                        {item.reference}
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{item.label}</p>
                        {item.notes && (
                          <p className="text-xs text-muted-foreground">
                            {item.notes}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {t(CATEGORY_KEYS[item.category])}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-xs">
                        {item.plateNumber ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs">
                        {item.brand ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs">
                        {item.model ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs">
                        {item.color ?? "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-xs">
                        {item.ownerPhone ?? "—"}
                      </TableCell>
                      <TableCell className="text-sm">
                        {item.ownerName}
                      </TableCell>
                      <TableCell className="text-xs">
                        {item.seizingAuthority ?? "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        {item.seizurePvNumber ?? "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        {formatDate(item.enteredAt)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        {item.exitedAt ? (
                          <>
                            {formatDate(item.exitedAt)}
                            {item.exitReason && (
                              <span className="block text-[10px] text-muted-foreground">
                                {t(REASON_KEYS[item.exitReason] ?? "reasonAutre")}
                              </span>
                            )}
                          </>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {item.status === "en_stock"
                          ? item.locationLabel ?? "—"
                          : "—"}
                      </TableCell>
                      <TableCell className="pe-6 text-end">
                        <StatusBadge
                          status={item.status}
                          label={statusLabel(item.status)}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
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
            className="h-full w-full max-w-lg overflow-y-auto border-s border-border bg-background shadow-card-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-border/60 bg-background/90 px-6 py-4 backdrop-blur-md">
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                onClick={() => setSelectedId(null)}
              >
                <ArrowLeft className="size-4 rtl:rotate-180" />
              </Button>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {detail.item.label}
                </p>
                <p className="font-mono text-xs text-muted-foreground">
                  {detail.item.reference}
                </p>
              </div>
              <div className="ms-auto flex items-center gap-1.5">
                <Button
                  variant="ghost"
                  size="icon"
                  className="no-print size-8"
                  onClick={() => printElement()}
                >
                  <Printer className="size-4" />
                </Button>
                <StatusBadge
                  status={detail.item.status}
                  label={statusLabel(detail.item.status)}
                />
              </div>
            </div>

            {/* Fiche imprimable : tenue garantie sur une seule page A4
                (mise à l'échelle automatique, cf. use-print.ts). */}
            <div className="print-area print-fit-one-page space-y-5 px-6 py-6">
              <div className="hidden print:block">
                <PrintHeader title={t("assetCardTitle")} />
              </div>

              {/* Identité : référence + QR proéminent */}
              <div className="flex items-start gap-5 rounded-xl border border-border/70 bg-card p-4 shadow-card">
                <div className="shrink-0">
                  <ItemQrCode reference={detail.item.reference} size={120} />
                  <p className="mt-1 text-center font-mono text-[10px] text-muted-foreground">
                    {detail.item.reference}
                  </p>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-semibold leading-tight">
                    {detail.item.label}
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {t(CATEGORY_KEYS[detail.item.category])}
                    {detail.item.brand ? ` · ${detail.item.brand}` : ""}
                    {detail.item.model ? ` · ${detail.item.model}` : ""}
                  </p>
                  <div className="mt-2 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
                    <p>
                      <span className="text-muted-foreground">{t("thReference")} :</span>{" "}
                      <span className="font-mono font-medium">{detail.item.reference}</span>
                    </p>
                    <p>
                      <span className="text-muted-foreground">{t("thPlate")} :</span>{" "}
                      <span className="font-mono font-medium">{detail.item.plateNumber ?? "—"}</span>
                    </p>
                    <p>
                      <span className="text-muted-foreground">{t("fColor")} :</span>{" "}
                      <span className="font-medium">{detail.item.color ?? "—"}</span>
                    </p>
                    <p>
                      <span className="text-muted-foreground">{t("thStatus")} :</span>{" "}
                      <span className="font-medium">{statusLabel(detail.item.status)}</span>
                    </p>
                    <p>
                      <span className="text-muted-foreground">{t("thLocation")} :</span>{" "}
                      <span className="font-medium">
                        {detail.item.status === "en_stock"
                          ? detail.location
                            ? `${detail.location.code} — ${detail.location.label}`
                            : t("notAssigned")
                          : t("exitedNote")}
                      </span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Champs détaillés */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border/70 bg-card p-3 shadow-card">
                  <p className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    <User className="size-3" /> {t("ownerCard")}
                  </p>
                  <p className="mt-1 text-sm font-medium">{detail.item.ownerName}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <Phone className="size-3" /> {detail.item.ownerPhone ?? t("notSpecified")}
                  </p>
                </div>
                <div className="rounded-xl border border-border/70 bg-card p-3 shadow-card">
                  <p className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    <Scale className="size-3" /> {t("seizureCard")}
                  </p>
                  <p className="mt-1 text-sm font-medium">
                    {detail.item.seizingAuthority ?? t("notSpecified")}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {t("fSeizurePv")} : {detail.item.seizurePvNumber ?? t("notSpecified")}
                  </p>
                </div>
                <div className="rounded-xl border border-border/70 bg-card p-3 shadow-card">
                  <p className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    <ClipboardList className="size-3" /> {t("datesCard")}
                  </p>
                  <div className="mt-1 space-y-0.5 text-xs">
                    <p>
                      <span className="text-muted-foreground">{t("thEntryDate")} :</span>{" "}
                      <span className="font-medium">{formatDate(detail.item.enteredAt)}</span>
                    </p>
                    {detail.item.exitedAt && (
                      <p>
                        <span className="text-muted-foreground">{t("exitDateLabel")} :</span>{" "}
                        <span className="font-medium">{formatDate(detail.item.exitedAt)}</span>
                      </p>
                    )}
                    {detail.item.exitReason && (
                      <p>
                        <span className="text-muted-foreground">{t("reasonLabel")} :</span>{" "}
                        {t(REASON_KEYS[detail.item.exitReason])}
                      </p>
                    )}
                    {detail.item.exitPvNumber && (
                      <p>
                        <span className="text-muted-foreground">{t("thPv")} :</span>{" "}
                        {detail.item.exitPvNumber}
                        {detail.item.exitReceiptNumber
                          ? ` · ${t("thReceipt")} : ${detail.item.exitReceiptNumber}`
                          : ""}
                      </p>
                    )}
                  </div>
                </div>
                <div className="rounded-xl border border-border/70 bg-card p-3 shadow-card">
                  <p className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    <QrCode className="size-3" /> {t("qrCodeLabel")}
                  </p>
                  <p className="mt-1 break-all font-mono text-[10px] text-muted-foreground">
                    {detail.item.reference}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t("qrScanHint")}
                  </p>
                </div>
              </div>

              {detail.item.notes && (
                <div className="rounded-xl border border-border/70 bg-muted/50 p-3 text-sm text-muted-foreground">
                  {detail.item.notes}
                </div>
              )}

              {/* Photos du bien (max 4) — ajout possible après l'entrée */}
              <div className="rounded-xl border border-border/70 bg-card p-3 shadow-card">
                <p className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                  <ImageIcon className="size-3" /> {t("photosLabel")}
                </p>
                <div className="mt-2">
                  <ItemPhotoPicker
                    key={photoRefresh}
                    itemId={detail.item._id}
                    onChanged={() => setPhotoRefresh((n) => n + 1)}
                  />
                </div>
              </div>

              <Separator />

              {/* Movements */}
              <div>
                <p className="text-sm font-semibold">{t("history")}</p>
                <div className="mt-3 space-y-3">
                  {detail.movements.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      {t("noMovements")}
                    </p>
                  ) : (
                    (detail.movements as MovementDoc[]).map((m) => (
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
                            {m.type === "entree" ? t("entree") : t("sortie")}
                            {m.type === "sortie" && m.exitReason
                              ? ` — ${t(REASON_KEYS[m.exitReason])}`
                              : ""}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatDateTime(m.at)}
                            {m.pvNumber ? ` · ${t("pvShort")} ${m.pvNumber}` : ""}
                            {m.receiptNumber
                              ? ` · ${t("receiptShort")} ${m.receiptNumber}`
                              : ""}
                            {m.note ? ` · ${m.note}` : ""}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Actions QR (écran uniquement) */}
              <div className="no-print flex items-center gap-2">
                <QrDownloadButton reference={detail.item.reference} />
              </div>
            </div>

            {/* Actions */}
            <div className="sticky bottom-0 border-t border-border/60 bg-background/95 px-6 py-4 backdrop-blur-md">
              {/* Modification de toutes les informations : ADMIN uniquement */}
              {isAdmin && (
                <Button
                  className="w-full gap-2"
                  variant="outline"
                  onClick={() => setDialog({ kind: "editItem", item: detail.item })}
                >
                  <Pencil className="size-4" />
                  {t("editItem")}
                </Button>
              )}
              {detail.item.status === "en_stock" ? (
                <Button
                  className="w-full gap-2"
                  variant="destructive"
                  onClick={() => setDialog({ kind: "exit", item: detail.item })}
                >
                  <LogOut className="size-4" />
                  {t("confirmExit")}
                </Button>
              ) : detail.item.status === "sorti" ? (
                <>
                  <Button
                    className="w-full gap-2"
                    onClick={() =>
                      setDialog({ kind: "reenter", item: detail.item })
                    }
                  >
                    <LogIn className="size-4" />
                    {t("reenterBtn")}
                  </Button>
                  {/* Annulation de sortie : ADMIN uniquement — masquée pour les agents */}
                  {isAdmin && (
                    <Button
                      className="mt-2 w-full gap-2"
                      variant="ghost"
                      onClick={async () => {
                        if (!window.confirm(t("cancelExitConfirm"))) return;
                        try {
                          await cancelExit({ itemId: detail.item._id });
                          toast.success(t("cancelExitDone"));
                        } catch (err) {
                          toast.error(
                            err instanceof Error ? err.message : t("deleteFailed"),
                          );
                        }
                      }}
                    >
                      <Undo2 className="size-4" />
                      {t("cancelExit")}
                    </Button>
                  )}
                </>
              ) : null}
              {/* Suppression : ADMIN uniquement — masquée pour les agents */}
              {isAdmin && (
                <Button
                  className="mt-2 w-full gap-2"
                  variant="ghost"
                  onClick={async () => {
                    if (!window.confirm(t("deleteConfirm"))) return;
                    try {
                      await deleteItem({ itemId: detail.item._id });
                      toast.success(t("deleted"));
                      setSelectedId(null);
                    } catch (err) {
                      toast.error(
                        err instanceof Error ? err.message : t("deleteFailed"),
                      );
                    }
                  }}
                >
                  <Trash2 className="size-4" />
                  {t("deleteItem")}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Entry dialog — scrollable et ajusté à l'écran sur mobile */}
      {dialog.kind === "entry" && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-3 backdrop-blur-[2px] sm:p-4"
          onClick={() => setDialog({ kind: "none" })}
        >
          <Card
            className="my-auto max-h-[92dvh] w-full max-w-xl overflow-y-auto shadow-card-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <LogIn className="size-5 text-primary" />
                {t("entryTitle")}
              </CardTitle>
              <CardDescription>{t("entryDesc")}</CardDescription>
            </CardHeader>
            {/* Préremplissage IA : photo → reconnaissance + ajout galerie →
                valeurs par défaut. La photo (capture ou import) rejoint la
                galerie ci-dessous : supprimable avant l'enregistrement. */}
            <div className="px-6 pb-1">
              <EntryAiFill
                onFields={applyAiFields}
                photosCount={entryPhotos.length}
                onPhoto={({ file, url }) =>
                  setEntryPhotos((prev) =>
                    prev.length >= 4
                      ? prev
                      : [
                          ...prev,
                          {
                            id: `ai-${Date.now()}-${prev.length}`,
                            url,
                            file,
                          },
                        ],
                  )
                }
              />
            </div>
            <form onSubmit={handleEntry} ref={entryFormRef}>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="entryDate">{t("entryDateLabel")} *</Label>
                  <Input
                    id="entryDate"
                    name="entryDate"
                    type="date"
                    required
                    defaultValue={todayIso()}
                    max={todayIso()}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="label">{t("fLabel")} *</Label>
                  <Input
                    id="label"
                    name="label"
                    required
                    placeholder={t("fLabelPh")}
                  />
                </div>
                <div className="space-y-2">
                  <Label>{t("fCategory")} *</Label>
                  <Select
                    value={entrySelects.category}
                    onValueChange={(v) =>
                      setEntrySelects((prev) => ({
                        ...prev,
                        category: v as ItemDoc["category"],
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(CATEGORY_KEYS) as ItemDoc["category"][]).map((c) => (
                        <SelectItem key={c} value={c}>
                          {t(CATEGORY_KEYS[c])}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="plateNumber">{t("fPlate")}</Label>
                  <Input id="plateNumber" name="plateNumber" placeholder={t("fPlatePh")} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ownerName">{t("fOwner")} *</Label>
                  <Input id="ownerName" name="ownerName" required placeholder={t("fOwnerPh")} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ownerPhone">{t("fPhone")}</Label>
                  <Input id="ownerPhone" name="ownerPhone" placeholder={t("fPhonePh")} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="seizingAuthority">{t("fSeizingAuthority")}</Label>
                  <Input
                    id="seizingAuthority"
                    name="seizingAuthority"
                    placeholder={t("fSeizingAuthorityPh")}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="seizurePvNumber">{t("fSeizurePv")}</Label>
                  <Input
                    id="seizurePvNumber"
                    name="seizurePvNumber"
                    placeholder={t("fSeizurePvPh")}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="brand">{t("fBrand")}</Label>
                  <Input id="brand" name="brand" placeholder={t("fBrandPh")} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="model">{t("fModel")}</Label>
                  <Input id="model" name="model" placeholder={t("fModelPh")} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="color">{t("fColor")}</Label>
                  <Input id="color" name="color" placeholder={t("fColorPh")} />
                </div>
                <div className="space-y-2">
                  <Label>{t("fLocation")}</Label>
                  <Select
                    value={entrySelects.locationId}
                    onValueChange={(v) =>
                      setEntrySelects((prev) => ({ ...prev, locationId: v }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("choose")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t("fLocationNone")}</SelectItem>
                      {locations.map((l) => (
                        <SelectItem key={l._id} value={l._id}>
                          {l.code} — {l.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="notes">{t("fNotes")}</Label>
                  <Textarea
                    id="notes"
                    name="notes"
                    rows={2}
                    placeholder={t("fNotesPh")}
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label>{t("photosLabel")}</Label>
                  <ItemPhotoPicker
                    localPhotos={entryPhotos}
                    onLocalAdd={(p) => setEntryPhotos((prev) => [...prev, p])}
                    onLocalRemove={(id) =>
                      setEntryPhotos((prev) => prev.filter((p) => p.id !== id))
                    }
                  />
                </div>
              </CardContent>
              <div className="flex justify-end gap-2 px-6 pb-6">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialog({ kind: "none" })}
                >
                  {t("cancel")}
                </Button>
                <Button type="submit">{t("saveEntry")}</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Exit dialog — date + n° PV + n° reçu obligatoires */}
      {dialog.kind === "exit" && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-3 backdrop-blur-[2px] sm:p-4"
          onClick={() => setDialog({ kind: "none" })}
        >
          <Card
            className="my-auto max-h-[92dvh] w-full max-w-md overflow-y-auto shadow-card-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <LogOut className="size-5 text-destructive" />
                {t("exitTitle")}
              </CardTitle>
              <CardDescription>
                {dialog.item.label} · {dialog.item.reference}
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleExit}>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>{t("exitReason")} *</Label>
                  <Select name="reason" defaultValue="restitution">
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(REASON_KEYS) as Array<NonNullable<ItemDoc["exitReason"]>>).map(
                        (r) => (
                          <SelectItem key={r} value={r}>
                            {t(REASON_KEYS[r])}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="exitDate">{t("exitDate")} *</Label>
                  <Input
                    id="exitDate"
                    name="exitDate"
                    type="date"
                    required
                    defaultValue={todayIso()}
                    max={todayIso()}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="pvNumber">{t("pvNumber")} *</Label>
                    <Input
                      id="pvNumber"
                      name="pvNumber"
                      required
                      placeholder={t("pvPh")}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="receiptNumber">{t("receiptNumber")} *</Label>
                    <Input
                      id="receiptNumber"
                      name="receiptNumber"
                      required
                      placeholder={t("receiptPh")}
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("requiredHint")}
                </p>
                <div className="space-y-2">
                  <Label htmlFor="exit-note">{t("exitNote")}</Label>
                  <Textarea
                    id="exit-note"
                    name="note"
                    rows={2}
                    placeholder={t("exitNotePh")}
                  />
                </div>
              </CardContent>
              <div className="flex justify-end gap-2 px-6 pb-6">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialog({ kind: "none" })}
                >
                  {t("cancel")}
                </Button>
                <Button type="submit" variant="destructive">
                  {t("confirmExit")}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Re-enter dialog */}
      {dialog.kind === "reenter" && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-3 backdrop-blur-[2px] sm:p-4"
          onClick={() => setDialog({ kind: "none" })}
        >
          <Card
            className="my-auto max-h-[92dvh] w-full max-w-md overflow-y-auto shadow-card-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <LogIn className="size-5 text-primary" />
                {t("reenterTitle")}
              </CardTitle>
              <CardDescription>
                {dialog.item.label} · {dialog.item.reference}
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleReenter}>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="reentryDate">{t("entryDateLabel")} *</Label>
                  <Input
                    id="reentryDate"
                    name="entryDate"
                    type="date"
                    required
                    defaultValue={todayIso()}
                    max={todayIso()}
                  />
                </div>
                <div className="space-y-2">
                  <Label>{t("newLocation")}</Label>
                  <Select name="locationId" defaultValue="none">
                    <SelectTrigger>
                      <SelectValue placeholder={t("choose")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t("fLocationNone")}</SelectItem>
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
                  {t("cancel")}
                </Button>
                <Button type="submit">{t("confirmReenter")}</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Edit dates dialog — ADMIN uniquement */}
      {dialog.kind === "editDates" && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-3 backdrop-blur-[2px] sm:p-4"
          onClick={() => setDialog({ kind: "none" })}
        >
          <Card
            className="my-auto max-h-[92dvh] w-full max-w-md overflow-y-auto shadow-card-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <CalendarCog className="size-5 text-primary" />
                {t("editDatesTitle")}
              </CardTitle>
              <CardDescription>
                {dialog.item.label} · {dialog.item.reference}
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleUpdateDates}>
              <CardContent className="grid gap-4">
                <div className="space-y-2">
                  <Label htmlFor="edit-enteredAt">{t("entryDateLabel")} *</Label>
                  <Input
                    id="edit-enteredAt"
                    name="enteredAt"
                    type="date"
                    required
                    max={todayIso()}
                    defaultValue={isoFromTs(dialog.item.enteredAt)}
                  />
                </div>
                {dialog.item.exitedAt !== undefined && (
                  <div className="space-y-2">
                    <Label htmlFor="edit-exitedAt">{t("exitDateLabel")}</Label>
                    <Input
                      id="edit-exitedAt"
                      name="exitedAt"
                      type="date"
                      max={todayIso()}
                      min={isoFromTs(dialog.item.enteredAt)}
                      defaultValue={isoFromTs(dialog.item.exitedAt)}
                    />
                  </div>
                )}
                <p className="text-xs text-muted-foreground">{t("editDatesHint")}</p>
              </CardContent>
              <div className="flex justify-end gap-2 px-6 pb-6">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialog({ kind: "none" })}
                >
                  {t("cancel")}
                </Button>
                <Button type="submit">{t("save")}</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Edit item dialog — ADMIN uniquement : toutes les informations */}
      {dialog.kind === "editItem" && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-3 backdrop-blur-[2px] sm:p-4"
          onClick={() => setDialog({ kind: "none" })}
        >
          <Card
            className="my-auto max-h-[92dvh] w-full max-w-xl overflow-y-auto shadow-card-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Pencil className="size-5 text-primary" />
                {t("editItemTitle")}
              </CardTitle>
              <CardDescription>
                {dialog.item.reference} — {t("editItemDesc")}
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleEditItem}>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="edit-label">{t("fLabel")} *</Label>
                  <Input
                    id="edit-label"
                    name="label"
                    required
                    defaultValue={dialog.item.label}
                    placeholder={t("fLabelPh")}
                  />
                </div>
                <div className="space-y-2">
                  <Label>{t("fCategory")} *</Label>
                  <Select name="category" defaultValue={dialog.item.category}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(CATEGORY_KEYS) as ItemDoc["category"][]).map((c) => (
                        <SelectItem key={c} value={c}>
                          {t(CATEGORY_KEYS[c])}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-plateNumber">{t("fPlate")}</Label>
                  <Input
                    id="edit-plateNumber"
                    name="plateNumber"
                    defaultValue={dialog.item.plateNumber ?? ""}
                    placeholder={t("fPlatePh")}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-ownerName">{t("fOwner")} *</Label>
                  <Input
                    id="edit-ownerName"
                    name="ownerName"
                    required
                    defaultValue={dialog.item.ownerName}
                    placeholder={t("fOwnerPh")}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-ownerPhone">{t("fPhone")}</Label>
                  <Input
                    id="edit-ownerPhone"
                    name="ownerPhone"
                    defaultValue={dialog.item.ownerPhone ?? ""}
                    placeholder={t("fPhonePh")}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-seizingAuthority">{t("fSeizingAuthority")}</Label>
                  <Input
                    id="edit-seizingAuthority"
                    name="seizingAuthority"
                    defaultValue={dialog.item.seizingAuthority ?? ""}
                    placeholder={t("fSeizingAuthorityPh")}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-seizurePvNumber">{t("fSeizurePv")}</Label>
                  <Input
                    id="edit-seizurePvNumber"
                    name="seizurePvNumber"
                    defaultValue={dialog.item.seizurePvNumber ?? ""}
                    placeholder={t("fSeizurePvPh")}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-brand">{t("fBrand")}</Label>
                  <Input
                    id="edit-brand"
                    name="brand"
                    defaultValue={dialog.item.brand ?? ""}
                    placeholder={t("fBrandPh")}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-model">{t("fModel")}</Label>
                  <Input
                    id="edit-model"
                    name="model"
                    defaultValue={dialog.item.model ?? ""}
                    placeholder={t("fModelPh")}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-color">{t("fColor")}</Label>
                  <Input
                    id="edit-color"
                    name="color"
                    defaultValue={dialog.item.color ?? ""}
                    placeholder={t("fColorPh")}
                  />
                </div>
                <div className="space-y-2">
                  <Label>{t("fLocation")}</Label>
                  <Select
                    name="locationId"
                    defaultValue={dialog.item.locationId ?? "none"}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("choose")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t("fLocationNone")}</SelectItem>
                      {locations.map((l) => (
                        <SelectItem key={l._id} value={l._id}>
                          {l.code} — {l.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="edit-notes">{t("fNotes")}</Label>
                  <Textarea
                    id="edit-notes"
                    name="notes"
                    rows={2}
                    defaultValue={dialog.item.notes ?? ""}
                    placeholder={t("fNotesPh")}
                  />
                </div>
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  {t("editItemHint")}
                </p>
              </CardContent>
              <div className="flex justify-end gap-2 px-6 pb-6">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialog({ kind: "none" })}
                >
                  {t("cancel")}
                </Button>
                <Button type="submit">{t("save")}</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
