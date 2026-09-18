import { useCallback, useEffect } from "react";

/**
 * Styles d'impression dédiés aux états (stock / mouvements).
 * Actifs uniquement quand <body data-printing="1"> est posé.
 */
export function usePrintStyles() {
  useEffect(() => {
    const existing = document.getElementById("parc-print-styles");
    if (existing) existing.remove();

    const el = document.createElement("style");
    el.id = "parc-print-styles";
    el.textContent = `
      @media print {
        @page { size: A4 landscape; margin: 10mm; }
        /* Impression ciblée : seul .print-area est visible */
        body[data-printing="1"] * { visibility: hidden; }
        body[data-printing="1"] .print-area,
        body[data-printing="1"] .print-area * { visibility: visible; }
        body[data-printing="1"] .print-area {
          position: fixed;
          inset: 0;
          overflow: visible;
          box-shadow: none;
        }
        body[data-printing="1"] header,
        body[data-printing="1"] nav,
        body[data-printing="1"] .no-print { display: none !important; }
        body[data-printing="1"] .print-area table { width: 100%; font-size: 10px; }
        body[data-printing="1"] .print-area th {
          background: #eef1f6 !important;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        body[data-printing="1"] .print-area td,
        body[data-printing="1"] .print-area th {
          border: 1px solid #cbd5e1 !important;
          padding: 3px 6px !important;
        }
        body[data-printing="1"] .print-area tr { break-inside: avoid; }
      }
    `;
    document.head.appendChild(el);
    return () => {
      el.remove();
    };
  }, []);

  /** Lance l'impression : masque l'interface, montre la zone .print-area. */
  const printElement = useCallback((callback?: () => void) => {
    document.body.setAttribute("data-printing", "1");
    // Laisse le DOM se mettre à jour avant l'impression
    setTimeout(() => {
      window.print();
      callback?.();
      document.body.removeAttribute("data-printing");
    }, 50);
  }, []);

  return { printElement };
}
