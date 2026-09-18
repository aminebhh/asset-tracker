import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/I18nContext";
import { Languages } from "lucide-react";

/** Bascule FR / AR (avec direction RTL automatique). */
export function LanguageSwitcher() {
  const { lang, setLang } = useI18n();

  return (
    <Button
      variant="outline"
      size="sm"
      className="gap-1.5"
      onClick={() => setLang(lang === "fr" ? "ar" : "fr")}
      title={lang === "fr" ? "العربية" : "Français"}
    >
      <Languages className="size-4" />
      <span className="font-medium">
        {lang === "fr" ? "FR" : "ع"}
      </span>
      <span className="text-muted-foreground">/</span>
      <span className="text-muted-foreground">
        {lang === "fr" ? "ع" : "FR"}
      </span>
    </Button>
  );
}
