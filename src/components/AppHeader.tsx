import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/i18n/I18nContext";
import { usePermissions } from "@/hooks/use-permissions";
import {
  Gavel,
  LogOut,
  Menu,
  PackageOpen,
  PieChart,
  ScrollText,
  Search,
  Users,
  Warehouse,
} from "lucide-react";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

/** En-tête partagé des écrans authentifiés du registre. */
export function AppHeader() {
  const { user, signOut } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const isAdmin = user?.role === "admin";
  const { can } = usePermissions();
  const [menuOpen, setMenuOpen] = useState(false);

  const navItems: Array<{
    path: string;
    label: string;
    icon: typeof Search;
    visible: boolean;
  }> = [
    { path: "/dashboard", label: t("searchTitle"), icon: Search, visible: can.canSearch },
    { path: "/reports", label: t("navReports"), icon: PieChart, visible: can.canReports },
    { path: "/auction", label: t("navAuction"), icon: Gavel, visible: can.canAuction },
    { path: "/inventory", label: t("navInventory"), icon: PackageOpen, visible: can.canInventory },
    { path: "/audit", label: t("navAudit"), icon: ScrollText, visible: isAdmin },
    { path: "/users", label: t("navUsers"), icon: Users, visible: isAdmin },
  ];

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  const go = (path: string) => {
    setMenuOpen(false);
    navigate(path);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-1.5">
          {/* Menu mobile : toutes les fonctionnalités accessibles au rôle */}
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0 lg:hidden"
                aria-label={t("menu")}
              >
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-72 flex-col gap-0 p-0">
              <SheetHeader className="border-b border-border/60 p-4 text-start">
                <SheetTitle className="flex items-center gap-2 text-sm">
                  <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <Warehouse className="size-4" />
                  </div>
                  {t("appName")}
                </SheetTitle>
                <SheetDescription className="text-xs">
                  {user?.name ?? t("admin")}
                </SheetDescription>
              </SheetHeader>
              <nav className="flex-1 overflow-y-auto p-2">
                {navItems
                  .filter((n) => n.visible)
                  .map((n) => (
                    <Button
                      key={n.path}
                      variant={location.pathname === n.path ? "secondary" : "ghost"}
                      className="w-full justify-start gap-2.5"
                      onClick={() => go(n.path)}
                    >
                      <n.icon className="size-4" />
                      {n.label}
                    </Button>
                  ))}
              </nav>
              <div className="border-t border-border/60 p-3">
                <Button
                  variant="outline"
                  className="w-full gap-2"
                  onClick={() => void handleSignOut()}
                >
                  <LogOut className="size-4" />
                  {t("logout")}
                </Button>
              </div>
            </SheetContent>
          </Sheet>
          <button
            type="button"
            onClick={() => navigate("/dashboard")}
            className="flex min-w-0 items-center gap-2.5"
          >
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-card">
              <Warehouse className="size-5" />
            </div>
            <div className="hidden min-w-0 text-start leading-tight sm:block">
              <p className="truncate text-sm font-semibold tracking-tight">{t("appName")}</p>
              <p className="truncate text-xs text-muted-foreground">{t("tagline")}</p>
            </div>
          </button>
        </div>
        <nav className="hidden items-center gap-1 text-sm lg:flex">
          {navItems
            .filter((n) => n.visible && n.path !== "/audit" && n.path !== "/users")
            .map((n) => (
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
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <LanguageSwitcher />
          <div className="hidden text-end sm:block">
            <p className="text-sm font-medium leading-tight">
              {user?.name ?? t("admin")}
            </p>
            <p className="text-xs leading-tight text-muted-foreground">
              {user?.email ?? (user?.username ? `@${user.username}` : null) ?? t("tagline")}
            </p>
          </div>
          <Badge
            variant={isAdmin ? "default" : "secondary"}
            className="hidden rounded-full md:inline-flex"
          >
            {isAdmin ? t("roleAdmin") : t("roleAgent")}
          </Badge>
          <Button variant="outline" size="sm" className="hidden sm:inline-flex" onClick={handleSignOut}>
            {t("logout")}
          </Button>
        </div>
      </div>
    </header>
  );
}
