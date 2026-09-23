import { ShieldAlert } from "lucide-react";
import { useLocation } from "react-router";

import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/i18n/I18nContext";
import { usePermissions, type FeatureKey } from "@/hooks/use-permissions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";

type PermissionProps = {
  feature: FeatureKey;
  children: React.ReactNode;
};

/**
 * Garde de fonctionnalité (matrice d'accès de /users).
 * Enveloppe une page : si l'utilisateur n'a pas la permission, affiche un
 * écran « Accès refusé » au lieu du contenu.
 */
export function RequirePermission({ feature, children }: PermissionProps) {
  const { can, ready } = usePermissions();
  const { isAuthenticated, isLoading } = useAuth();
  const { t } = useI18n();
  const location = useLocation();

  if (!isAuthenticated) {
    return isLoading ? null : <AccessDenied text={t("accessDeniedText")} />;
  }

  if (isLoading || !ready) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Spinner className="size-8 text-muted-foreground" />
      </div>
    );
  }

  if (!can[feature]) {
    return <AccessDenied text={t("accessDeniedText")} />;
  }

  // Les pages enveloppées rendent elles-mêmes leur AppHeader :
  // ce garde ne fait que filtrer l'accès au contenu.
  return <>{children}</>;
}

function AccessDenied({ text }: { text: string }) {
  const { t } = useI18n();
  const location = useLocation();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 px-6">
      <Card className="w-full max-w-md shadow-card">
        <CardHeader className="items-center text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-destructive/10">
            <ShieldAlert className="size-6 text-destructive" />
          </div>
          <CardTitle className="text-xl">{t("accessDeniedTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-center">
          <p className="text-sm text-muted-foreground">{text}</p>
          <p className="font-mono text-xs text-muted-foreground">{location.pathname}</p>
        </CardContent>
      </Card>
    </div>
  );
}
