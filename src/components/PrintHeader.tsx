import { useI18n } from "@/i18n/I18nContext";
import logo from "@/assets/municipality-logo.svg";

/**
 * En-tête officiel imprimé (visible uniquement à l'impression).
 * À placer EN PREMIER à l'intérieur d'une zone `.print-area`.
 * Contenu : logo de la municipalité, app name, titre de l'état,
 * date/heure d'édition et note de page éventuelle.
 */
export function PrintHeader({
  title,
  note,
}: {
  title: string;
  /** Précisions du filtre actif, sous-titre d'un état. */
  note?: string;
}) {
  const { t, dir, lang } = useI18n();
  const date = new Date().toLocaleString(lang === "ar" ? "ar-TN" : "fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div
      dir={dir}
      className="mb-3 flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-2 print:border-b-2"
    >
      <div className="flex items-center gap-3">
        <img src={logo} alt="" width={52} height={52} />
        <div className="leading-tight">
          <p className="text-[15px] font-bold">{t("appName")}</p>
          <p className="text-[11px] text-slate-600">{t("tagline")}</p>
        </div>
      </div>
      <div className="text-end leading-tight">
        <p className="text-[13px] font-bold">{title}</p>
        <p className="text-[11px] text-slate-600">
          {t("generatedOn")} {date}
          {note ? ` · ${note}` : ""}
        </p>
      </div>
    </div>
  );
}
