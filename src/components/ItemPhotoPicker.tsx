import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/I18nContext";
import type { Id } from "@/convex/_generated/dataModel";
import { api } from "@/convex/_generated/api";
import { blobToJpegFile, compressImage } from "@/lib/image";
import { Camera, ImageIcon, Loader2, X } from "lucide-react";
import { useMutation, useQuery } from "convex/react";
import { useRef, useState } from "react";
import { toast } from "sonner";

/**
 * Sélecteur de photos pour un bien (max 4).
 *  - mode "local" : stockage d'URLs blob en mémoire pendant la saisie
 *    du formulaire d'entrée (uploadés après création du bien) ;
 *  - mode "server" : lié à un item existant (fiche détaillée),
 *    upload + suppression immédiats via Convex Storage.
 * Deux sources : caméra (capture="environment") ou galerie.
 */

type LocalPhoto = { id: string; url: string; file: File };

export function ItemPhotoPicker({
  itemId,
  localPhotos,
  onLocalAdd,
  onLocalRemove,
  onChanged,
}: {
  itemId?: Id<"items">;
  localPhotos?: LocalPhoto[];
  onLocalAdd?: (p: LocalPhoto) => void;
  onLocalRemove?: (id: string) => void;
  onChanged?: () => void;
}) {
  const { t } = useI18n();
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  const serverPhotos = useQuery(
    api.itemPhotos.list,
    itemId ? { itemId } : "skip",
  );
  const generateUploadUrl = useMutation(api.itemPhotos.generateUploadUrl);
  const attach = useMutation(api.itemPhotos.attach);
  const remove = useMutation(api.itemPhotos.remove);

  const count =
    (itemId ? serverPhotos?.length ?? 0 : localPhotos?.length ?? 0);
  const atMax = count >= 4;

  const uploadAndAttach = async (file: File) => {
    if (!itemId) return;
    setBusy(true);
    try {
      const blob = await compressImage(file);
      const uploadUrl = await generateUploadUrl();
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": "image/jpeg" },
        body: blobToJpegFile(blob, 0),
      });
      if (!res.ok) throw new Error("upload-failed");
      const { storageId } = (await res.json()) as { storageId: string };
      await attach({
        itemId,
        storageId: storageId as Id<"_storage">,
      });
      onChanged?.();
    } catch (err) {
      toast.error(
        err instanceof Error && err.message === "Maximum de 4 photos par bien"
          ? t("photoMaxReached")
          : t("photoUploadFailed"),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const slots = 4 - count;
    if (slots <= 0) {
      toast.error(t("photoMaxReached"));
      return;
    }
    const selected = Array.from(files).slice(0, slots);
    for (const [i, file] of selected.entries()) {
      if (itemId) {
        await uploadAndAttach(file);
      } else {
        try {
          const blob = await compressImage(file);
          const asFile = blobToJpegFile(blob, i);
          onLocalAdd?.({
            id: `${Date.now()}-${i}`,
            url: URL.createObjectURL(blob),
            file: asFile,
          });
        } catch {
          toast.error(t("photoUploadFailed"));
        }
      }
    }
  };

  const handleRemoveServer = async (photoId: Id<"itemPhotos">) => {
    setBusy(true);
    try {
      await remove({ photoId });
      onChanged?.();
    } catch {
      toast.error(t("photoRemoveFailed"));
    } finally {
      setBusy(false);
    }
  };

  const hiddenInputs = (
    <>
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </>
  );

  return (
    <div className="space-y-3">
      {hiddenInputs}

      <div className="grid grid-cols-4 gap-2">
        {itemId
          ? (serverPhotos ?? []).map((p) => (
              <div
                key={p._id}
                className="group relative aspect-square overflow-hidden rounded-lg border border-border/70 bg-muted"
              >
                <img
                  src={p.url ?? undefined}
                  alt=""
                  className="size-full object-cover"
                  loading="lazy"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRemoveServer(p._id)}
                  className="absolute end-1 top-1 flex size-6 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                  aria-label={t("photoRemove")}
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))
          : (localPhotos ?? []).map((p) => (
              <div
                key={p.id}
                className="group relative aspect-square overflow-hidden rounded-lg border border-border/70 bg-muted"
              >
                <img
                  src={p.url ?? undefined}
                  alt=""
                  className="size-full object-cover"
                  loading="lazy"
                />
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(p.url);
                    onLocalRemove?.(p.id);
                  }}
                  className="absolute end-1 top-1 flex size-6 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                  aria-label={t("photoRemove")}
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))}

        {!atMax && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => cameraInputRef.current?.click()}
              className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border bg-muted/40 text-muted-foreground transition-colors hover:bg-muted/70 disabled:opacity-50"
              aria-label={t("photoTakeCamera")}
            >
              {busy ? (
                <Loader2 className="size-5 animate-spin" />
              ) : (
                <Camera className="size-5" />
              )}
              <span className="px-1 text-center text-[10px] leading-tight">
                {t("photoTakeCamera")}
              </span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => galleryInputRef.current?.click()}
              className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border bg-muted/40 text-muted-foreground transition-colors hover:bg-muted/70 disabled:opacity-50"
              aria-label={t("photoPickGallery")}
            >
              <ImageIcon className="size-5" />
              <span className="px-1 text-center text-[10px] leading-tight">
                {t("photoPickGallery")}
              </span>
            </button>
          </>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        {t("photoCount")
          .replace("{n}", String(count))
          .replace("{max}", "4")}
      </p>
    </div>
  );
}

export type { LocalPhoto as LocalPhotoItem };
