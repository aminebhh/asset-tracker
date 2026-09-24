import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useI18n } from "@/i18n/I18nContext";
import { parseQrPayload } from "@/lib/qr";
import jsQR from "jsqr";
import { Camera, CameraOff, FlashlightIcon, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/**
 * Scanner QR via la caméra (PWA mobile) :
 *  - BarcodeDetector natif (Android Chrome) si disponible,
 *  - fallback jsQR (iOS Safari) sur frames canvas dégradées.
 * La caméra démarre à l'ouverture du dialog ; un scan déclenche onResult.
 */

type TrackingMode = "native" | "jsqr" | "none";

interface DetectedBarcodeLike {
  rawValue: string;
}

export function QrScanner({
  open,
  onOpenChange,
  onResult,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onResult: (reference: string) => void;
}) {
  const { t } = useI18n();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const torchTrackRef = useRef<MediaStreamTrack | null>(null);

  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);

  const stop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    torchTrackRef.current = null;
    setTorchOn(false);
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const handleDetected = useCallback(
    (raw: string) => {
      const ref = parseQrPayload(raw);
      if (!ref) return;
      stop();
      onOpenChange(false);
      onResult(ref);
    },
    [onOpenChange, onResult, stop],
  );

  useEffect(() => {
    if (!open) {
      stop();
      return;
    }

    let cancelled = false;
    setError(null);
    setStarting(true);

    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("no-media-devices");
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;

        const track = stream.getVideoTracks()[0];
        torchTrackRef.current = track;
        const caps = track.getCapabilities?.() as {
          torch?: boolean;
        } | null;
        setTorchSupported(!!caps?.torch);

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }

        setStarting(false);
        runDetection();
      } catch (err) {
        if (cancelled) return;
        setStarting(false);
        const name = err instanceof Error ? err.message : String(err);
        setError(
          name === "no-media-devices" || name === "NotAllowedError"
            ? t("scanErrorPermission")
            : t("scanErrorCamera"),
        );
      }
    };

    const runDetection = () => {
      const video = videoRef.current;
      if (!video) return;

      // 1. BarcodeDetector natif
      const BD = (
        window as unknown as {
          BarcodeDetector?: new (opts?: {
            formats?: string[];
          }) => { detect: (src: CanvasImageSource) => Promise<DetectedBarcodeLike[]> };
        }
      ).BarcodeDetector;

      if (BD) {
        const detector = new BD({ formats: ["qr_code"] });
        const loopNative = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0) {
              handleDetected(codes[0].rawValue);
              return;
            }
          } catch {
            // frame pas prête — continue
          }
          rafRef.current = requestAnimationFrame(loopNative);
        };
        rafRef.current = requestAnimationFrame(loopNative);
        return;
      }

      // 2. Fallback jsQR
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d", { willReadFrequently: true });
      if (!canvas || !ctx) {
        setStarting(false);
        return;
      }
      let lastScan = 0;
      const loopJsqr = () => {
        if (cancelled || !videoRef.current) return;
        const now = Date.now();
        if (now - lastScan > 120 && videoRef.current.videoWidth > 0) {
          lastScan = now;
          const w = videoRef.current.videoWidth;
          const h = videoRef.current.videoHeight;
          // Dégradation à ~480px pour la performance
          const scale = Math.min(1, 480 / w);
          canvas.width = Math.round(w * scale);
          canvas.height = Math.round(h * scale);
          ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
          const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(image.data, image.width, image.height, {
            inversionAttempts: "dontInvert",
          });
          if (code?.data) {
            handleDetected(code.data);
            return;
          }
        }
        rafRef.current = requestAnimationFrame(loopJsqr);
      };
      rafRef.current = requestAnimationFrame(loopJsqr);
    };

    void start();

    return () => {
      cancelled = true;
      stop();
    };
  }, [open, handleDetected, stop, t]);

  const toggleTorch = async () => {
    const track = torchTrackRef.current;
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ torch: !torchOn } as MediaTrackConstraintSet],
      });
      setTorchOn((v) => !v);
    } catch {
      toast.error(t("scanErrorTorch"));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="flex items-center gap-2">
            <Camera className="size-5 text-primary" />
            {t("scanTitle")}
          </DialogTitle>
          <DialogDescription>{t("scanSubtitle")}</DialogDescription>
        </DialogHeader>

        <div className="relative aspect-[3/4] bg-black">
          <video
            ref={videoRef}
            playsInline
            muted
            className="size-full object-cover"
          />
          <canvas ref={canvasRef} className="hidden" />

          {/* Cadre de visée */}
          {!error && !starting && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="size-56 rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            </div>
          )}

          {starting && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/90">
              <Loader2 className="size-8 animate-spin" />
              <p className="text-xs">{t("scanStarting")}</p>
            </div>
          )}

          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 p-6 text-center text-white">
              <CameraOff className="size-8" />
              <p className="text-sm">{error}</p>
            </div>
          )}

          {torchSupported && !error && !starting && (
            <Button
              type="button"
              size="icon"
              variant={torchOn ? "default" : "secondary"}
              className="absolute bottom-4 end-4 rounded-full"
              onClick={() => void toggleTorch()}
            >
              <FlashlightIcon className="size-4" />
            </Button>
          )}
        </div>

        <div className="px-6 py-4">
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => onOpenChange(false)}
          >
            {t("scanClose")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
