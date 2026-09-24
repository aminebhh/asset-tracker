import { useEffect, useState } from "react";

/** Événement non standard d'installation (Chromium). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const SW_PATH = "/sw.js";

/**
 * PWA : enregistrement du service worker + état d'installation.
 * - `canInstall` : l'installation est proposable (Android/desktop Chrome).
 * - `promptInstall()` : déclenche la boîte d'installation native.
 * - `isStandalone` : l'app tourne déjà installée (Android/iOS).
 * - `isIos` : plateforme iOS (instruction « Ajouter à l'écran d'accueil »).
 */
export function usePwa() {
  const [canInstall, setCanInstall] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const promptEventRef = useState<{ current: BeforeInstallPromptEvent | null }>(
    () => ({ current: null }),
  )[0];

  useEffect(() => {
    // Détection standalone : display-mode ou iOS (navigator.standalone)
    const standaloneMedia =
      window.matchMedia?.("(display-mode: standalone)").matches ?? false;
    const iosStandalone =
      (window.navigator as unknown as { standalone?: boolean }).standalone ===
      true;
    setIsStandalone(standaloneMedia || iosStandalone);

    const ua = window.navigator.userAgent;
    setIsIos(/iphone|ipad|ipod/i.test(ua));

    // Prompt d'installation (Chromium)
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      promptEventRef.current = e as BeforeInstallPromptEvent;
      setCanInstall(true);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    const onInstalled = () => setCanInstall(false);
    window.addEventListener("appinstalled", onInstalled);

    // Enregistrement du service worker
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register(SW_PATH)
        .then((reg) => {
          // Nouvelle version détectée
          reg.addEventListener("updatefound", () => {
            const nw = reg.installing;
            nw?.addEventListener("statechange", () => {
              if (nw.state === "installed" && navigator.serviceWorker.controller) {
                setUpdateReady(true);
              }
            });
          });
        })
        .catch(() => undefined);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [promptEventRef]);

  const promptInstall = async (): Promise<boolean> => {
    const evt = promptEventRef.current;
    if (!evt) return false;
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    if (outcome === "accepted") setCanInstall(false);
    return outcome === "accepted";
  };

  const applyUpdate = () => {
    navigator.serviceWorker?.controller?.postMessage("SKIP_WAITING");
    navigator.serviceWorker?.addEventListener("controllerchange", () =>
      window.location.reload(),
    );
  };

  return { canInstall, isStandalone, isIos, updateReady, promptInstall, applyUpdate };
}
