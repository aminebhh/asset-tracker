import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/i18n/I18nContext";
import { Warehouse } from "lucide-react";
import { useLocation, useNavigate } from "react-router";

/** En-tête partagé des écrans authentifiés du registre. */
export function AppHeader() {
  const { user, signOut } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-6">
        <button
          type="button"
          onClick={() => navigate("/dashboard")}
          className="flex items-center gap-2.5"
        >
          <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-card">
            <Warehouse className="size-5" />
          </div>
          <div className="text-start leading-tight">
            <p className="text-sm font-semibold tracking-tight">
              {t("appName")}
            </p>
            <p className="text-xs text-muted-foreground">{t("tagline")}</p>
          </div>
        </button>
        <nav className="hidden items-center gap-1 text-sm md:flex">
          <Button
            variant={location.pathname === "/dashboard" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => navigate("/dashboard")}
          >
            {t("searchTitle")}
          </Button>
          <Button
            variant={location.pathname === "/reports" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => navigate("/reports")}
          >
            {t("navReports")}
          </Button>
        </nav>
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <div className="hidden text-end sm:block">
            <p className="text-sm font-medium leading-tight">
              {user?.name ?? t("admin")}
            </p>
            <p className="text-xs leading-tight text-muted-foreground">
              {user?.email ?? "Session locale"}
            </p>
          </div>
          <Badge
            variant="secondary"
            className="hidden rounded-full md:inline-flex"
          >
            {t("admin")}
          </Badge>
          <Button variant="outline" size="sm" onClick={handleSignOut}>
            {t("logout")}
          </Button>
        </div>
      </div>
    </header>
  );
}
