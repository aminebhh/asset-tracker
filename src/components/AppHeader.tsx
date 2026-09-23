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
  const isAdmin = user?.role === "admin";

  const navItems: Array<{ path: string; label: string }> = [
    { path: "/dashboard", label: t("searchTitle") },
    { path: "/reports", label: t("navReports") },
    { path: "/auction", label: t("navAuction") },
    { path: "/inventory", label: t("navInventory") },
  ];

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
            <p className="text-sm font-semibold tracking-tight">{t("appName")}</p>
            <p className="text-xs text-muted-foreground">{t("tagline")}</p>
          </div>
        </button>
        <nav className="hidden items-center gap-1 text-sm lg:flex">
          {navItems.map((n) => (
            <Button
              key={n.path}
              variant={location.pathname === n.path ? "secondary" : "ghost"}
              size="sm"
              onClick={() => navigate(n.path)}
            >
              {n.label}
            </Button>
          ))}
          {isAdmin && (
            <>
              <Button
                variant={location.pathname === "/audit" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => navigate("/audit")}
              >
                {t("navAudit")}
              </Button>
              <Button
                variant={location.pathname === "/users" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => navigate("/users")}
              >
                {t("navUsers")}
              </Button>
            </>
          )}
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
            variant={isAdmin ? "default" : "secondary"}
            className="hidden rounded-full md:inline-flex"
          >
            {isAdmin ? t("roleAdmin") : t("roleAgent")}
          </Badge>
          <Button variant="outline" size="sm" onClick={handleSignOut}>
            {t("logout")}
          </Button>
        </div>
      </div>
    </header>
  );
}
