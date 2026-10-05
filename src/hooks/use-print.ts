import { useCallback, useEffect } from "react";

/**
 * Styles d'impression dédiés aux états (stock / mouvements / PV / fiche).
 * Actifs uniquement quand <body data-printing="1"> est posé.
 *
 * Mise en page : A4 paysage, en-tête officiel (logo municipalité + app +
 * date, via <PrintHeader />), tableaux avec lignes répétées en tête de
 * page, zébrage discret et titres insécables.
 */
export function usePrintStyles() {
  useEffect(() => {
    const existing = document.getElementById("parc-print-styles");
    if (existing) existing.remove();

    const el = document.createElement("style");
    el.id = "parc-print-styles";
    el.textContent = `
      @media print {
        @page { size: A4 landscape; margin: 8mm 10mm 12mm; }
        /* Impression ciblée : seul .print-area est visible */
        body[data-printing="1"] * { visibility: hidden; }
        body[data-printing="1"] .print-area,
        body[data-printing="1"] .print-area * { visibility: visible; }
        body[data-printing="1"] .print-area {
          position: fixed;
          inset: 0;
          overflow: visible;
          box-shadow: none;
          color: #0f172a;
        }
        body[data-printing="1"] header,
        body[data-printing="1"] nav,
        body[data-printing="1"] .no-print { display: none !important; }

        /* Blocs — titres d'états insécables (couplés à ce qui suit) */
        body[data-printing="1"] .print-area h1,
        body[data-printing="1"] .print-area h2,
        body[data-printing="1"] .print-area h3 { break-after: avoid; }

        /* Tableaux : plus lisibles, en-têtes répétés à chaque page */
        body[data-printing="1"] .print-area table {
          width: 100%;
          font-size: 10px;
          border-collapse: collapse;
        }
        body[data-printing="1"] .print-area thead { display: table-header-group; }
        body[data-printing="1"] .print-area th {
          background: #eef1f6 !important;
          color: #0f172a !important;
          font-weight: 700;
          text-align: start;
          border: 1px solid #94a3b8 !important;
          padding: 4px 7px !important;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        body[data-printing="1"] .print-area td {
          border: 1px solid #cbd5e1 !important;
          padding: 3px 7px !important;
          vertical-align: top;
          /* Toutes les colonnes tiennent sur la page : le contenu long
             repasse à la ligne au lieu de déborder (écrase nowrap écran). */
          white-space: normal !important;
        }
        body[data-printing="1"] .print-area tr { break-inside: avoid; }
        /* Zébrage discret des lignes paires */
        body[data-printing="1"] .print-area tbody tr:nth-child(even) td {
          background: #f6f8fb !important;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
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
