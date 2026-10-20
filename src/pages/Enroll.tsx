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
import { useI18n } from "@/i18n/I18nContext";
import { api } from "@/convex/_generated/api";
import {
  browserSupportsWebAuthn,
  startRegistration,
} from "@simplewebauthn/browser";
import type { PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { useAction } from "convex/react";
import { Fingerprint, Loader2, ShieldCheck } from "lucide-react";
import { Suspense, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";

/**
 * Enrôlement biométrique (WebAuthn) — page publique ouverte sur le mobile de
 * l'utilisateur avec le code à usage unique fourni par l'ADMIN :
 * /enroll?code=123456
 */
function Enroll() {
  const { t, dir } = useI18n();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [code, setCode] = useState(searchParams.get("code") ?? "");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [supported] = useState(() => browserSupportsWebAuthn());

  const beginRegistration = useAction(api.webauthn.beginRegistration);
  const completeRegistration = useAction(api.webauthn.completeRegistration);

  const handleEnroll = async () => {
    if (!supported) {
      toast.error(t("biometricUnavailable"));
      return;
    }
    setBusy(true);
    try {
      const begin = await beginRegistration({
        code: code.trim(),
        origin: window.location.origin,
      });
      const attestation = await startRegistration({
        optionsJSON: begin.options as PublicKeyCredentialCreationOptionsJSON,
      });
      const result = await completeRegistration({
        code: code.trim(),
        response: attestation,
        origin: window.location.origin,
      });
      if (result.ok) {
        setDone(begin.username);
        toast.success(t("enrollSuccess"));
      }
    } catch (err) {
      // L'utilisateur a refusé / annulé le capteur — message discret.
      const msg = err instanceof Error ? err.message : String(err);
      if (/NotAllowedError|aborted|annul/i.test(msg)) {
        toast.info(t("enrollCancelled"));
      } else {
        toast.error(msg || t("errorGeneric"));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col" dir={dir}>
      <div className="flex justify-end px-6 pt-4">
        <LanguageSwitcher />
      </div>
      <div className="flex flex-1 items-center justify-center px-4">
        <Card className="min-w-[320px] border pb-0 shadow-md">
          <CardHeader className="text-center">
            <div className="flex justify-center">
              <div className="mb-2 flex size-16 items-center justify-center rounded-full bg-primary/10">
                <Fingerprint className="size-9 text-primary" />
              </div>
            </div>
            <CardTitle className="text-xl">{t("enrollTitle")}</CardTitle>
            <CardDescription className="flex items-center justify-center gap-1.5 text-balance">
              <ShieldCheck className="size-4 shrink-0 text-emerald-600" />
              {t("enrollDesc")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {done ? (
              <div className="py-4 text-center">
                <p className="text-sm font-medium text-emerald-600">
                  {t("enrollSuccess")}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("enrollSuccessFor")} : <span className="font-mono font-semibold">{done}</span>
                </p>
                <Button
                  className="mt-4 w-full"
                  onClick={() => navigate("/auth")}
                >
                  {t("backToLogin")}
                </Button>
              </div>
            ) : (
              <div className="grid gap-3">
                <Input
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder={t("enrollCodePh")}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  disabled={busy}
                  className="text-center font-mono text-lg tracking-[0.4em]"
                  required
                />
                {!supported && (
                  <p className="text-xs text-amber-600">
                    {t("biometricUnavailable")}
                  </p>
                )}
                <Button
                  className="mt-1 w-full"
                  disabled={busy || code.length !== 6 || !supported}
                  onClick={handleEnroll}
                >
                  {busy ? (
                    <Loader2 className="me-2 size-4 animate-spin" />
                  ) : (
                    <Fingerprint className="me-2 size-4" />
                  )}
                  {t("enrollCapture")}
                </Button>
                <p className="text-center text-[11px] text-muted-foreground">
                  {t("enrollHint")}
                </p>
              </div>
            )}
          </CardContent>
          <div className="rounded-b-lg border-t bg-muted px-6 py-3 text-center text-xs text-muted-foreground">
            {t("pageEnrollFooter")}
          </div>
        </Card>
      </div>
    </div>
  );
}

export default function EnrollPage() {
  return (
    <Suspense>
      <Enroll />
    </Suspense>
  );
}
