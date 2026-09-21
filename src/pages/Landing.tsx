import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/i18n/I18nContext";
import type { TranslationKey } from "@/i18n/translations";
import {
  ArrowLeft,
  ArrowRight,
  Box,
  Car,
  ClipboardList,
  FileSpreadsheet,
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

export default function Landing() {
  const { t, dir } = useI18n();
  const { isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();

  const ctaHref = isAuthenticated ? "/dashboard" : "/auth";
  const Arrow = dir === "rtl" ? ArrowLeft : ArrowRight;

  const features: Array<{
    icon: typeof LogIn;
    title: TranslationKey;
    text: TranslationKey;
  }> = [
    { icon: LogIn, title: "featEntryTitle", text: "featEntryText" },
    { icon: ClipboardList, title: "featExitTitle", text: "featExitText" },
    { icon: MapPin, title: "featLocationTitle", text: "featLocationText" },
    {
      icon: FileSpreadsheet,
      title: "featInventoryTitle",
      text: "featInventoryText",
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
      className="min-h-screen bg-background"
      dir={dir}
    >
      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-card">
              <Warehouse className="size-5" />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-semibold tracking-tight">{t("appName")}</p>
              <p className="text-xs text-muted-foreground">{t("tagline")}</p>
            </div>
          </div>
          <nav className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
            <a href="#fonctions" className="transition-colors hover:text-foreground">
              {t("navFeatures")}
            </a>
            <a href="#flux" className="transition-colors hover:text-foreground">
              {t("navFlow")}
            </a>
            <a href="#securite" className="transition-colors hover:text-foreground">
              {t("navTrust")}
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            {!isLoading && isAuthenticated && (
              <Button variant="ghost" size="sm" onClick={() => navigate("/dashboard")}>
                {t("mySpace")}
              </Button>
            )}
            <Button size="sm" onClick={() => navigate(ctaHref)}>
              {t("ctaOpen")}
              <Arrow className="ms-1 size-4" />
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
            {t("heroBadge")}
          </Badge>
          <h1 className="mx-auto max-w-3xl text-balance text-4xl font-semibold tracking-tight text-foreground md:text-6xl md:leading-[1.08]">
            {t("heroTitle")}
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground md:text-lg">
            {t("heroSub")}
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              size="lg"
              className="h-11 px-6 text-sm shadow-card-lg"
              onClick={() => navigate(ctaHref)}
            >
              {t("ctaRegister")}
              <Arrow className="ms-2 size-4" />
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-11 px-6 text-sm"
              onClick={() => navigate(ctaHref)}
            >
              <PackageSearch className="me-2 size-4" />
              {t("ctaSearch")}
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
              <p className="text-sm font-medium">{t("searchTitle")}</p>
              <Badge
                variant="outline"
                className="ms-auto text-[11px] font-normal text-muted-foreground"
              >
                {t("mainScreen")}
              </Badge>
            </div>
            <div className="px-5 py-5">
              <div className="flex items-center gap-2 rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-muted-foreground shadow-sm">
                <ScanSearch className="size-4" />
                BS-2026-0007 · 105 TU 2015 · Toyota Corolla · Hammami Nabil…
              </div>
              <div className="mt-4 grid gap-3 text-start sm:grid-cols-3">
                {[
                  {
                    ref: "BS-2026-0007",
                    name: "Toyota Corolla — 105 TU 2015",
                    status: t("inStock"),
                    tone: "primary" as const,
                    loc: "Zone A · Travée 3",
                  },
                  {
                    ref: "BS-2026-0012",
                    name: "Tondeuse Stihl",
                    status: t("inStock"),
                    tone: "primary" as const,
                    loc: "Zone B · Casier 12",
                  },
                  {
                    ref: "BS-2026-0009",
                    name: "Yamaha MT-07",
                    status: t("out"),
                    tone: "muted" as const,
                    loc: "Restitué le 02/06",
                  },
                ].map((r) => (
                  <div
                    key={r.ref}
                    className="rounded-xl border border-border/70 bg-background/60 p-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-mono text-xs text-muted-foreground">{r.ref}</p>
                      <Badge
                        variant={r.tone === "primary" ? "default" : "secondary"}
                        className="rounded-full px-2 py-0 text-[10px]"
                      >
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
              {t("featuresTitle")}
            </h2>
            <p className="mt-3 text-muted-foreground">{t("featuresSub")}</p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((f) => (
              <motion.div key={f.title} {...fadeUp}>
                <div className="group h-full rounded-2xl border border-border/70 bg-card p-6 shadow-card transition-shadow hover:shadow-card-lg">
                  <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                    <f.icon className="size-5" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold">{t(f.title)}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {t(f.text)}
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
              <Badge
                variant="secondary"
                className="rounded-full px-3 py-1 text-xs font-medium"
              >
                {t("navFlow")}
              </Badge>
              <h2 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">
                {t("flowTitle")}
              </h2>
              <ol className="mt-8 space-y-6">
                {[
                  { n: "01", t: "flow1Title" as TranslationKey, d: "flow1Text" as TranslationKey },
                  { n: "02", t: "flow2Title" as TranslationKey, d: "flow2Text" as TranslationKey },
                  { n: "03", t: "flow3Title" as TranslationKey, d: "flow3Text" as TranslationKey },
                ].map((s) => (
                  <li key={s.n} className="flex gap-4">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-sm font-semibold text-secondary-foreground">
                      {s.n}
                    </span>
                    <div>
                      <p className="font-semibold">{t(s.t)}</p>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                        {t(s.d)}
                      </p>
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
                    <p className="text-sm font-semibold">Toyota Corolla · 105 TU 2015</p>
                    <p className="text-xs text-muted-foreground">BS-2026-0007</p>
                  </div>
                  <Badge className="ms-auto rounded-full">{t("inStock")}</Badge>
                </div>
                <div className="mt-4 space-y-3">
                  {[
                    {
                      t: t("entree"),
                      d: "12/05/2026 — Zone A · Travée 3",
                      primary: true,
                      icon: false,
                    },
                    {
                      t: t("sortie"),
                      d: `${t("thPv")} PV-2026-0089 · ${t("thReceipt")} REC-2026-0154`,
                      primary: false,
                      icon: false,
                    },
                    {
                      t: t("reportsTitle"),
                      d: `${t("exportXls")} · ${t("print")}`,
                      primary: false,
                      icon: true,
                    },
                  ].map((m, idx) => (
                    <div key={idx} className="flex items-start gap-3">
                      {m.icon ? (
                        <FileSpreadsheet className="mt-1 size-4 text-primary" />
                      ) : (
                        <span
                          className={
                            m.primary
                              ? "mt-1 size-2 rounded-full bg-primary"
                              : "mt-1 size-2 rounded-full bg-border"
                          }
                        />
                      )}
                      <div>
                        <p className="text-sm font-medium">{m.t}</p>
                        <p className="text-xs text-muted-foreground">{m.d}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="absolute -bottom-5 start-[-20px] hidden rounded-2xl border border-border/70 bg-card px-4 py-3 shadow-card sm:block">
                <p className="text-xs text-muted-foreground">{t("storageDuration")}</p>
                <p className="text-sm font-semibold">{t("storageDurationValue")}</p>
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
              { icon: Box, t: "trustHistoryTitle" as TranslationKey, d: "trustHistoryText" as TranslationKey },
              { icon: Layers, t: "trustRefTitle" as TranslationKey, d: "trustRefText" as TranslationKey },
              { icon: ShieldCheck, t: "trustAccessTitle" as TranslationKey, d: "trustAccessText" as TranslationKey },
            ].map((c) => (
              <motion.div key={c.t} {...fadeUp}>
                <div className="flex h-full flex-col rounded-2xl border border-border/70 bg-card p-6 shadow-card">
                  <c.icon className="size-5 text-primary" />
                  <h3 className="mt-3 font-semibold">{t(c.t)}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {t(c.d)}
                  </p>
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
              {t("ctaTitle")}
            </h2>
            <p className="relative mx-auto mt-3 max-w-xl text-sm text-primary-foreground/80 md:text-base">
              {t("ctaSub")}
            </p>
            <Button
              size="lg"
              variant="secondary"
              className="relative mt-8 h-11 px-6 text-sm"
              onClick={() => navigate(ctaHref)}
            >
              {t("ctaOpen")}
              <Arrow className="ms-2 size-4" />
            </Button>
          </div>
        </div>
      </section>

      <footer className="border-t border-border/60 py-8">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 text-xs text-muted-foreground">
          <p>
            {t("appName")} — {t("tagline")}
          </p>
          <p>{t("footerVersion")}</p>
        </div>
      </footer>
    </motion.div>
  );
}
