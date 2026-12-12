"use client";

import { Languages } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export default function InterfaceLanguageToggle() {
  const { lang, setLang, t } = useI18n();
  return (
    <button
      type="button"
      className="beautifier-launch"
      onClick={() => setLang(lang === "en" ? "ar" : "en")}
      aria-label={t("interfaceLanguage")}
      title={t("interfaceLanguage")}
    >
      <Languages size={15} />
      {lang === "en" ? "العربية" : "English"}
    </button>
  );
}
