import { api } from "@/convex/_generated/api";
import { useI18n } from "@/i18n/I18nContext";
import type { TranslationKey } from "@/i18n/translations";
import { blobToJpegFile, compressImage } from "@/lib/image";
import { useAction } from "convex/react";
import { Camera, Image as ImageIcon, Loader2, WandSparkles } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

/**
 * Préremplissage par IA — reconnaissance d'attributs d'un bien à partir
 * d'une photo prise à la caméra ou importée depuis la galerie.
 * La photo est compressée côté client (~1024 px, JPEG) puis envoyée à
 * l'action Convex `aiVision.recognizeItem` qui interroge le modèle vision
 * de la passerelle d'intégration. Le résultat préremplit, à titre de
 * valeurs par défaut, les champs du formulaire d'entrée.
 */

/** Champs préremplis par l'IA (absent = non détecté sur la photo). */
export type AiRecognizedFields = {
  label?: string;
  category?: string;
  plateNumber?: string;
  brand?: string;
  model?: string;
  color?: string;
  ownerName?: string;
  ownerPhone?: string;
  seizingAuthority?: string;
  seizurePvNumber?: string;
  notes?: string;
};

/** Maximum de photos par bien (doit suivre itemPhotos.MAX_PHOTOS_PER_ITEM). */
const MAX_PHOTOS = 4;

export function EntryAiFill({
  onFields,
  onPhoto,
  photosCount = 0,
}: {
  onFields: (fields: AiRecognizedFields) => void;
  /** Ajoute la photo analysée dans la galerie du bien (saisie en cours). */
  onPhoto?: (photo: { file: File; url: string }) => void;
  /** Nombre de photos déjà présentes dans la galerie (max 4). */
  photosCount?: number;
}) {
  const { t } = useI18n();
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const recognize = useAction(api.aiVision.recognizeItem);

  const blobToDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("read-failed"));
      reader.readAsDataURL(blob);
    });

  const hasRoom = (photosCount ?? 0) < MAX_PHOTOS && !!onPhoto;

  const addToGallery = (blob: Blob) => {
    if (!onPhoto) return;
    onPhoto({
      file: blobToJpegFile(blob, photosCount),
      url: URL.createObjectURL(blob),
    });
    toast.success(t("aiPhotoAdded"));
  };

  const analyze = async (file: File, source: "camera" | "gallery") => {
    setBusy(true);
    try {
      const blob = await compressImage(file);
      // Capture directe : la photo part aussitôt dans la galerie du bien
      // (supprimable/échangeable depuis la galerie en cas de flap taille),
      // puis la reconnaissance est lancée sur la même image.
      if (source === "camera") {
        if (hasRoom) addToGallery(blob);
        else toast.error(t("photoMaxReached"));
      }

      const dataUrl = await blobToDataUrl(blob);
      // Format : "data:<mime>;base64,<payload>" — le MIME est entre "data:"
      // et le premier ";" (bug corrigé : ";base64," ne doit jamais rester
      // dans le type, sinon l'URL de données est invalide pour le modèle).
      const comma = dataUrl.indexOf(",");
      const semi = dataUrl.indexOf(";");
      const mediaType = dataUrl.slice(
        5,
        semi > 0 && semi < comma ? semi : comma,
      );
      const base64 = dataUrl.slice(comma + 1);

      const res = await recognize({ imageBase64: base64, mediaType });
      if ("error" in res) {
        toast.error(t(aiErrorKey(res.error)), {
          // Détail technique (status HTTP / code réseau) pour le diagnostic.
          description: res.detail || undefined,
        });
        return;
      }
      const filled = Object.values(res).filter(Boolean).length;
      if (filled === 0) {
        toast.info(t("aiNoFields"));
        return;
      }
      onFields(res);
      // Import : la photo ne rejoint la galerie que si la reconnaissance
      // a effectivement réussi (champs détectés).
      if (source === "gallery") {
        if (hasRoom) addToGallery(blob);
        else toast.error(t("photoMaxReached"));
      }
      toast.success(t("aiApplied"));
    } catch (err) {
      if (err instanceof Error && err.message === "not-image") {
        toast.error(t("photoUploadFailed"));
      } else {
        toast.error(t("aiFailed"));
      }
    } finally {
      setBusy(false);
    }
  };

  const aiErrorKey = (error: string): TranslationKey => {
    switch (error) {
      case "image-too-large":
        return "aiTooLarge";
      case "ai-unavailable":
        return "aiUnavailable";
      case "ai-unreadable":
        return "aiUnreadable";
      case "ai-network":
      default:
        return "aiFailed";
    }
  };

  const hiddenInputs = (
    <>
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void analyze(file, "camera");
        }}
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void analyze(file, "gallery");
        }}
      />
    </>
  );

  return (
    <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
      {hiddenInputs}
      <div className="flex items-start gap-2">
        <WandSparkles className="mt-0.5 size-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{t("aiFillTitle")}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t("aiFillDesc")}
          </p>
        </div>
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => cameraRef.current?.click()}
          className="flex h-9 items-center justify-center gap-1.5 rounded-md bg-primary/10 px-2 text-xs font-medium text-primary transition-colors hover:bg-primary/20 disabled:opacity-50"
        >
          {busy ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Camera className="size-3.5" />
          )}
          {busy ? t("aiAnalyzing") : t("aiTake")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => galleryRef.current?.click()}
          className="flex h-9 items-center justify-center gap-1.5 rounded-md bg-primary/10 px-2 text-xs font-medium text-primary transition-colors hover:bg-primary/20 disabled:opacity-50"
        >
          <ImageIcon className="size-3.5" />
          {t("aiPick")}
        </button>
      </div>
    </div>
  );
}
