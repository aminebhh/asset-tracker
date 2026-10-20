import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";

import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/i18n/I18nContext";
import logo from "@/assets/municipality-logo.svg";
import { api } from "@/convex/_generated/api";
import {
  browserSupportsWebAuthn,
  startAuthentication,
} from "@simplewebauthn/browser";
import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { useAction } from "convex/react";
import { Fingerprint, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";

interface AuthProps {
  redirectAfterAuth?: string;
}

function resolveRedirectAfterAuth(
  returnTo: string | null,
  fallback = "/dashboard",
) {
  if (returnTo?.startsWith("/") && !returnTo.startsWith("//")) {
    return returnTo;
  }
  return fallback;
}

/**
 * Connexion par identifiant + mot de passe uniquement (provider
 * "password-username" via Convex Auth). Les comptes sont créés par
 * l'administrateur depuis la page /users — pas d'auto-inscription, pas
 * d'invité, pas de code e-mail.
 */
function Auth({ redirectAfterAuth }: AuthProps = {}) {
  const { isLoading: authLoading, isAuthenticated, signIn } = useAuth();
  const { t, dir } = useI18n();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = resolveRedirectAfterAuth(
    searchParams.get("returnTo"),
    redirectAfterAuth,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bioBusy, setBioBusy] = useState(false);
  const [bioAvailable] = useState(() => browserSupportsWebAuthn());
  const lastUsername =
    typeof window !== "undefined" ? localStorage.getItem("fp:username") : null;

  const beginAuth = useAction(api.webauthn.beginAuthentication);

  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      navigate(redirect);
    }
  }, [authLoading, isAuthenticated, navigate, redirect]);

  const handlePasswordSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      const formData = new FormData(event.currentTarget);
      await signIn("password-username", formData);
      // Mémorise l'identifiant pour proposer la connexion par empreinte.
      const uname = String(formData.get("username") ?? "").trim();
      if (uname) localStorage.setItem("fp:username", uname);
      navigate(redirect);
    } catch (error) {
      console.error("Password sign-in error:", error);
      setError(
        error instanceof Error
          ? error.message
          : "Identifiants incorrects",
      );
      setIsLoading(false);
    }
  };

  const handleBiometricLogin = async () => {
    const uname = (
      document.querySelector<HTMLInputElement>('input[name="username"]')
        ?.value ?? lastUsername ?? ""
    )
      .trim()
      .toLowerCase();
    if (!uname) {
      setError(t("biometricNeedUsername"));
      return;
    }
    setBioBusy(true);
    setError(null);
    try {
      const begin = await beginAuth({
        username: uname,
        origin: window.location.origin,
      });
      const assertion = await startAuthentication({
        optionsJSON: begin.options as PublicKeyCredentialRequestOptionsJSON,
      });
      await signIn(
        "webauthn",
        { response: assertion, username: uname } as unknown as Record<string, never>,
      );
      localStorage.setItem("fp:username", uname);
      navigate(redirect);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/NotAllowedError|aborted|annul/i.test(msg)) {
        setError(t("enrollCancelled"));
      } else {
        setError(msg || t("errorGeneric"));
      }
    } finally {
      setBioBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col" dir={dir}>
      {/* Langue */}
      <div className="flex justify-end px-6 pt-4">
        <LanguageSwitcher />
      </div>

      {/* Auth Content */}
      <div className="flex flex-1 items-center justify-center">
        <div className="flex h-full flex-col items-center justify-center">
          <Card className="min-w-[350px] border pb-0 shadow-md">
            <CardHeader className="text-center">
              <div className="flex justify-center">
                <img
                  src={logo}
                  alt="Logo"
                  width={72}
                  height={72}
                  className="mb-4 mt-4 cursor-pointer"
                  onClick={() => navigate("/")}
                />
              </div>
              <CardTitle className="text-xl">
                {t("authGetStarted")}
              </CardTitle>
              <CardDescription className="flex items-center justify-center gap-1.5">
                <ShieldCheck className="size-4 text-emerald-600" />
                {t("loginSubtitle")}
              </CardDescription>
            </CardHeader>
            <form onSubmit={handlePasswordSubmit}>
              <CardContent>
                <div className="grid gap-3">
                  <Input
                    name="username"
                    placeholder={t("fUsername")}
                    autoComplete="username"
                    disabled={isLoading || bioBusy}
                    defaultValue={lastUsername ?? ""}
                    required
                  />
                  <Input
                    name="password"
                    type="password"
                    placeholder={t("fPassword")}
                    autoComplete="current-password"
                    disabled={isLoading || bioBusy}
                    required
                  />
                </div>
                {error && (
                  <p className="mt-2 text-sm text-red-500">{error}</p>
                )}
                <Button
                  type="submit"
                  className="mt-4 w-full"
                  disabled={isLoading || bioBusy}
                >
                  {isLoading ? (
                    <Loader2 className="me-2 size-4 animate-spin" />
                  ) : (
                    <KeyRound className="me-2 size-4" />
                  )}
                  {t("authGetStarted")}
                </Button>
                {bioAvailable && (
                  <>
                    <div className="my-1 flex items-center gap-3 text-[11px] text-muted-foreground">
                      <span className="h-px flex-1 bg-border" />
                      {t("or")}
                      <span className="h-px flex-1 bg-border" />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      disabled={isLoading || bioBusy}
                      onClick={handleBiometricLogin}
                    >
                      {bioBusy ? (
                        <Loader2 className="me-2 size-4 animate-spin" />
                      ) : (
                        <Fingerprint className="me-2 size-4" />
                      )}
                      {t("biometricLogin")}
                    </Button>
                  </>
                )}
              </CardContent>
            </form>

            <div className="rounded-b-lg border-t bg-muted px-6 py-4 text-center text-xs text-muted-foreground">
              Secured by{" "}
              <a
                href="https://freebuff.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline transition-colors hover:text-primary"
              >
                freebuff.com
              </a>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function AuthPage(props: AuthProps) {
  return (
    <Suspense>
      <Auth {...props} />
    </Suspense>
  );
}
