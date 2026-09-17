import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/use-auth";
import {
  ArrowRight,
  Box,
  Car,
  ClipboardList,
  Layers,
  LogIn,
  MapPin,
  PackageSearch,
  ScanSearch,
  ShieldCheck,
  Warehouse,
} from "lucide-react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router";

const fadeUp = {
  initial: { opacity: 0, y: 16 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.5, ease: "easeOut" as const },
};

const features = [
  {
    icon: LogIn,
    title: "Entrées",
    text: "Enregistrez chaque bien saisi dès son arrivée au parc : référence, propriétaire, catégorie, état.",
  },
  {
    icon: ClipboardList,
    title: "Sorties",
    text: "Restitution, enlèvement ou transfert — chaque sortie est tracée avec motif, date et responsable.",
  },
  {
    icon: MapPin,
    title: "Emplacements",
    text: "Zones, travées et casiers : sachez toujours où se trouve physiquement un bien stocké.",
  },
  {
    icon: Car,
    title: "Automobiles",
    text: "Véhicules, motos et remorques avec plaque d'immatriculation, marque, modèle et couleur.",
  },
];

export default function Landing() {
  const { isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();

  const ctaHref = isAuthenticated ? "/dashboard" : "/auth";

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
      className="min-h-screen bg-background"
    >
      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-card">
              <Warehouse className="size-5" />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-semibold tracking-tight">
                Parc Municipal
              </p>
              <p className="text-xs text-muted-foreground">
                Gestion des biens saisis
              </p>
            </div>
          </div>
          <nav className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
            <a href="#fonctions" className="transition-colors hover:text-foreground">
              Fonctionnalités
            </a>
            <a href="#flux" className="transition-colors hover:text-foreground">
              Fonctionnement
            </a>
            <a href="#securite" className="transition-colors hover:text-foreground">
              Traçabilité
            </a>
          </nav>
          <div className="flex items-center gap-2">
            {!isLoading && isAuthenticated && (
              <Button variant="ghost" size="sm" onClick={() => navigate("/dashboard")}>
                Mon espace
              </Button>
            )}
            <Button size="sm" onClick={() => navigate(ctaHref)}>
              Ouvrir l'application
              <ArrowRight className="ml-1 size-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[480px] bg-[radial-gradient(60%_60%_at_50%_0%,oklch(0.45_0.199_264.05/0.10),transparent_70%)]"
        />
        <div className="mx-auto w-full max-w-6xl px-6 pb-20 pt-20 text-center md:pt-28">
          <Badge
            variant="secondary"
            className="mb-6 gap-1.5 rounded-full border border-border/70 px-3 py-1 text-xs font-medium"
          >
            <ShieldCheck className="size-3.5 text-primary" />
            Registre officiel du parc municipal
          </Badge>
          <h1 className="mx-auto max-w-3xl text-balance text-4xl font-semibold tracking-tight text-foreground md:text-6xl md:leading-[1.08]">
            Chaque bien saisi, suivi de l'entrée à la sortie
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground md:text-lg">
            Le registre numérique du parc municipal : enregistrez les entrées,
            tracez les sorties, localisez les véhicules et objets saisis — et
            retrouvez n'importe quel bien en quelques secondes.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button size="lg" className="h-11 px-6 text-sm shadow-card-lg" onClick={() => navigate(ctaHref)}>
              Accéder au registre
              <ArrowRight className="ml-2 size-4" />
            </Button>
            <Button size="lg" variant="outline" className="h-11 px-6 text-sm" onClick={() => navigate(ctaHref)}>
              <PackageSearch className="mr-2 size-4" />
              Rechercher un bien
            </Button>
          </div>

          {/* Product mock — search-first */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15, duration: 0.6, ease: "easeOut" }}
            className="mx-auto mt-14 max-w-4xl rounded-2xl border border-border/70 bg-card shadow-card-lg"
          >
            <div className="flex items-center gap-2 border-b border-border/60 px-5 py-3.5">
              <div className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <ScanSearch className="size-4" />
              </div>
              <p className="text-sm font-medium">Rechercher un bien</p>
              <Badge variant="outline" className="ml-auto text-[11px] font-normal text-muted-foreground">
                Écran principal
              </Badge>
            </div>
            <div className="px-5 py-5">
              <div className="flex items-center gap-2 rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-muted-foreground shadow-sm">
                <ScanSearch className="size-4" />
                BS-2026-0007 · AB-123-CD · Renault Clio · Diallo Mamadou…
              </div>
              <div className="mt-4 grid gap-3 text-left sm:grid-cols-3">
                {[
                  { ref: "BS-2026-0007", name: "Renault Clio — AB-123-CD", status: "En stock", tone: "primary" as const, loc: "Zone A · Travée 3" },
                  { ref: "BS-2026-0012", name: "Tondeuse Stihl", status: "En stock", tone: "primary" as const, loc: "Zone B · Casier 12" },
                  { ref: "BS-2026-0009", name: "Yamaha MT-07", status: "Sorti", tone: "muted" as const, loc: "Restitué le 02/06" },
                ].map((r) => (
                  <div key={r.ref} className="rounded-xl border border-border/70 bg-background/60 p-3.5">
                    <div className="flex items-center justify-between">
                      <p className="font-mono text-xs text-muted-foreground">{r.ref}</p>
                      <Badge variant={r.tone === "primary" ? "default" : "secondary"} className="rounded-full px-2 py-0 text-[10px]">
                        {r.status}
                      </Badge>
                    </div>
                    <p className="mt-2 text-sm font-medium">{r.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{r.loc}</p>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Features */}
      <section id="fonctions" className="border-t border-border/60 bg-card/40 py-20">
        <div className="mx-auto w-full max-w-6xl px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-semibold tracking-tight md:text-4xl">
              Tout le cycle de vie d'un bien saisi
            </h2>
            <p className="mt-3 text-muted-foreground">
              Quatre gestes simples, un registre toujours à jour.
            </p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((f) => (
              <motion.div key={f.title} {...fadeUp}>
                <div className="group h-full rounded-2xl border border-border/70 bg-card p-6 shadow-card transition-shadow hover:shadow-card-lg">
                  <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                    <f.icon className="size-5" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold">{f.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {f.text}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Flow */}
      <section id="flux" className="py-20">
        <div className="mx-auto w-full max-w-6xl px-6">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <motion.div {...fadeUp}>
              <Badge variant="secondary" className="rounded-full px-3 py-1 text-xs font-medium">
                Fonctionnement
              </Badge>
              <h2 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">
                Un flux simple, pensé pour le guichet
              </h2>
              <ol className="mt-8 space-y-6">
                {[
                  {
                    n: "01",
                    t: "Entrée au parc",
                    d: "L'agent crée la fiche : référence automatique (BS-2026-0001), propriétaire, catégorie, emplacement.",
                  },
                  {
                    n: "02",
                    t: "Stockage & suivi",
                    d: "Le bien est localisé en zone / travée / casier. Le statut reste « En stock » tant qu'aucune sortie n'est validée.",
                  },
                  {
                    n: "03",
                    t: "Sortie tracée",
                    d: "Restitution contre décharge, enlèvement par la fourrière ou transfert : motif, date et responsable enregistrés.",
                  },
                ].map((s) => (
                  <li key={s.n} className="flex gap-4">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-sm font-semibold text-secondary-foreground">
                      {s.n}
                    </span>
                    <div>
                      <p className="font-semibold">{s.t}</p>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{s.d}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </motion.div>
            <motion.div {...fadeUp} className="relative">
              <div className="rounded-2xl border border-border/70 bg-card p-6 shadow-card-lg">
                <div className="flex items-center gap-3 border-b border-border/60 pb-4">
                  <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Car className="size-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">Renault Clio · AB-123-CD</p>
                    <p className="text-xs text-muted-foreground">BS-2026-0007</p>
                  </div>
                  <Badge className="ml-auto rounded-full">En stock</Badge>
                </div>
                <div className="mt-4 space-y-3">
                  {[
                    { t: "Entrée", d: "12 mai 2026 — Zone A · Travée 3", tone: "primary" as const },
                    { t: "Contrôle", d: "14 mai 2026 — État correct, pneu AV usé", tone: "muted" as const },
                    { t: "Sortie", d: "—", tone: "muted" as const },
                  ].map((m) => (
                    <div key={m.t} className="flex items-start gap-3">
                      <span
                        className={
                          m.tone === "primary"
                            ? "mt-1 size-2 rounded-full bg-primary"
                            : "mt-1 size-2 rounded-full bg-border"
                        }
                      />
                      <div>
                        <p className="text-sm font-medium">{m.t}</p>
                        <p className="text-xs text-muted-foreground">{m.d}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="absolute -bottom-5 -left-5 hidden rounded-2xl border border-border/70 bg-card px-4 py-3 shadow-card sm:block">
                <p className="text-xs text-muted-foreground">Durée de stockage</p>
                <p className="text-sm font-semibold">24 jours — Zone A</p>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Trust */}
      <section id="securite" className="border-t border-border/60 bg-card/40 py-20">
        <div className="mx-auto w-full max-w-6xl px-6">
          <div className="grid gap-6 md:grid-cols-3">
            {[
              {
                icon: Box,
                t: "Historique complet",
                d: "Chaque mouvement d'entrée et de sortie est horodaté et conservé dans le registre.",
              },
              {
                icon: Layers,
                t: "Référence unique",
                d: "Une référence par bien, attribuée automatiquement, pour une traçabilité sans ambiguïté.",
              },
              {
                icon: ShieldCheck,
                t: "Accès administrateur",
                d: "Le registre est réservé aux agents autorisés de la régie municipale.",
              },
            ].map((c) => (
              <motion.div key={c.t} {...fadeUp}>
                <div className="flex h-full flex-col rounded-2xl border border-border/70 bg-card p-6 shadow-card">
                  <c.icon className="size-5 text-primary" />
                  <h3 className="mt-3 font-semibold">{c.t}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{c.d}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20">
        <div className="mx-auto w-full max-w-6xl px-6">
          <div className="relative overflow-hidden rounded-3xl border border-border/70 bg-primary px-8 py-14 text-center text-primary-foreground shadow-card-lg">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(50%_80%_at_50%_0%,oklch(1_0_0/0.14),transparent_70%)]"
            />
            <h2 className="relative text-3xl font-semibold tracking-tight md:text-4xl">
              Prêt à ouvrir le registre ?
            </h2>
            <p className="relative mx-auto mt-3 max-w-xl text-sm text-primary-foreground/80 md:text-base">
              Connectez-vous avec votre compte agent pour consulter et mettre à
              jour les biens du parc.
            </p>
            <Button
              size="lg"
              variant="secondary"
              className="relative mt-8 h-11 px-6 text-sm"
              onClick={() => navigate(ctaHref)}
            >
              Ouvrir l'application
              <ArrowRight className="ml-2 size-4" />
            </Button>
          </div>
        </div>
      </section>

      <footer className="border-t border-border/60 py-8">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 text-xs text-muted-foreground">
          <p>Parc Municipal — Registre des biens saisis</p>
          <p>Version 1 · Entrées / Sorties</p>
        </div>
      </footer>
    </motion.div>
  );
}
