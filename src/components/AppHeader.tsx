import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { Warehouse } from "lucide-react";
import { useNavigate } from "react-router";

/** En-tête partagé des écrans authentifiés du registre. */
export function AppHeader() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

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
          <div className="text-left leading-tight">
            <p className="text-sm font-semibold tracking-tight">Parc Municipal</p>
            <p className="text-xs text-muted-foreground">Registre des biens saisis</p>
          </div>
        </button>
        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="text-sm font-medium leading-tight">
              {user?.name ?? "Administrateur"}
            </p>
            <p className="text-xs text-muted-foreground leading-tight">
              {user?.email ?? "Session locale"}
            </p>
          </div>
          <Badge variant="secondary" className="hidden rounded-full md:inline-flex">
            Admin
          </Badge>
          <Button variant="outline" size="sm" onClick={handleSignOut}>
            Déconnexion
          </Button>
        </div>
      </div>
    </header>
  );
}
