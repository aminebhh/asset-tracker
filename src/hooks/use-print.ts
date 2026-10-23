import { useCallback, useEffect } from "react";

/**
 * Styles d'impression dédiés aux états (stock / mouvements / PV / fiche).
 * Actifs uniquement quand <body data-printing="1"> est posé.
 *
 * Mécanisme multi-pages : au clic sur Imprimer, la zone `.print-area`
 * visible est clonée dans un conteneur `#parc-print-root` ajouté au body
 * (flux normal → l'impression se poursuit sur autant de pages que
 * nécessaire, avec les en-têtes de tableaux répétés), tandis que `#root`
 * (toute l'interface) est masquée. La position `fixed` d'origine empêchait
 * la pagination : seul le contenu tenant sur la page 1 était imprimé.
 *
 * Mise en page : A4 paysage, en-tête officiel (logo municipalité + app +
 * date, via <PrintHeader />), tableaux avec lignes d'en-tête répétées en
 * tête de chaque page, zébrage discret et lignes insécables.
 */
export function usePrintStyles() {
  useEffect(() => {
    const existing = document.getElementById("parc-print-styles");
    if (existing) existing.remove();

    const el = document.createElement("style");
    el.id = "parc-print-styles";
    el.textContent = `
      /* Le clone d'impression n'existe que pour window.print() */
      #parc-print-root { display: none; }
      @media print {
        @page { size: A4 landscape; margin: 8mm 10mm 12mm; }
        /* L'interface est remplacée par le clone de la zone d'impression */
        body[data-printing="1"] #root { display: none !important; }
        body[data-printing="1"] #parc-print-root { display: block; }

        #parc-print-root { color: #0f172a; }

        /* Le conteneur d'origine de la zone (volet fixe, superposition PV)
           doit redevenir un bloc normal pour que la pagination fonctionne. */
        #parc-print-root .print-area {
          position: static !important;
          inset: auto !important;
          max-height: none !important;
          overflow: visible !important;
          z-index: auto !important;
          background: none !important;
          box-shadow: none !important;
        }
        /* Boutons d'action exclusifs à l'écran (retour, imprimer…) */
        #parc-print-root .no-print { display: none !important; }

        /* Tableaux : plus lisibles, en-têtes répétés à chaque page */
        #parc-print-root table {
          width: 100%;
          font-size: 10px;
          border-collapse: collapse;
        }
        #parc-print-root thead { display: table-header-group; }
        #parc-print-root th {
          background: #eef1f6 !important;
          color: #0f172a !important;
          font-weight: 700;
          text-align: start;
          border: 1px solid #94a3b8 !important;
          padding: 4px 7px !important;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        #parc-print-root td {
          border: 1px solid #cbd5e1 !important;
          padding: 3px 7px !important;
          vertical-align: top;
          /* Toutes les colonnes tiennent sur la page : le contenu long
             repasse à la ligne au lieu de déborder. */
          white-space: normal !important;
        }
        #parc-print-root tr { break-inside: avoid; }
        /* Zébrage discret des lignes paires */
        #parc-print-root tbody tr:nth-child(even) td {
          background: #f6f8fb !important;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        /* Les blocs d'interface masqués à l'écran le restent à l'impression
           (géré par Tailwind print:), mais les blocs imprimables
           « hidden print:block » doivent s'afficher dans le clone. */
      }
    `;
    document.head.appendChild(el);
    return () => {
      el.remove();
    };
  }, []);

  /**
   * Lance l'impression : clone la zone `.print-area` visible dans un
   * conteneur dédié (voir doc ci-dessus), masque l'interface et imprime.
   * Le clone est retiré juste après la boîte de dialogue d'impression.
   */
  const printElement = useCallback((callback?: () => void) => {
    const areas = Array.from(
      document.querySelectorAll<HTMLElement>(".print-area"),
    );
    // Priorité : superposition d'impression explicite (PV d'adjudication),
    // puis première zone réellement visible, sinon la première trouvée.
    const source =
      document.querySelector<HTMLElement>(".print-area.fixed") ??
      areas.find((elArea) => {
        if (elArea.offsetParent !== null) return true;
        return getComputedStyle(elArea).position === "fixed";
      }) ??
      areas[0];

    document.body.setAttribute("data-printing", "1");
    if (source) {
      const root = document.createElement("div");
      root.id = "parc-print-root";
      // Conserve la direction (RTL en arabe) perdue en quittant #root.
      const dirAncestor = source.closest("[dir]");
      if (dirAncestor) {
        root.dir = dirAncestor.getAttribute("dir") ?? "ltr";
      }
      root.appendChild(source.cloneNode(true));
      document.body.appendChild(root);
    }

    // Laisse le DOM se mettre à jour avant l'impression
    setTimeout(() => {
      fitOnePage(document.getElementById("parc-print-root"));
      window.print();
      document.getElementById("parc-print-root")?.remove();
      document.body.removeAttribute("data-printing");
      callback?.();
    }, 50);
  }, []);

  return { printElement };
}

/** Hauteur utile d'une page A4 paysage (210 mm − marges 8/12 mm) à 96 dpi. */
const ONE_PAGE_HEIGHT_PX = 715;

/**
 * Fiche bien : la zone marquée « print-fit-one-page » est toujours imprimée
 * sur UNE seule page A4 — si son contenu dépasse la hauteur utile, il est
 * mis à l'échelle (réduction proportionnelle) plutôt que paginé en 2 pages.
 */
function fitOnePage(root: HTMLElement | null) {
  if (!root) return;
  const area = root.querySelector<HTMLElement>(".print-area.print-fit-one-page");
  if (!area) return;
  const contentHeight = area.scrollHeight;
  if (contentHeight <= ONE_PAGE_HEIGHT_PX) return;
  const scale = Math.max(0.55, ONE_PAGE_HEIGHT_PX / contentHeight);
  const wrapper = document.createElement("div");
  wrapper.style.transform = `scale(${scale})`;
  wrapper.style.transformOrigin = "top left";
  wrapper.style.width = `${100 / scale}%`;
  area.replaceWith(wrapper);
  wrapper.appendChild(area);
}
