import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/I18nContext";
import { generateQrDataUrl } from "@/lib/qr";
import { Loader2, QrCode } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

/**
 * QR code d'un bien : généré à la demande depuis la référence
 * (data-URL PNG, affichable/imprimable dans la fiche).
 */
export function ItemQrCode({
  reference,
  size = 160,
  className = "",
}: {
  reference: string;
  size?: number;
  className?: string;
}) {
  const { t } = useI18n();
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    setLoading(true);
    generateQrDataUrl(reference, { size: size * 2 })
      .then((dataUrl) => {
        if (!cancelled) setUrl(dataUrl);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reference, size]);

  if (loading) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg border border-dashed text-muted-foreground ${className}`}
        style={{ width: size, height: size }}
      >
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }

  if (!url) return null;

  return (
    <img
      src={url}
      alt={t("qrCodeLabel")}
      width={size}
      height={size}
      className={`rounded-lg border border-border bg-white p-1 ${className}`}
    />
  );
}

/** Télécharge le QR d'un bien en PNG (usage : bouton dans la fiche). */
export async function downloadQr(reference: string): Promise<void> {
  const url = await generateQrDataUrl(reference, { size: 512 });
  const a = document.createElement("a");
  a.href = url;
  a.download = `qr-${reference}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  toast.success(`qr-${reference}.png`);
}

/** Petit bouton d'action QR (téléchargement). */
export function QrDownloadButton({ reference }: { reference: string }) {
  const { t } = useI18n();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="no-print gap-2"
      onClick={() => void downloadQr(reference)}
    >
      <QrCode className="size-4" />
      {t("qrDownload")}
    </Button>
  );
}
